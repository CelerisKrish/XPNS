import request from "supertest";
import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import { Workbook } from "../src/services/excel/xlsx.js";
import { findOne } from "../src/db/database.js";
import { deleteReceipts, updateExpenses, updateReceipts } from "../src/db/locks.js";
import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import * as storage from "../src/services/storage.js";
import { budgetLevel } from "../src/services/budgets.js";
import { PASSWORD, PNG, TODAY, agentFor, expenseBody, getApp, resetDb, upload } from "./helpers.js";
const binary = (res, cb) => {
    const chunks = [];
    res.on("data", (c) => chunks.push(c));
    res.on("end", () => {
        cb(null, Buffer.concat(chunks));
    });
};
let founder, asha, rohan;
beforeEach(async () => {
    await resetDb();
    [founder, asha, rohan] = await Promise.all([agentFor("founder@xpns.test"), agentFor("asha@xpns.test"), agentFor("rohan@xpns.test")]);
});
async function create(agent, overrides = {}) {
    const res = await agent.post("/api/expenses").send(expenseBody(overrides));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body;
}
describe("health", () => {
    it("can be read by the Android app's offline page, which is on another origin", async () => {
        const res = await request(getApp()).get("/api/health").set("Origin", "https://localhost");
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ ok: true });
        expect(res.headers["access-control-allow-origin"]).toBe("*");
        expect(res.headers["cross-origin-resource-policy"]).toBe("cross-origin");
        expect(res.headers["cache-control"]).toBe("no-store");
    });
});
describe("sign in", () => {
    it("rejects wrong passwords and throttles", async () => {
        const anon = request(getApp());
        for (let i = 0; i < 5; i++) {
            expect((await anon.post("/api/auth/login").send({ email: "asha@xpns.test", password: "nope" })).status).toBe(401);
        }
        expect((await anon.post("/api/auth/login").send({ email: "asha@xpns.test", password: PASSWORD })).status).toBe(429);
    });
    it("has no signup and requires login", async () => {
        const anon = request(getApp());
        expect((await anon.get("/api/expenses")).status).toBe(401);
        expect([401, 404]).toContain((await anon.post("/api/auth/signup").send({})).status);
    });
    it("supports bearer tokens for the mobile app", async () => {
        const res = await request(getApp()).post("/api/auth/login").send({ email: "asha@xpns.test", password: PASSWORD });
        const token = res.body.token;
        const me = await request(getApp()).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
        expect(me.status).toBe(200);
    });
    it("shows the welcome once, until the person finishes it", async () => {
        expect((await asha.get("/api/auth/me")).body.onboarded).toBe(false);
        expect((await asha.post("/api/auth/onboarded")).status).toBe(204);
        expect((await asha.get("/api/auth/me")).body.onboarded).toBe(true);
        expect((await rohan.get("/api/auth/me")).body.onboarded).toBe(false);
    });
    it("signs out deactivated people", async () => {
        const users = (await founder.get("/api/users")).body;
        const rohanId = users.find((u) => u.email === "rohan@xpns.test")?.id;
        expect((await founder.patch(`/api/users/${String(rohanId)}`).send({ is_active: false })).status).toBe(200);
        expect((await rohan.get("/api/auth/me")).status).toBe(401);
        expect((await request(getApp()).post("/api/auth/login").send({ email: "rohan@xpns.test", password: PASSWORD })).status).toBe(401);
    });
    it("lets only the founder manage people", async () => {
        const neel = { email: "neel@xpns.test", full_name: "Neel", password: "a-long-password" };
        expect((await asha.post("/api/users").send(neel)).status).toBe(403);
        expect((await founder.post("/api/users").send(neel)).status).toBe(201);
        expect((await founder.post("/api/users").send(neel)).status).toBe(409);
        const login = await request(getApp()).post("/api/auth/login").send({ email: "NEEL@xpns.test", password: "a-long-password" });
        expect(login.status).toBe(200);
    });
    it("blocks cross-site form posts", async () => {
        const res = await asha.post("/api/expenses").set("Origin", "https://evil.example").send(expenseBody());
        expect(res.status).toBe(403);
    });
});
describe("privacy", () => {
    it("keeps employees out of each other's bills", async () => {
        const receiptId = await upload(asha);
        const created = await create(asha, { receipt_id: receiptId, submit: true });
        const expense = created.expenses[0];
        if (!expense)
            throw new Error("no expense");
        expect((await rohan.get(`/api/expenses/${String(expense.id)}`)).status).toBe(404);
        expect((await rohan.get(`/api/receipts/${String(receiptId)}/file`)).status).toBe(404);
        expect((await rohan.get("/api/expenses")).body).toEqual([]);
        expect((await rohan.get(`/api/expenses?user_id=${String(expense.user_id)}`)).status).toBe(404);
        expect((await rohan.get(`/api/exports/excel?year=${TODAY.slice(0, 4)}&user_id=${String(expense.user_id)}`)).status).toBe(404);
        expect((await founder.get(`/api/expenses/${String(expense.id)}`)).status).toBe(200);
        const file = await founder.get(`/api/receipts/${String(receiptId)}/file`);
        expect(file.status).toBe(200);
        expect(file.headers["cache-control"]).toContain("no-store");
    });
    it("downloads JSON laid out one field per line, so people can read it", async () => {
        await create(asha, { submit: true, paid_to: "Readable Cafe" });
        const res = await founder.get("/api/exports/json").buffer(true).parse(binary);
        const text = res.body.toString("utf8");
        expect(res.headers["content-type"]).toMatch(/application\/json/);
        expect(res.headers["content-disposition"]).toContain("attachment");
        expect(text.split("\n").length).toBeGreaterThan(20);
        expect(text).toContain('\n  "expenses": [\n');
        expect(JSON.parse(text).expenses[0].paid_to).toBe("Readable Cafe");
    });
    it("hides drafts from the founder's queue", async () => {
        await create(asha);
        expect((await founder.get("/api/expenses")).body).toEqual([]);
    });
    it("keeps someone else's draft and its bill private even by direct link, until it is sent", async () => {
        const receiptId = await upload(asha);
        const draft = (await create(asha, { receipt_id: receiptId })).expenses[0];
        const id = String(draft.id);
        expect((await founder.get(`/api/expenses/${id}`)).status).toBe(404);
        expect((await founder.get(`/api/receipts/${String(receiptId)}/file`)).status).toBe(404);
        expect((await founder.get(`/api/receipts/${String(receiptId)}/preview`)).status).toBe(404);
        // Asha still sees her own draft and its bill.
        expect((await asha.get(`/api/expenses/${id}`)).status).toBe(200);
        expect((await asha.get(`/api/receipts/${String(receiptId)}/file`)).status).toBe(200);
        // Once sent, the founder sees both.
        expect((await asha.post(`/api/expenses/${id}/submit`)).status).toBe(200);
        expect((await founder.get(`/api/expenses/${id}`)).status).toBe(200);
        expect((await founder.get(`/api/receipts/${String(receiptId)}/file`)).status).toBe(200);
    });
});
describe("workflow", () => {
    it("runs submit → approve → paid and fills the Excel", async () => {
        const trip = (await asha.post("/api/trips").send({ name: "Pune visit", project_client: "Flowgenix", start_date: TODAY, end_date: TODAY })).body;
        const receiptId = await upload(asha);
        const created = await create(asha, {
            trip_id: trip.id,
            receipt_id: receiptId,
            paid_to: "Hotel Saffron",
            project_client: "Flowgenix",
            lines: [
                { category: "hotel", amount_original: "4000.00", description: "Room" },
                { category: "travel_meals", amount_original: "720.00", description: "Food on hotel bill" },
            ],
            gstin: "27AAPFU0939F1ZV",
            cgst: "360.00",
            sgst: "360.00",
            submit: true,
        });
        const [room, food] = created.expenses;
        if (!room || !food)
            throw new Error("expected two rows");
        expect(room.split_group).toBe(food.split_group);
        expect(room.project_client).toBe("Flowgenix");
        expect(created.expenses.every((e) => e.status === "submitted")).toBe(true);
        expect(created.warnings).toEqual([]);
        expect((await asha.post(`/api/expenses/${String(room.id)}/review`).send({ action: "approve" })).status).toBe(403);
        expect((await founder.post(`/api/expenses/${String(room.id)}/review`).send({ action: "reject" })).status).toBe(422);
        for (const e of created.expenses) {
            expect((await founder.post(`/api/expenses/${String(e.id)}/review`).send({ action: "approve" })).status).toBe(200);
        }
        const paid = await founder.post(`/api/expenses/${String(room.id)}/paid`).send({ paid_at: TODAY, payment_reference: "UTR1" });
        expect(paid.body.status).toBe("paid");
        // Once approved, the claim and its bill are locked: by the API and by every write to the database.
        expect((await asha.put(`/api/expenses/${String(food.id)}`).send({ ...expenseBody(), amount_original: "1.00" })).status).toBe(409);
        await expect(updateExpenses({ id: food.id }, { amount_inr_paise: 1 })).rejects.toThrow(/locked/);
        await expect(updateExpenses({ id: food.id }, { status: "draft" })).rejects.toThrow(/locked/);
        await expect(updateReceipts({ id: receiptId }, { storage_key: "swapped" })).rejects.toThrow(/locked/);
        await expect(deleteReceipts({ id: receiptId })).rejects.toThrow(/locked/);
        expect((await findOne("expenses", { id: food.id })).amount_inr_paise).toBe(72000);
        const advance = { user_id: room.user_id, trip_id: trip.id, amount_inr: "1000", given_on: TODAY };
        expect((await asha.post("/api/advances").send(advance)).status).toBe(403);
        expect((await founder.post("/api/advances").send(advance)).status).toBe(201);
        const year = TODAY.slice(0, 4);
        const exported = await asha.get(`/api/exports/excel?year=${year}`).buffer(true).parse(binary);
        expect(exported.status).toBe(200);
        expect(exported.headers["content-disposition"]).toContain(`Reimbursement-Asha-Verma-${year}.xlsx`);
        const book = await Workbook.load(exported.body);
        const sheet = book.sheets[Number(TODAY.slice(5, 7)) - 1];
        if (!sheet)
            throw new Error("no sheet");
        expect(sheet.read("F9").value).toBe(4000);
        expect(sheet.read("G10").value).toBe(720);
        expect(sheet.read("W27").value).toBe(1000);
        expect(sheet.read("E9").value).toBe("Yes");
        expect(sheet.read("A3").value).toBe("Employee:  Asha Verma");
        const json = (await asha.get(`/api/exports/json?year=${year}`)).body;
        expect(json.count).toBe(2);
        expect(json.expenses[0]?.gstin).toBe("27AAPFU0939F1ZV");
        const history = (await asha.get(`/api/expenses/${String(room.id)}/history`)).body;
        expect(history.map((h) => h.to)).toEqual(["submitted", "approved", "paid"]);
        // The Approvals sheet: each bill, its form row, its file fingerprint and who signed it off.
        const approvals = book.sheet("Approvals");
        expect(approvals?.read("B5").value).toBe(9);
        expect(approvals?.read("D5").value).toBe("Hotel Saffron");
        expect(String(approvals?.read("F5").value)).toMatch(/^[0-9A-F]{4} [0-9A-F]{4} [0-9A-F]{4}$/);
        expect(String(approvals?.read("I5").value)).toContain("Founder");
        expect(String(approvals?.read("J5").value)).toContain("ref UTR1");
        // The same bills in one PDF, with the original file attached exactly as uploaded.
        const pdf = await asha.get(`/api/exports/pdf?year=${year}`).buffer(true).parse(binary);
        expect(pdf.status).toBe(200);
        expect(pdf.headers["content-type"]).toBe("application/pdf");
        const doc = await PDFDocument.load(pdf.body);
        expect(doc.getPageCount()).toBe(3); // summary + one page for each line on the bill
        const embedded = [...doc.context.enumerateIndirectObjects()]
            .map(([, obj]) => obj)
            .filter((obj) => obj instanceof PDFRawStream && obj.dict.get(PDFName.of("Type"))?.toString() === "/EmbeddedFile");
        expect(embedded).toHaveLength(1);
        expect(Buffer.from(decodePDFRawStream(embedded[0]).decode()).equals(PNG)).toBe(true);
        // A bill file changed on the server after upload is called out, never passed off as proof.
        const stored = await findOne("receipts", { id: receiptId });
        await storage.replace(stored.storage_key, Buffer.concat([PNG, Buffer.from("tampered")]));
        const again = await asha.get(`/api/exports/excel?year=${year}`).buffer(true).parse(binary);
        const notes = (await Workbook.load(again.body)).sheet("Approvals")?.read("K5").value;
        expect(String(notes)).toContain("changed after upload");
    });
    it("lets the founder reopen an approved bill only with a reason, on the record", async () => {
        const expense = (await create(asha, { submit: true })).expenses[0];
        if (!expense)
            throw new Error("no expense");
        expect((await founder.post(`/api/expenses/${String(expense.id)}/reopen`).send({ reason: "Wrong amount" })).status).toBe(409);
        await founder.post(`/api/expenses/${String(expense.id)}/review`).send({ action: "approve" });
        expect((await asha.post(`/api/expenses/${String(expense.id)}/reopen`).send({ reason: "Please" })).status).toBe(403);
        expect((await founder.post(`/api/expenses/${String(expense.id)}/reopen`).send({ reason: "" })).status).toBe(422);
        // Without a recorded reopen, the database layer itself still refuses to unlock the bill.
        await expect(updateExpenses({ id: expense.id }, { status: "submitted" })).rejects.toThrow(/locked/);
        const reopened = await founder.post(`/api/expenses/${String(expense.id)}/reopen`).send({ reason: "Amount typed wrong" });
        expect(reopened.status).toBe(200);
        expect(reopened.body.status).toBe("submitted");
        const history = (await asha.get(`/api/expenses/${String(expense.id)}/history`)).body;
        expect(history.at(-1)).toMatchObject({ to: "reopened", note: "Amount typed wrong", by: "Founder" });
        // It can then be sent back and fixed; a paid bill can never be reopened.
        expect((await founder.post(`/api/expenses/${String(expense.id)}/review`).send({ action: "send_back", note: "Fix the amount" })).status).toBe(200);
        const fix = { trip_name: "Pune Site Visit", bill_date: TODAY, paid_to: "Vaishali Restaurant", project_client: "Celeris", category: "travel_meals", amount_original: "410.00", description: "Lunch" };
        expect((await asha.put(`/api/expenses/${String(expense.id)}`).send(fix)).status).toBe(200);
        await asha.post(`/api/expenses/${String(expense.id)}/submit`);
        await founder.post(`/api/expenses/${String(expense.id)}/review`).send({ action: "approve" });
        await founder.post(`/api/expenses/${String(expense.id)}/paid`).send({ paid_at: TODAY, payment_reference: "UTR9" });
        expect((await founder.post(`/api/expenses/${String(expense.id)}/reopen`).send({ reason: "Too late now" })).status).toBe(409);
    });
    it("scores every bill for fake risk, and shows the score to the founder only", async () => {
        const ai = await sharp({ create: { width: 1024, height: 1024, channels: 3, background: "#f4f1ea" } })
            .jpeg()
            .withExif({ IFD0: { Software: "Midjourney" } })
            .toBuffer();
        const receiptId = await upload(asha, ai);
        const created = (await create(asha, { receipt_id: receiptId, submit: true })).expenses[0];
        // Asha's own answers never carry it.
        expect(created).not.toHaveProperty("bill_authenticity");
        expect((await asha.get(`/api/expenses/${String(created.id)}`)).body).not.toHaveProperty("bill_authenticity");
        expect((await asha.get("/api/expenses")).body[0]).not.toHaveProperty("bill_authenticity");
        expect(JSON.stringify((await asha.get("/api/exports/json")).body)).not.toContain("bill_authenticity");
        // The founder sees it on the bill and in the queue.
        const seen = (await founder.get(`/api/expenses/${String(created.id)}`)).body.bill_authenticity;
        expect(seen).toMatchObject({ level: "high" });
        expect(seen.percent).toBeGreaterThanOrEqual(95);
        expect(seen.reasons[0].text).toContain("Midjourney");
        const queue = (await founder.get("/api/expenses?status=submitted")).body;
        expect(queue.find((e) => e.id === created.id)?.bill_authenticity?.level).toBe("high");
        // A bill uploaded before the check existed is scored from its stored file the first time it is seen.
        await updateReceipts({ id: receiptId }, { authenticity: null });
        expect((await founder.get(`/api/expenses/${String(created.id)}`)).body.bill_authenticity.percent).toBeGreaterThanOrEqual(95);
        expect((await findOne("receipts", { id: receiptId }))?.authenticity).toContain("Midjourney");
        // Approved bills (locked) are scored too, and their file stays locked.
        await founder.post(`/api/expenses/${String(created.id)}/review`).send({ action: "approve" });
        await updateReceipts({ id: receiptId }, { authenticity: null });
        expect((await founder.get("/api/expenses")).status).toBe(200);
        expect((await founder.get(`/api/expenses/${String(created.id)}`)).body.bill_authenticity.level).toBe("high");
        await expect(updateReceipts({ id: receiptId }, { sha256: "0".repeat(64) })).rejects.toThrow(/locked/);
    });
    it("shows on every bill whether the claim matches the bill", async () => {
        const email = Buffer.from(`From: demo@xpns.test\r\nSubject: Bill\r\nContent-Type: text/plain\r\n\r\nMeru Cabs Pune\r\nDate: ${TODAY.split("-").reverse().join("/")}\r\nAirport drop  850\r\nTotal  850\r\n`);
        const receiptId = await upload(asha, email);
        const matching = (await create(asha, { receipt_id: receiptId, lines: [{ category: "travel_domestic", amount_original: "850.00", description: "Airport" }] })).expenses[0];
        expect(matching?.bill_check).toMatchObject({ state: "match" });
        expect(matching?.receipt_fingerprint).toMatch(/^[0-9A-F]{4} [0-9A-F]{4} [0-9A-F]{4}$/);
        const other = await upload(asha, Buffer.from(email.toString().replace("850\r\nTotal  850", "900\r\nTotal  900")));
        const differing = (await create(asha, { receipt_id: other, lines: [{ category: "travel_domestic", amount_original: "850.00", description: "Airport" }] })).expenses[0];
        expect(differing?.bill_check).toMatchObject({ state: "mismatch" });
        expect(differing?.bill_check?.text).toContain("bill says ₹900.00, claimed ₹850.00");
        const handTyped = (await create(asha, {})).expenses[0];
        expect(handTyped?.bill_check).toBeNull();
    });
    it("allows edit and resubmit after send back", async () => {
        const expense = (await create(asha, { submit: true })).expenses[0];
        if (!expense)
            throw new Error("no expense");
        await founder.post(`/api/expenses/${String(expense.id)}/review`).send({ action: "send_back", note: "Wrong amount" });
        const update = { trip_name: "Pune Site Visit", bill_date: TODAY, paid_to: "Vaishali Restaurant", project_client: "Celeris", category: "travel_meals", amount_original: "400.00", description: "Lunch" };
        expect((await asha.put(`/api/expenses/${String(expense.id)}`).send(update)).status).toBe(200);
        const resubmitted = (await asha.post(`/api/expenses/${String(expense.id)}/submit`)).body;
        expect(resubmitted.expenses[0]?.status).toBe("submitted");
        expect(resubmitted.expenses[0]?.amount_inr).toBe("400.00");
    });
    it("marks a bill without a receipt as not available", async () => {
        const expense = (await create(asha, { paid_to: "Auto rickshaw" })).expenses[0];
        expect(expense?.bill_available).toBe(false);
    });
    it("rejects future dates", async () => {
        const future = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
        expect((await asha.post("/api/expenses").send(expenseBody({ bill_date: future }))).status).toBe(422);
    });
    it("converts foreign currency exactly", async () => {
        const expense = (await create(asha, { currency: "usd", fx_rate: "83.250000", lines: [{ category: "travel_international", amount_original: "10.00" }] })).expenses[0];
        expect(expense?.currency).toBe("USD");
        expect(expense?.amount_inr).toBe("832.50");
    });
    it("summarises a year by month", async () => {
        await create(asha, { submit: true });
        const months = (await asha.get(`/api/expenses/summary?year=${TODAY.slice(0, 4)}`)).body;
        expect(months).toHaveLength(12);
        expect(months.find((m) => m.month === TODAY.slice(0, 7))?.total_inr).toBe("450.00");
    });
});
describe("vendor memory", () => {
    it("returns the employee's own last choice for a vendor, never someone else's", async () => {
        await create(asha, { paid_to: "Vaishali Restaurant", project_client: "Acme" });
        const mine = await asha.get("/api/expenses/vendor-memory").query({ name: "VAISHALI  RESTAURANT" });
        expect(mine.status).toBe(200);
        expect(mine.body).toMatchObject({ paid_to: "Vaishali Restaurant", category: "travel_meals", project_client: "Acme" });
        const other = await rohan.get("/api/expenses/vendor-memory").query({ name: "Vaishali Restaurant" });
        expect(other.body).toBeNull();
    });
});
describe("duplicates and uploads", () => {
    it("refuses the same file twice", async () => {
        const first = await upload(asha);
        await create(asha, { receipt_id: first, submit: true });
        const second = await rohan.post("/api/receipts").attach("file", PNG, { filename: "bill.png", contentType: "image/png" });
        expect(second.body.duplicate_warning).toBeTruthy();
        // No Gemini key in tests: the browser is told to read the bill on the device instead.
        expect(second.body.cloud_available).toBe(false);
        const res = await rohan.post("/api/expenses").send(expenseBody({ receipt_id: second.body.id, submit: true }));
        expect(res.status).toBe(409);
    });
    it("stores a big phone photo smaller, upright, and still catches it uploaded twice", async () => {
        // A noisy 4000 x 3000 photo, as a phone camera sends it (several MB), taken on its side.
        const noise = Buffer.alloc(400 * 300 * 3);
        for (let i = 0; i < noise.length; i++)
            noise[i] = (i * 7919) % 251;
        const photo = await sharp(noise, { raw: { width: 400, height: 300, channels: 3 } }).resize(4000, 3000, { kernel: "nearest" }).jpeg({ quality: 98 }).withMetadata({ orientation: 6 }).toBuffer();
        const first = await asha.post("/api/receipts").attach("file", photo, { filename: "bill.jpg", contentType: "image/jpeg" });
        expect(first.status).toBe(201);
        expect(first.body.size_bytes).toBeLessThan(photo.length / 2);
        const kept = await storage.read((await findOne("receipts", { id: first.body.id })).storage_key);
        const size = await sharp(kept).metadata();
        // Turned upright (portrait) and the short side brought to 1600.
        expect([size.width, size.height]).toEqual([1600, 2133]);
        await create(asha, { receipt_id: first.body.id, submit: true });
        const again = await rohan.post("/api/receipts").attach("file", photo, { filename: "bill.jpg", contentType: "image/jpeg" });
        expect(again.body.duplicate_warning).toBeTruthy();
    });
    it("flags a similar bill", async () => {
        await create(asha, { submit: true });
        const again = await create(asha, { submit: true });
        expect(again.expenses[0]?.possible_duplicate_of).not.toBeNull();
        expect(again.warnings.some((w) => w.includes("already claimed"))).toBe(true);
    });
    it("rejects a fake image", async () => {
        const res = await asha.post("/api/receipts").attach("file", Buffer.from("not an image"), { filename: "bill.png", contentType: "image/png" });
        expect(res.status).toBe(415);
    });
    it("refuses a damaged photo or PDF, so the proof is never unreadable", async () => {
        const photo = await sharp({ create: { width: 800, height: 1000, channels: 3, background: "#ffffff" } }).jpeg().toBuffer();
        const cut = await asha.post("/api/receipts").attach("file", photo.subarray(0, photo.length / 2), { filename: "bill.jpg", contentType: "image/jpeg" });
        expect(cut.status).toBe(422);
        expect(cut.body.detail).toContain("photo is damaged");
        const pdf = await asha.post("/api/receipts").attach("file", Buffer.from("%PDF-1.4\nnot really a pdf"), { filename: "bill.pdf", contentType: "application/pdf" });
        expect(pdf.status).toBe(422);
        expect(pdf.body.detail).toContain("PDF is damaged");
    });
    it("warns about a blurry or tiny photo but still keeps it", async () => {
        const lines = Array.from({ length: 30 }, (_, i) => `<text x="40" y="${String(60 + i * 36)}" font-size="28" font-family="monospace">Item ${String(i)} ........ 100.00</text>`).join("");
        const sharpBill = await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#ffffff" } })
            .composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200">${lines}</svg>`) }])
            .jpeg()
            .toBuffer();
        const clear = await asha.post("/api/receipts").attach("file", sharpBill, { filename: "clear.jpg", contentType: "image/jpeg" });
        expect(clear.status).toBe(201);
        expect(clear.body.quality_warning).toBeNull();
        const blurred = await asha.post("/api/receipts").attach("file", await sharp(sharpBill).blur(6).jpeg().toBuffer(), { filename: "blur.jpg", contentType: "image/jpeg" });
        expect(blurred.status).toBe(201);
        expect(blurred.body.quality_warning).toContain("blurry");
        const tiny = await asha.post("/api/receipts").attach("file", PNG, { filename: "tiny.png", contentType: "image/png" });
        expect(tiny.body.quality_warning).toContain("very small");
    });
    it("keeps cloud reading off by default", async () => {
        const receiptId = await upload(asha);
        const res = await asha.post(`/api/receipts/${String(receiptId)}/cloud-extract`);
        expect(res.status).toBe(503);
        expect(res.body.detail).toContain("switched off");
    });
    it("clears the duplicate flag when the original draft is deleted", async () => {
        const draft = (await create(asha)).expenses[0];
        const flagged = (await create(asha, { submit: true })).expenses[0];
        if (!draft || !flagged)
            throw new Error("missing");
        expect(flagged.possible_duplicate_of).toBe(draft.id);
        expect((await asha.delete(`/api/expenses/${String(draft.id)}`)).status).toBe(204);
        expect((await asha.get(`/api/expenses/${String(flagged.id)}`)).body.possible_duplicate_of).toBeNull();
    });
    it("lets a person submit as many bills as they have, one after another", async () => {
        for (let i = 0; i < 12; i++) {
            const res = await asha.post("/api/expenses").send(expenseBody({ submit: true, amount_original: `${String(100 + i)}.00` }));
            expect(res.status).toBe(201);
        }
        // A sent-back bill can be fixed and resubmitted straight away.
        const draft = (await create(asha, { submit: false })).expenses[0];
        expect((await asha.post(`/api/expenses/${String(draft.id)}/submit`)).status).toBe(200);
        await founder.post(`/api/expenses/${String(draft.id)}/review`).send({ action: "send_back", note: "Fix the date" });
        expect((await asha.post(`/api/expenses/${String(draft.id)}/submit`)).status).toBe(200);
        const mine = (await asha.get("/api/expenses")).body;
        expect(mine.filter((e) => e.status === "submitted").length).toBe(13);
    });
});

