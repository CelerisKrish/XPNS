import request from "supertest";
import { createApp } from "../src/app.js";
import { db, migrate } from "../src/db/database.js";
import * as lockApproved from "../src/db/migrations/004-lock-approved.js";
import * as reopenApproved from "../src/db/migrations/005-reopen-approved.js";
import * as narrowReceiptLock from "../src/db/migrations/007-narrow-receipt-lock.js";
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
    // Approved bills are locked by the database; only a test reset may lift that, briefly.
    await lockApproved.down(db());
    for (const table of ["notifications", "push_subscriptions", "status_events", "cash_advances", "expenses", "receipts", "trips", "ai_usage", "users"]) {
        await db().deleteFrom(table).execute();
    }
    await lockApproved.up(db());
    await reopenApproved.up(db());
    await narrowReceiptLock.up(db());
    resetLoginThrottle();
    hash ??= await hashPassword(PASSWORD);
    const base = { password_hash: hash, is_active: 1, token_version: 0, created_at: nowISO(), designation: "", reporting_manager: "" };
    await db()
        .insertInto("users")
        .values([
        { ...base, email: "founder@xpns.test", full_name: "Founder", role: "admin" },
        { ...base, email: "asha@xpns.test", full_name: "Asha Verma", designation: "Engineer", reporting_manager: "Founder", role: "employee" },
        { ...base, email: "rohan@xpns.test", full_name: "Rohan Mehta", role: "employee" },
    ])
        .execute();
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
