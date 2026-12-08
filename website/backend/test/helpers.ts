import request from "supertest";
import type { Express } from "express";

import { createApp } from "../src/app.js";
import { db, migrate } from "../src/db/database.js";
import { hashPassword } from "../src/lib/security.js";
import { nowISO, todayISO } from "../src/lib/dates.js";
import { resetLoginThrottle } from "../src/routes/auth.js";

export const PASSWORD = "test-password-123";
export const TODAY = todayISO();
export const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);

let app: Express | null = null;
let hash: string | null = null;

export function getApp(): Express {
  app ??= createApp();
  return app;
}

/** Empty every table and add the founder, Asha and Rohan. */
export async function resetDb(): Promise<void> {
  await migrate();
  for (const table of ["status_events", "cash_advances", "expenses", "receipts", "trips", "ai_usage", "users"] as const) {
    await db().deleteFrom(table).execute();
  }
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

export async function agentFor(email: string) {
  const agent = request.agent(getApp());
  const res = await agent.post("/api/auth/login").send({ email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return agent;
}

export type Agent = Awaited<ReturnType<typeof agentFor>>;

export function expenseBody(overrides: Record<string, unknown> = {}) {
  return {
    bill_date: TODAY,
    paid_to: "Vaishali Restaurant",
    lines: [{ category: "travel_meals", amount_original: "450.00", description: "Lunch" }],
    ...overrides,
  };
}

export async function upload(agent: Agent, data: Buffer = PNG): Promise<number> {
  const res = await agent.post("/api/receipts").attach("file", data, { filename: "bill.png", contentType: "image/png" });
  if (res.status !== 201) throw new Error(`upload failed: ${res.status} ${JSON.stringify(res.body)}`);
  return (res.body as { id: number }).id;
}