describe("the Bills page", () => {
    it("never shows another person's drafts to the founder, even filtered to that person", async () => {
        const draft = await create(asha, { paid_to: "Asha Draft Cafe" });
        await create(asha, { paid_to: "Asha Sent Cafe", submit: true });
        const ashaId = draft.expenses[0].user_id;
        const filtered = (await founder.get(`/api/expenses?user_id=${String(ashaId)}`)).body;
        expect(filtered.map((e) => e.paid_to)).toEqual(["Asha Sent Cafe"]);
        const json = (await founder.get(`/api/exports/json?user_id=${String(ashaId)}`)).body;
        expect(json.expenses.map((e) => e.paid_to)).toEqual(["Asha Sent Cafe"]);
        // Asha still sees her own draft.
        expect((await asha.get("/api/exports/json")).body.expenses.map((e) => e.paid_to)).toContain("Asha Draft Cafe");
    });

    it("downloads one month of the company form", async () => {
        const month = TODAY.slice(0, 7);
        const sent = await create(asha, { paid_to: "Asha Month Cafe", submit: true });
        expect((await founder.post(`/api/expenses/${String(sent.expenses[0].id)}/review`).send({ action: "approve" })).status).toBe(200);
        const excel = await asha.get(`/api/exports/excel?month=${month}`).buffer(true).parse(binary);
        expect(excel.status).toBe(200);
        expect(excel.headers["content-disposition"]).toMatch(/Reimbursement-Asha-Verma-[A-Z][a-z]{2}-\d{4}\.xlsx/);
        expect((await asha.get("/api/exports/excel?month=2026-13")).status).toBe(422);
        // A month with no approved bills says so rather than sending an empty form.
        const empty = await asha.get("/api/exports/pdf?month=2001-02");
        expect(empty.status).toBe(404);
        expect(empty.body.detail).toMatch(/no approved or paid bills in February 2001/);
        expect((await asha.get(`/api/exports/excel?year=1999&month=${month}`)).status).toBe(422);
    });
});

