/**
 * Cloud extraction with the Gemini API, free tier only.
 * Only the bill image and the instructions are sent: no employee name, trip or other bills.
 * GEMINI_DAILY_LIMIT keeps usage inside the free tier; the key must belong to a Google Cloud
 * project with billing disabled so it can never be charged.
 */
import { config } from "../config.js";
import { col } from "../db/database.js";
import { todayISO } from "../lib/dates.js";
import { CloudUnavailable, QuotaExceeded, requestExtraction } from "./gemini-request.js";
export { CloudUnavailable } from "./gemini-request.js";
export function cloudConfigured() {
    const { GEMINI_ENABLED, GEMINI_API_KEY } = config();
    return GEMINI_ENABLED && GEMINI_API_KEY.length > 0;
}
export async function remainingToday() {
    const row = await col("ai_usage").findOne({ _id: todayISO() });
    return Math.max(config().GEMINI_DAILY_LIMIT - (row?.calls ?? 0), 0);
}
/** Atomically takes one call from today's allowance. */
async function reserveCall() {
    const day = todayISO();
    const limit = config().GEMINI_DAILY_LIMIT;
    await col("ai_usage").updateOne({ _id: day }, { $setOnInsert: { calls: 0 } }, { upsert: true });
    const result = await col("ai_usage").updateOne({ _id: day, calls: { $lt: limit } }, { $inc: { calls: 1 } });
    if (result.modifiedCount === 0) {
        throw new CloudUnavailable("Today's cloud reading limit is used up. Please fill in the details by hand.");
    }
}
export async function extract(data, mime) {
    if (!cloudConfigured()) {
        throw new CloudUnavailable("Cloud reading is switched off. Please fill in the details by hand.");
    }
    await reserveCall();
    const { GEMINI_API_KEY, GEMINI_MODEL, GEMINI_THINKING } = config();
    // GEMINI_MODEL may list several models, best first. Each has its own free-tier quota and
    // its own servers, so when one is used up, times out or answers badly, the next one reads
    // the bill. Only the model and the kind of failure are logged: never the bill or the key.
    const models = GEMINI_MODEL.split(",").map((m) => m.trim()).filter(Boolean);
    let lastError = new CloudUnavailable("No AI reader model is configured.");
    for (const model of models) {
        try {
            return await requestExtraction(data, mime, GEMINI_API_KEY, model, GEMINI_THINKING);
        }
        catch (err) {
            const reason = err instanceof QuotaExceeded ? "free-tier limit reached" : failureKind(err);
            console.warn(`[gemini] ${model} failed: ${reason}`);
            lastError = err instanceof QuotaExceeded || err instanceof CloudUnavailable
                ? err
                : new CloudUnavailable("The cloud reader could not read this bill. Please fill in the details by hand.");
        }
    }
    throw lastError;
}
/** A short, safe label for a failed call: the error's kind and code, no message text. */
function failureKind(err) {
    const cause = err instanceof Error && err.cause instanceof Error ? err.cause : err;
    const code = cause?.cause?.code ?? cause?.code;
    return [cause?.name ?? "Error", typeof code === "string" ? code : null].filter(Boolean).join(" ");
}
