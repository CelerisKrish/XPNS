import request from "supertest";
import { createApp } from "../src/app.js";
import { COLLECTIONS, col, insertMany, migrate } from "../src/db/database.js";
import { hashPassword } from "../src/lib/security.js";
import { nowISO, todayISO } from "../src/lib/dates.js";
import { resetLoginThrottle } from "../src/routes/auth.js";
export const PASSWORD = "test-password-123";
export const TODAY = todayISO();
/** A real 1x1 PNG: uploads are decoded, so a fake one is refused as damaged. */
export const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64");
let app = null;
let hash = null;
export function getApp() {
    app ??= createApp();
    return app;
}
/** Empty every table and add the founder, Asha and Rohan. */
export async function resetDb() {
    await migrate();
    // Everything goes, bill files and id counters included, so each test starts at id 1.
    for (const name of [...COLLECTIONS, "receipts.files", "receipts.chunks"])
        await col(name).deleteMany({});
    resetLoginThrottle();
    hash ??= await hashPassword(PASSWORD);
    const base = { password_hash: hash, is_active: 1, token_version: 0, created_at: nowISO(), designation: "", reporting_manager: "", onboarded_at: null, monthly_budget_paise: 400_000 };
    await insertMany("users", [
        { ...base, email: "founder@xpns.test", full_name: "Founder", role: "admin" },
        { ...base, email: "asha@xpns.test", full_name: "Asha Verma", designation: "Engineer", reporting_manager: "Founder", role: "employee" },
        { ...base, email: "rohan@xpns.test", full_name: "Rohan Mehta", role: "employee" },
    ]);
}
export async function agentFor(email) {
    const agent = request.agent(getApp());
    const res = await agent.post("/api/auth/login").send({ email, password: PASSWORD });
    if (res.status !== 200)
        throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
    return agent;
}
export function expenseBody(overrides = {}) {
    return {
        trip_name: "Pune Site Visit",
        bill_date: TODAY,
        paid_to: "Vaishali Restaurant",
        project_client: "Celeris",
        lines: [{ category: "travel_meals", amount_original: "450.00", description: "Lunch" }],
        ...overrides,
    };
}
export async function upload(agent, data = PNG) {
    const res = await agent.post("/api/receipts").attach("file", data, { filename: "bill.png", contentType: "image/png" });
    if (res.status !== 201)
        throw new Error(`upload failed: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body.id;
}