describe("monthly budgets", () => {
    const month = TODAY.slice(0, 7);
    const bill = (amount, extra = {}) => ({ lines: [{ category: "travel_meals", amount_original: amount, description: "Lunch" }], ...extra });
    const budgetFor = async (agent, name) => (await agent.get(`/api/budgets?month=${month}`)).body.find((b) => b.full_name === name);

    it("colours green up to 90%, yellow above 90% up to 100%, red above 100%", () => {
        expect(budgetLevel(0, 400_000)).toBe("green");
        expect(budgetLevel(360_000, 400_000)).toBe("green");
        expect(budgetLevel(360_001, 400_000)).toBe("yellow");
        expect(budgetLevel(400_000, 400_000)).toBe("yellow");
        expect(budgetLevel(400_001, 400_000)).toBe("red");
    });

    it("gives new people their role's budget unless one is set", async () => {
        const add = (email, role, extra = {}) => founder.post("/api/users").send({ email, full_name: email.split("@")[0], role, password: PASSWORD, ...extra });
        expect((await add("emp@xpns.test", "employee")).body.monthly_budget_inr).toBe("4000.00");
        expect((await add("boss@xpns.test", "admin")).body.monthly_budget_inr).toBe("5000.00");
        expect((await add("custom@xpns.test", "employee", { monthly_budget_inr: "6500" })).body.monthly_budget_inr).toBe("6500.00");
        expect((await add("zero@xpns.test", "employee", { monthly_budget_inr: "0" })).status).toBe(422);
    });

    it("counts sent bills but not drafts, and the founder sees everyone", async () => {
        await create(asha, bill("3700.00", { submit: true }));
        await create(asha, bill("900.00"));
        const mine = (await asha.get(`/api/budgets?month=${month}`)).body;
        expect(mine).toHaveLength(1);
        expect(mine[0]).toMatchObject({ full_name: "Asha Verma", budget_inr: "4000.00", spent_inr: "3700.00", left_inr: "300.00", percent: 92.5, level: "yellow", bills: 1 });
        const all = (await founder.get(`/api/budgets?month=${month}`)).body;
        expect(all.map((b) => b.full_name).sort()).toEqual(["Asha Verma", "Founder", "Rohan Mehta"]);
        expect((await asha.get("/api/budgets?month=2026-13")).status).toBe(422);
    });

    it("lets the founder change a budget, and goes red when it is passed", async () => {
        await create(asha, bill("4200.00", { submit: true }));
        expect((await budgetFor(founder, "Asha Verma")).level).toBe("red");
        const ashaId = (await budgetFor(founder, "Asha Verma")).user_id;
        expect((await asha.patch(`/api/users/${String(ashaId)}`).send({ monthly_budget_inr: "9000" })).status).toBe(403);
        const res = await founder.patch(`/api/users/${String(ashaId)}`).send({ monthly_budget_inr: "5000" });
        expect(res.body.monthly_budget_inr).toBe("5000.00");
        expect(await budgetFor(founder, "Asha Verma")).toMatchObject({ level: "green", percent: 84 });
    });
});
