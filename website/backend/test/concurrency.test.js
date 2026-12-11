import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../src/db/database.js";
import { agentFor, expenseBody, resetDb } from "./helpers.js";

/**
 * Founder and employee acting on the same bill at the same time: whatever the founder decides
 * must be about the version they saw, and two decisions can never both go through.
 */
let founder, asha;
beforeEach(async () => {
    await resetDb();
    [founder, asha] = await Promise.all([agentFor("founder@xpns.test"), agentFor("asha@xpns.test")]);
});
async function submitted(overrides = {}) {
    const res = await asha.post("/api/expenses").send(expenseBody({ submit: true, ...overrides }));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.expenses[0];
}
/** The flat body the edit endpoint takes. */
const editBody = (overrides = {}) => ({ trip_name: "Pune Site Visit", bill_date: expenseBody().bill_date, paid_to: "Vaishali Restaurant", project_client: "Celeris", description: "Lunch", category: "travel_meals", currency: "INR", amount_original: "450.00", ...overrides });
const history = async (id) => (await founder.get(`/api/expenses/${String(id)}/history`)).body;

describe("decisions on the version seen", () => {
    it("refuses an approval made on details that changed since", async () => {
        const bill = await submitted();
        const seen = bill.updated_at;
        // Sent back from another tab; the employee changes the amount and submits again.
        expect((await founder.post(`/api/expenses/${String(bill.id)}/review`).send({ action: "send_back", note: "Fix it", version: seen })).status).toBe(200);
        const now = (await asha.get(`/api/expenses/${String(bill.id)}`)).body;
        const edited = await asha.put(`/api/expenses/${String(bill.id)}`).send({ ...editBody({ amount_original: "9999.00" }), version: now.updated_at });
        expect(edited.status, JSON.stringify(edited.body)).toBe(200);
        const again = edited.body.expenses[0];
        expect((await asha.post(`/api/expenses/${String(bill.id)}/submit`).send({ version: again.updated_at })).status).toBe(200);
        // The first tab still shows the old version: approving it is refused.
        const stale = await founder.post(`/api/expenses/${String(bill.id)}/review`).send({ action: "approve", version: seen });
        expect(stale.status).toBe(409);
        expect(stale.body.detail).toMatch(/changed after you opened it/);
        const fresh = (await founder.get(`/api/expenses/${String(bill.id)}`)).body;
        expect(fresh.status).toBe("submitted");
        expect((await founder.post(`/api/expenses/${String(bill.id)}/review`).send({ action: "approve", version: fresh.updated_at })).status).toBe(200);
    });

    it("lets only one of two simultaneous decisions through, with one history entry", async () => {
        const bill = await submitted();
        const [a, b] = await Promise.all([
            founder.post(`/api/expenses/${String(bill.id)}/review`).send({ action: "approve", version: bill.updated_at }),
            founder.post(`/api/expenses/${String(bill.id)}/review`).send({ action: "send_back", note: "No", version: bill.updated_at }),
        ]);
        expect([a.status, b.status].sort()).toEqual([200, 409]);
        const decisions = (await history(bill.id)).filter((h) => h.from === "submitted");
        expect(decisions).toHaveLength(1);
        const row = await db().selectFrom("expenses").select("status").where("id", "=", bill.id).executeTakeFirstOrThrow();
        expect(row.status).toBe(decisions[0].to);
    });

    it("says who got there first when the status already moved on", async () => {
        const bill = await submitted();
        expect((await founder.post(`/api/expenses/${String(bill.id)}/review`).send({ action: "approve" })).status).toBe(200);
        const late = await founder.post(`/api/expenses/${String(bill.id)}/review`).send({ action: "reject", note: "Late", version: bill.updated_at });
        expect(late.status).toBe(409);
    });

    it("refuses paying or reopening on an old version, and still reopens on the current one", async () => {
        const bill = await submitted();
        const approved = (await founder.post(`/api/expenses/${String(bill.id)}/review`).send({ action: "approve", version: bill.updated_at })).body;
        expect((await founder.post(`/api/expenses/${String(bill.id)}/paid`).send({ paid_at: bill.bill_date, version: bill.updated_at })).status).toBe(409);
        expect((await founder.post(`/api/expenses/${String(bill.id)}/reopen`).send({ reason: "Amount typed wrong", version: bill.updated_at })).status).toBe(409);
        const reopened = await founder.post(`/api/expenses/${String(bill.id)}/reopen`).send({ reason: "Amount typed wrong", version: approved.updated_at });
        expect(reopened.status, JSON.stringify(reopened.body)).toBe(200);
        expect(reopened.body.status).toBe("submitted");
        expect((await history(bill.id)).at(-1)).toMatchObject({ from: "approved", to: "reopened", note: "Amount typed wrong" });
    });

    it("refuses an employee edit from a screen older than the bill", async () => {
        const draft = (await asha.post("/api/expenses").send(expenseBody())).body.expenses[0];
        expect((await asha.put(`/api/expenses/${String(draft.id)}`).send({ ...editBody({ paid_to: "First tab" }), version: draft.updated_at })).status).toBe(200);
        // The second tab still holds the version before the first tab's save.
        expect((await asha.put(`/api/expenses/${String(draft.id)}`).send({ ...editBody({ paid_to: "Second tab" }), version: draft.updated_at })).status).toBe(409);
        expect((await asha.get(`/api/expenses/${String(draft.id)}`)).body.paid_to).toBe("First tab");
    });

    it("never deletes a bill another tab submitted meanwhile", async () => {
        const draft = (await asha.post("/api/expenses").send(expenseBody())).body.expenses[0];
        const [del, sub] = await Promise.all([
            asha.delete(`/api/expenses/${String(draft.id)}`),
            asha.post(`/api/expenses/${String(draft.id)}/submit`).send({ version: draft.updated_at }),
        ]);
        const row = await db().selectFrom("expenses").select("status").where("id", "=", draft.id).executeTakeFirst();
        if (sub.status === 200) {
            expect(del.status).toBe(409);
            expect(row?.status).toBe("submitted");
        }
        else {
            expect(del.status).toBe(204);
            expect(row).toBeUndefined();
        }
    });
});
