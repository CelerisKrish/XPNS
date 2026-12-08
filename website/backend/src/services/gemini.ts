/**
 * Cloud extraction with the Gemini API, free tier only.
 * Only the bill image and the instructions are sent: no employee name, trip or other bills.
 * GEMINI_DAILY_LIMIT keeps usage inside the free tier; the key must belong to a Google Cloud
 * project with billing disabled so it can never be charged.
 */
import { sql } from "kysely";

import { config } from "../config.js";
import { db } from "../db/database.js";
import { todayISO } from "../lib/dates.js";
import { CloudUnavailable, QuotaExceeded, requestExtraction, type Extraction } from "./gemini-request.js";

export { CloudUnavailable, type Extraction } from "./gemini-request.js";

export function cloudConfigured(): boolean {
  const { GEMINI_ENABLED, GEMINI_API_KEY } = config();
  return GEMINI_ENABLED && GEMINI_API_KEY.length > 0;
}

export async function remainingToday(): Promise<number> {
  const row = await db().selectFrom("ai_usage").select("calls").where("day", "=", todayISO()).executeTakeFirst();
  return Math.max(config().GEMINI_DAILY_LIMIT - (row?.calls ?? 0), 0);
}

/** Atomically takes one call from today's allowance. */
async function reserveCall(): Promise<void> {
  const day = todayISO();
  const limit = config().GEMINI_DAILY_LIMIT;
  await db().insertInto("ai_usage").values({ day, calls: 0 }).onConflict((oc) => oc.column("day").doNothing()).execute();
  const result = await db()
    .updateTable("ai_usage")
    .set({ calls: sql`calls + 1` })
    .where("day", "=", day)
    .where("calls", "<", limit)
    .executeTakeFirst();
  if (Number(result.numUpdatedRows) === 0) {
    throw new CloudUnavailable("Today's cloud reading limit is used up. Please fill in the details by hand.");
  }
}

export async function extract(data: Buffer, mime: string): Promise<Extraction> {
  if (!cloudConfigured()) {
    throw new CloudUnavailable("Cloud reading is switched off. Please fill in the details by hand.");
  }
  await reserveCall();
  const { GEMINI_API_KEY, GEMINI_MODEL } = config();
  // GEMINI_MODEL may list several models, best first. Each has its own free-tier quota,
  // so when one is used up for the day the next one reads the bill.
  const models = GEMINI_MODEL.split(",").map((m) => m.trim()).filter(Boolean);
  let lastError: CloudUnavailable = new CloudUnavailable("No AI reader model is configured.");
  for (const model of models) {
    try {
      return await requestExtraction(data, mime, GEMINI_API_KEY, model);
    } catch (err) {
      if (!(err instanceof QuotaExceeded)) throw err;
      lastError = err;
    }
  }
  throw lastError;
}
