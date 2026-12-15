import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { col } from "../src/db/database.js";
import { agentFor, getApp, PASSWORD, resetDb } from "./helpers.js";

const NEW_PASSWORD = "my-own-secret-42";

async function signIn(email, password) {
    const agent = request.agent(getApp());
    const res = await agent.post("/api/auth/login").send({ email, password });
    return { agent, res };
}

describe("a first password someone else chose", () => {
    beforeEach(resetDb);

    it("must be replaced before anything else works", async () => {
        const founder = await agentFor("founder@xpns.test");
        const created = await founder.post("/api/users").send({ email: "meera@xpns.test", full_name: "Meera Shah", role: "employee", password: "meera@xpns-first" });
        expect(created.status).toBe(201);
        expect(created.body.must_change_password).toBe(true);

        const { agent, res } = await signIn("meera@xpns.test", "meera@xpns-first");
        expect(res.status).toBe(200);
        expect(res.body.user.must_change_password).toBe(true);
        // Only her own details and the password change work until then.
        expect((await agent.get("/api/auth/me")).status).toBe(200);
        expect((await agent.get("/api/expenses")).status).toBe(403);
        expect((await agent.get("/api/notifications")).status).toBe(403);
        expect((await agent.get("/api/exports/json")).status).toBe(403);
        // Keeping the given password does not count.
        expect((await agent.post("/api/auth/password").send({ current_password: "meera@xpns-first", new_password: "meera@xpns-first" })).status).toBe(400);
        expect((await agent.post("/api/auth/password").send({ current_password: "meera@xpns-first", new_password: NEW_PASSWORD })).status).toBe(204);

        const me = await agent.get("/api/auth/me");
        expect(me.body.must_change_password).toBe(false);
        expect((await agent.get("/api/expenses")).status).toBe(200);
        // The old password is gone.
        expect((await signIn("meera@xpns.test", "meera@xpns-first")).res.status).toBe(401);
    });

    it("comes back when the founder resets someone's password", async () => {
        const founder = await agentFor("founder@xpns.test");
        const asha = await col("users").findOne({ email: "asha@xpns.test" });
        expect((await founder.post(`/api/users/${String(asha.id)}/password`).send({ password: "asha@xpns-reset" })).status).toBe(204);
        const { agent } = await signIn("asha@xpns.test", "asha@xpns-reset");
        expect((await agent.get("/api/expenses")).status).toBe(403);
        expect((await signIn("asha@xpns.test", PASSWORD)).res.status).toBe(401);
    });

    it("does not touch people who already chose their own", async () => {
        const asha = await agentFor("asha@xpns.test");
        expect((await asha.get("/api/expenses")).status).toBe(200);
    });
});
