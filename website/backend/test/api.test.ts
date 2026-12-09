import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";

import { Workbook } from "../src/services/excel/xlsx.js";
import { PASSWORD, PNG, TODAY, agentFor, expenseBody, getApp, resetDb, upload, type Agent } from "./helpers.js";

interface Expense {
  id: number;
  user_id: number;
  status: string;
  split_group: string | null;
  project_client: string;
  bill_available: boolean;
  currency: string;
  amount_inr: string;
  possible_duplicate_of: number | null;
  gstin: string;
}
interface Created {
  expenses: Expense[];
  warnings: string[];
}

const binary = (res: request.Response, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on("data", (c: Buffer) => chunks.push(c));
  res.on("end", () => {
    cb(null, Buffer.concat(chunks));
  });
};

let founder: Agent, asha: Agent, rohan: Agent;

beforeEach(async () => {
  await resetDb();
  [founder, asha, rohan] = await Promise.all([agentFor("founder@xpns.test"), agentFor("asha@xpns.test"), agentFor("rohan@xpns.test")]);
});

async function create(agent: Agent, overrides: Record<string, unknown> = {}): Promise<Created> {
  const res = await agent.post("/api/expenses").send(expenseBody(overrides));
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as Created;
}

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
    const token = (res.body as { token: string }).token;
    const me = await request(getApp()).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    expect(me.status).toBe(200);
  });

  it("shows the welcome once, until the person finishes it", async () => {
    expect(((await asha.get("/api/auth/me")).body as { onboarded: boolean }).onboarded).toBe(false);
    expect((await asha.post("/api/auth/onboarded")).status).toBe(204);
    expect(((await asha.get("/api/auth/me")).body as { onboarded: boolean }).onboarded).toBe(true);
    expect(((await rohan.get("/api/auth/me")).body as { onboarded: boolean }).onboarded).toBe(false);
  });

  it("signs out deactivated people", async () => {
    const users = (await founder.get("/api/users")).body as { id: number; email: string }[];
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
    if (!expense) throw new Error("no expense");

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

  it("hides drafts from the founder's queue", async () => {
    await create(asha);
    expect((await founder.get("/api/expenses")).body).toEqual([]);
  });
});

describe("workflow", () => {
  it("runs submit → approve → paid and fills the Excel", async () => {
    const trip = (
      await asha.post("/api/trips").send({ name: "Pune visit", project_client: "Flowgenix", start_date: TODAY, end_date: TODAY })
    ).body as { id: number };
    const receiptId = await upload(asha);
    const created = await create(asha, {
      trip_id: trip.id,
      receipt_id: receiptId,
      paid_to: "Hotel Saffron",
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
    if (!room || !food) throw new Error("expected two rows");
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
    expect((paid.body as Expense).status).toBe("paid");

    const advance = { user_id: room.user_id, trip_id: trip.id, amount_inr: "1000", given_on: TODAY };
    expect((await asha.post("/api/advances").send(advance)).status).toBe(403);
    expect((await founder.post("/api/advances").send(advance)).status).toBe(201);

    const year = TODAY.slice(0, 4);
    const exported = await asha.get(`/api/exports/excel?year=${year}`).buffer(true).parse(binary);
    expect(exported.status).toBe(200);
    expect(exported.headers["content-disposition"]).toContain(`Reimbursement-Asha-Verma-${year}.xlsx`);
    const book = await Workbook.load(exported.body as Buffer);
    const sheet = book.sheets[Number(TODAY.slice(5, 7)) - 1];
    if (!sheet) throw new Error("no sheet");
    expect(sheet.read("F9").value).toBe(4000);
    expect(sheet.read("G10").value).toBe(720);
    expect(sheet.read("W27").value).toBe(1000);
    expect(sheet.read("E9").value).toBe("Yes");
    expect(sheet.read("A3").value).toBe("Employee:  Asha Verma");

    const json = (await asha.get(`/api/exports/json?year=${year}`)).body as { count: number; expenses: Expense[] };
    expect(json.count).toBe(2);
    expect(json.expenses[0]?.gstin).toBe("27AAPFU0939F1ZV");
    const history = (await asha.get(`/api/expenses/${String(room.id)}/history`)).body as { to: string }[];
    expect(history.map((h) => h.to)).toEqual(["submitted", "approved", "paid"]);
  });

  it("allows edit and resubmit after send back", async () => {
    const expense = (await create(asha, { submit: true })).expenses[0];
    if (!expense) throw new Error("no expense");
    await founder.post(`/api/expenses/${String(expense.id)}/review`).send({ action: "send_back", note: "Wrong amount" });
    const update = { bill_date: TODAY, paid_to: "Vaishali Restaurant", category: "travel_meals", amount_original: "400.00", description: "Lunch" };
    expect((await asha.put(`/api/expenses/${String(expense.id)}`).send(update)).status).toBe(200);
    const resubmitted = (await asha.post(`/api/expenses/${String(expense.id)}/submit`)).body as Created;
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
    const expense = (
      await create(asha, { currency: "usd", fx_rate: "83.250000", lines: [{ category: "travel_international", amount_original: "10.00" }] })
    ).expenses[0];
    expect(expense?.currency).toBe("USD");
    expect(expense?.amount_inr).toBe("832.50");
  });

  it("summarises a year by month", async () => {
    await create(asha, { submit: true });
    const months = (await asha.get(`/api/expenses/summary?year=${TODAY.slice(0, 4)}`)).body as { month: string; total_inr: string }[];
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
    expect((second.body as { duplicate_warning: string | null }).duplicate_warning).toBeTruthy();
    // No Gemini key in tests: the browser is told to read the bill on the device instead.
    expect((second.body as { cloud_available: boolean }).cloud_available).toBe(false);
    const res = await rohan.post("/api/expenses").send(expenseBody({ receipt_id: (second.body as { id: number }).id, submit: true }));
    expect(res.status).toBe(409);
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

  it("keeps cloud reading off by default", async () => {
    const receiptId = await upload(asha);
    const res = await asha.post(`/api/receipts/${String(receiptId)}/cloud-extract`);
    expect(res.status).toBe(503);
    expect((res.body as { detail: string }).detail).toContain("switched off");
  });

  it("clears the duplicate flag when the original draft is deleted", async () => {
    const draft = (await create(asha)).expenses[0];
    const flagged = (await create(asha, { submit: true })).expenses[0];
    if (!draft || !flagged) throw new Error("missing");
    expect(flagged.possible_duplicate_of).toBe(draft.id);
    expect((await asha.delete(`/api/expenses/${String(draft.id)}`)).status).toBe(204);
    expect(((await asha.get(`/api/expenses/${String(flagged.id)}`)).body as Expense).possible_duplicate_of).toBeNull();
  });
});
