import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { performance } from "node:perf_hooks";
import { Blob } from "node:buffer";
import sharp from "sharp";
import { findAll, findOne, updateMany } from "../src/db/database.js";
import { closeLive, liveClients } from "../src/services/live.js";
import { pdfText } from "../src/services/pdf.js";
import { setPushSender } from "../src/services/push.js";
import { PASSWORD, expenseBody, getApp, resetDb } from "./helpers.js";

/** Live sync over a real socket: open each person's stream, act, and read what arrives. */
let server, base;
beforeAll(async () => {
    server = getApp().listen(0);
    await new Promise((resolve) => { server.once("listening", resolve); });
    base = `http://127.0.0.1:${String(server.address().port)}`;
});
afterAll(async () => {
    closeLive();
    await new Promise((resolve) => { server.close(resolve); });
});
beforeEach(async () => {
    closeLive();
    await resetDb();
});

async function tokenFor(email) {
    const res = await fetch(`${base}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: PASSWORD }) });
    return (await res.json()).token;
}
const call = (token, method, path, body) => fetch(`${base}/api${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
});

/** Opens a stream and collects its "change" events. */
async function listen(token) {
    const controller = new AbortController();
    const res = await fetch(`${base}/api/events`, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const events = [];
    const notes = [];
    const syncs = [];
    let ended = false;
    let ready;
    const isReady = new Promise((resolve) => { ready = resolve; });
    void (async () => {
        const decoder = new TextDecoder();
        let buffer = "";
        try {
            for await (const chunk of res.body) {
                buffer += decoder.decode(chunk, { stream: true });
                let end;
                while ((end = buffer.indexOf("\n\n")) >= 0) {
                    const block = buffer.slice(0, end);
                    buffer = buffer.slice(end + 2);
                    const name = /^event: (.+)$/m.exec(block)?.[1];
                    const data = /^data: (.+)$/m.exec(block)?.[1];
                    if (name === "ready")
                        ready();
                    if (name === "change" && data)
                        events.push({ ...JSON.parse(data), receivedAt: performance.now() });
                    if (name === "notification" && data)
                        notes.push(JSON.parse(data));
                    if (name === "sync" && data)
                        syncs.push(JSON.parse(data).scope);
                }
            }
            ended = true;
        }
        catch {
            // closed by the test
        }
    })();
    await isReady;
    return { events, notes, syncs, ended: () => ended, close: () => { controller.abort(); } };
}
const settle = () => new Promise((resolve) => { setTimeout(resolve, 150); });

describe("live sync", () => {
    it("needs a signed-in person", async () => {
        expect((await fetch(`${base}/api/events`)).status).toBe(401);
    });
    it("brings a submitted bill to the founder at once, and the decision back to the employee", async () => {
        const [founderToken, ashaToken, rohanToken] = await Promise.all([tokenFor("founder@xpns.test"), tokenFor("asha@xpns.test"), tokenFor("rohan@xpns.test")]);
        const founder = await listen(founderToken);
        const asha = await listen(ashaToken);
        const rohan = await listen(rohanToken);
        expect(liveClients()).toBe(3);

        // A draft stays private to Asha.
        const draft = (await (await call(ashaToken, "POST", "/expenses", expenseBody())).json()).expenses[0];
        await settle();
        expect(asha.events.map((e) => e.kind)).toEqual(["created"]);
        expect(founder.events).toEqual([]);

        // Sending it reaches the founder straight away, with who sent what.
        expect((await call(ashaToken, "POST", `/expenses/${String(draft.id)}/submit`)).status).toBe(200);
        await settle();
        expect(founder.events).toHaveLength(1);
        expect(founder.events[0]).toMatchObject({ kind: "submitted", ids: [draft.id], owner_name: "Asha Verma", paid_to: "Vaishali Restaurant", amount_inr: "450.00", status: "submitted" });

        // The decision goes back to Asha; Rohan, another employee, hears nothing of Asha's bills.
        expect((await call(founderToken, "POST", `/expenses/${String(draft.id)}/review`, { action: "approve" })).status).toBe(200);
        await settle();
        expect(asha.events.at(-1)).toMatchObject({ kind: "approved", actor_name: "Founder", status: "approved" });
        expect(rohan.events).toEqual([]);

        // A bill created and submitted in one go reaches the founder too.
        await call(ashaToken, "POST", "/expenses", expenseBody({ submit: true, paid_to: "Meru Cabs" }));
        await settle();
        expect(founder.events.at(-1)).toMatchObject({ kind: "submitted", paid_to: "Meru Cabs" });

        founder.close();
        asha.close();
        rohan.close();
        await settle();
        expect(liveClients()).toBe(0);
    });
    it("delivers every one of 25 bills to the founder, each well within a second of being sent", async () => {
        const [founderToken, ashaToken, rohanToken] = await Promise.all([tokenFor("founder@xpns.test"), tokenFor("asha@xpns.test"), tokenFor("rohan@xpns.test")]);
        const founder = await listen(founderToken);
        // A second founder screen (another tab or phone) gets them all too.
        const founderPhone = await listen(founderToken);
        const sentAt = new Map();
        // Asha sends 15 one after another while Rohan sends 10 at the same moment.
        const send = async (token, name) => {
            const started = performance.now();
            const res = await call(token, "POST", "/expenses", expenseBody({ submit: true, paid_to: name }));
            expect(res.status).toBe(201);
            const id = (await res.json()).expenses[0].id;
            sentAt.set(id, { started, answered: performance.now() });
        };
        const asha = (async () => {
            for (let i = 1; i <= 15; i++)
                await send(ashaToken, `Asha bill ${String(i)}`);
        })();
        const rohan = Promise.all(Array.from({ length: 10 }, (_, i) => send(rohanToken, `Rohan bill ${String(i + 1)}`)));
        await Promise.all([asha, rohan]);
        await settle();
        for (const screen of [founder, founderPhone]) {
            const submitted = screen.events.filter((e) => e.kind === "submitted");
            expect(submitted).toHaveLength(25);
            expect(new Set(submitted.map((e) => e.ids[0])).size).toBe(25);
            for (const event of submitted) {
                const sent = sentAt.get(event.ids[0]);
                // From pressing Submit to the founder's screen knowing about it.
                expect(event.receivedAt - sent.started).toBeLessThan(1000);
                // And no later than a moment after the employee's own screen got its answer.
                expect(event.receivedAt - sent.answered).toBeLessThan(250);
            }
        }
        // The founder's list, fetched as the screen does on each event, has all 25 waiting.
        const queue = await (await call(founderToken, "GET", "/expenses?status=submitted")).json();
        expect(queue).toHaveLength(25);
        founder.close();
        founderPhone.close();
    });
    it("ends the stream of a person who is deactivated", async () => {
        const ashaToken = await tokenFor("asha@xpns.test");
        await listen(ashaToken);
        expect(liveClients()).toBe(1);
        await updateMany("users", { email: "asha@xpns.test" }, { is_active: 0 });
        expect((await fetch(`${base}/api/events`, { headers: { Authorization: `Bearer ${ashaToken}` } })).status).toBe(401);
    });

    it("keeps advances, people and the bell in step across screens", async () => {
        const founderToken = await tokenFor("founder@xpns.test");
        const [ashaToken, rohanToken] = await Promise.all([tokenFor("asha@xpns.test"), tokenFor("rohan@xpns.test")]);
        const asha = (await findOne("users", { email: "asha@xpns.test" }, { fields: ["id"] })).id;
        const [founderTab, ashaPhone, ashaLaptop, rohan] = await Promise.all([listen(founderToken), listen(ashaToken), listen(ashaToken), listen(rohanToken)]);
        // An advance recorded on one founder screen reaches every founder screen and the person it is for.
        expect((await call(founderToken, "POST", "/advances", { user_id: asha, amount_inr: "500.00", given_on: expenseBody().bill_date, note: "" })).status).toBe(201);
        // The bell read on the phone clears on the laptop, and only there.
        expect((await call(ashaToken, "POST", "/notifications/read", {})).status).toBe(204);
        await settle();
        expect(founderTab.syncs).toContain("advances");
        expect(ashaLaptop.syncs).toEqual(expect.arrayContaining(["advances", "notifications"]));
        expect(rohan.syncs).toEqual([]);
        expect(founderTab.syncs).not.toContain("notifications");
        // Deactivating ends their open streams at once, not after the 30-second check.
        expect((await call(founderToken, "PATCH", `/users/${String(asha)}`, { is_active: false })).status).toBe(200);
        await settle();
        expect(ashaPhone.ended() && ashaLaptop.ended()).toBe(true);
        expect(founderTab.syncs).toContain("people");
        founderTab.close();
        rohan.close();
    });
});

/**
 * Every feature on one bill, start to finish, so a new feature can never quietly drop an old one:
 * upload -> fake-bill risk -> live sync -> founder's notification (carrying the risk) -> phone push
 * -> sent back with a reason -> employee notified -> resubmitted -> approved -> employee notified
 * -> the founder's downloads carry the risk, the employee's never do.
 */
describe("all features together", () => {
    it("takes one bill from upload to approval, telling the right person at every step", async () => {
        const pushed = [];
        setPushSender(async (sub, payload) => {
            if (sub.endpoint.includes("gone"))
                throw Object.assign(new Error("Gone"), { statusCode: 410 });
            pushed.push({ endpoint: sub.endpoint, ...JSON.parse(payload) });
        });
        const [founderToken, ashaToken, rohanToken] = await Promise.all([tokenFor("founder@xpns.test"), tokenFor("asha@xpns.test"), tokenFor("rohan@xpns.test")]);
        const keys = { p256dh: "B".repeat(87), auth: "A".repeat(22) };
        for (const [token, endpoint] of [[founderToken, "https://push.example/founder-phone"], [ashaToken, "https://push.example/asha-phone"], [ashaToken, "https://push.example/asha-gone"]])
            expect((await call(token, "POST", "/notifications/subscribe", { endpoint, keys })).status).toBe(204);
        // Only real push addresses are kept.
        expect((await call(ashaToken, "POST", "/notifications/subscribe", { endpoint: "http://evil.example/x", keys })).status).toBe(422);

        const founder = await listen(founderToken);
        const asha = await listen(ashaToken);
        const rohan = await listen(rohanToken);

        // 1. Asha uploads a bill made by an AI tool and sends it.
        const ai = await sharp({ create: { width: 1024, height: 1024, channels: 3, background: "#f4f1ea" } }).jpeg().withExif({ IFD0: { Software: "Midjourney" } }).toBuffer();
        const form = new globalThis.FormData();
        form.append("file", new Blob([ai], { type: "image/jpeg" }), "bill.jpg");
        const uploaded = await fetch(`${base}/api/receipts`, { method: "POST", headers: { Authorization: `Bearer ${ashaToken}` }, body: form });
        expect(uploaded.status).toBe(201);
        const receiptId = (await uploaded.json()).id;
        const sent = await call(ashaToken, "POST", "/expenses", expenseBody({ receipt_id: receiptId, submit: true, paid_to: "Grand Palace Hotel" }));
        const bill = (await sent.json()).expenses[0];
        await settle();

        // 2. The founder's screen reloads it and the founder is told plainly that AI made it.
        expect(founder.events.at(-1)).toMatchObject({ kind: "submitted", ids: [bill.id] });
        expect(founder.notes).toHaveLength(1);
        expect(founder.notes[0]).toMatchObject({ kind: "submitted", expense_id: bill.id, title: "AI-generated bill from Asha Verma", tone: "error" });
        expect(founder.notes[0].body).toMatch(/Grand Palace Hotel · ₹.*AI-generated by Midjourney: The file names an AI tool as its maker: Midjourney/);
        // ...and on the founder's phone, even with XPNS closed.
        // Asha's phone gets her own receipt instead, never the founder's wording.
        expect(pushed).toHaveLength(2);
        expect(pushed).toEqual(expect.arrayContaining([
            expect.objectContaining({ endpoint: "https://push.example/founder-phone", title: "AI-generated bill from Asha Verma", url: `/expenses/${String(bill.id)}` }),
            expect.objectContaining({ endpoint: "https://push.example/asha-phone", title: "Bill sent for approval", url: `/expenses/${String(bill.id)}` }),
        ]));
        // Asha gets a receipt for her own bill; Rohan hears nothing at all.
        expect(asha.notes).toHaveLength(1);
        expect(asha.notes[0]).toMatchObject({ kind: "submitted", title: "Bill sent for approval", tone: "info" });
        expect(asha.notes[0].body).toMatch(/Grand Palace Hotel · ₹.* · waiting for the founder/);
        expect(rohan.events).toEqual([]);
        expect(rohan.notes).toEqual([]);
        // The bell keeps it after a reload.
        const bell = await (await call(founderToken, "GET", "/notifications")).json();
        expect(bell.unread).toBe(1);
        expect(bell.items[0].expense_id).toBe(bill.id);

        // 3. The founder sends it back with a reason; Asha is told at once, reason included, on her phone too.
        pushed.length = 0;
        expect((await call(founderToken, "POST", `/expenses/${String(bill.id)}/review`, { action: "send_back", note: "Please upload the hotel's original invoice" })).status).toBe(200);
        await settle();
        expect(asha.notes.at(-1)).toMatchObject({ kind: "sent_back", title: "Bill sent back to you", tone: "warning" });
        expect(asha.notes.at(-1).body).toContain("Please upload the hotel's original invoice");
        expect(pushed.map((p) => p.endpoint)).toEqual(["https://push.example/asha-phone"]);
        // A phone that has gone away (410) is forgotten.
        expect((await findAll("push_subscriptions", {}, { fields: ["endpoint"] })).map((s) => s.endpoint)).not.toContain("https://push.example/asha-gone");

        // 4. Asha sends it again; the founder is notified again.
        expect((await call(ashaToken, "POST", `/expenses/${String(bill.id)}/submit`)).status).toBe(200);
        await settle();
        expect(founder.notes).toHaveLength(2);

        // 5. Approved: Asha is told.
        expect((await call(founderToken, "POST", `/expenses/${String(bill.id)}/review`, { action: "approve" })).status).toBe(200);
        await settle();
        expect(asha.notes.at(-1)).toMatchObject({ kind: "approved", title: "Bill approved", tone: "success" });
        expect(asha.notes.at(-1).body).toContain("approved by Founder");
        expect(asha.events.at(-1)).toMatchObject({ kind: "approved", status: "approved" });

        // 6. Reading the bell: two receipts for what she sent, sent back, approved.
        expect((await (await call(ashaToken, "GET", "/notifications")).json()).unread).toBe(4);
        expect((await call(ashaToken, "POST", "/notifications/read", {})).status).toBe(204);
        expect((await (await call(ashaToken, "GET", "/notifications")).json()).unread).toBe(0);
        // The founder's are untouched by Asha reading hers.
        expect((await (await call(founderToken, "GET", "/notifications")).json()).unread).toBe(2);

        // 7. The founder's PDF carries the risk; Asha's never does.
        const year = bill.bill_date.slice(0, 4);
        const founderPdf = Buffer.from(await (await call(founderToken, "GET", `/exports/pdf?year=${year}&user_id=${String(bill.user_id)}`)).arrayBuffer());
        const ashaPdf = Buffer.from(await (await call(ashaToken, "GET", `/exports/pdf?year=${year}`)).arrayBuffer());
        expect(await pdfText(founderPdf)).toMatch(/Fake-bill risk 9\d%/);
        expect(await pdfText(ashaPdf)).not.toMatch(/fake/i);

        founder.close();
        asha.close();
        rohan.close();
    }, 20_000);
});
