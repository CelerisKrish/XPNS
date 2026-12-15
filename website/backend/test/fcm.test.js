import { beforeEach, describe, expect, it } from "vitest";
import { col } from "../src/db/database.js";
import { setFcmSender, StaleToken } from "../src/services/fcm.js";
import { agentFor, expenseBody, resetDb, upload } from "./helpers.js";

const TOKEN = (who) => `fcm-token-for-${who}-${"x".repeat(40)}`;
const settle = () => new Promise((resolve) => { setTimeout(resolve, 150); });

describe("phone alerts through Firebase (Android app)", () => {
    let sent;
    beforeEach(async () => {
        await resetDb();
        sent = [];
        setFcmSender(async (token, message) => {
            if (token.includes("gone"))
                throw new StaleToken("UNREGISTERED");
            sent.push({ token, ...message });
        });
    });

    it("alerts the founder's phone the moment a bill is submitted, and the employee when it is decided", async () => {
        const founder = await agentFor("founder@xpns.test");
        const asha = await agentFor("asha@xpns.test");
        expect((await founder.post("/api/notifications/device").send({ token: TOKEN("founder"), platform: "android" })).status).toBe(204);
        expect((await asha.post("/api/notifications/device").send({ token: TOKEN("asha") })).status).toBe(204);

        const receipt = await upload(asha);
        const created = await asha.post("/api/expenses").send(expenseBody({ receipt_id: receipt, submit: true, paid_to: "Harbour View" }));
        expect(created.status).toBe(201);
        const bill = created.body.expenses[0];
        await settle();
        expect(sent).toHaveLength(2);
        expect(sent.find((s) => s.token === TOKEN("founder"))).toMatchObject({ title: "New bill from Asha Verma", url: `/expenses/${String(bill.id)}` });
        // Asha's own phone gets a receipt for what she sent.
        expect(sent.find((s) => s.token === TOKEN("asha"))).toMatchObject({ title: "Bill sent for approval", url: `/expenses/${String(bill.id)}` });

        sent.length = 0;
        expect((await founder.post(`/api/expenses/${String(bill.id)}/review`).send({ action: "approve" })).status).toBe(200);
        await settle();
        expect(sent).toEqual([expect.objectContaining({ token: TOKEN("asha"), url: `/expenses/${String(bill.id)}` })]);
    });

    it("moves a phone to whoever signs in on it, and forgets it on sign-out", async () => {
        const asha = await agentFor("asha@xpns.test");
        const rohan = await agentFor("rohan@xpns.test");
        await asha.post("/api/notifications/device").send({ token: TOKEN("shared") });
        await rohan.post("/api/notifications/device").send({ token: TOKEN("shared") });
        const rows = await col("device_tokens").find({ token: TOKEN("shared") }).toArray();
        expect(rows).toHaveLength(1);
        expect(rows[0].user_id).toBe(3);
        // Asha cannot remove Rohan's phone; Rohan can.
        await asha.post("/api/notifications/device/remove").send({ token: TOKEN("shared") });
        expect(await col("device_tokens").countDocuments()).toBe(1);
        await rohan.post("/api/notifications/device/remove").send({ token: TOKEN("shared") });
        expect(await col("device_tokens").countDocuments()).toBe(0);
    });

    it("drops phones Firebase says are gone, and refuses junk tokens", async () => {
        const founder = await agentFor("founder@xpns.test");
        const asha = await agentFor("asha@xpns.test");
        await founder.post("/api/notifications/device").send({ token: TOKEN("founder-gone") });
        expect((await founder.post("/api/notifications/device").send({ token: "short" })).status).toBe(422);
        const receipt = await upload(asha);
        await asha.post("/api/expenses").send(expenseBody({ receipt_id: receipt, submit: true }));
        await settle();
        expect(await col("device_tokens").countDocuments({ token: TOKEN("founder-gone") })).toBe(0);
    });

    it("needs a signed-in person", async () => {
        const { default: request } = await import("supertest");
        const { getApp } = await import("./helpers.js");
        expect((await request(getApp()).post("/api/notifications/device").send({ token: TOKEN("x") })).status).toBe(401);
    });
});
