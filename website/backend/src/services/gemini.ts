/**
 * Cloud extraction with the Gemini API, free tier only.
 * Only the bill image and the instructions are sent: no employee name, trip or other bills.
 * GEMINI_DAILY_LIMIT keeps usage inside the free tier; the key must belong to a Google Cloud
 * project with billing disabled so it can never be charged.
 */
import { sql } from "kysely";
import { z } from "zod";

import { CATEGORIES } from "../categories.js";
import { config } from "../config.js";
import { db } from "../db/database.js";
import { todayISO } from "../lib/dates.js";

export class CloudUnavailable extends Error {}

const num = z
  .union([z.number(), z.string()])
  .nullable()
  .optional()
  .transform((v) => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(String(v).replace(/,/g, ""));
    return Number.isFinite(n) && n >= 0 ? n.toFixed(2) : null;
  });
const str = z
  .string()
  .nullable()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : null));

export const extractionSchema = z.object({
  vendor: str,
  bill_date: z
    .string()
    .nullable()
    .optional()
    .transform((v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)),
  invoice_number: str,
  currency: z
    .string()
    .nullable()
    .optional()
    .transform((v) => (v && /^[A-Za-z]{3}$/.test(v) ? v.toUpperCase() : null)),
  total: num,
  subtotal: num,
  gstin: str.transform((v) => (v ? v.toUpperCase().replace(/\s/g, "") : null)),
  cgst: num,
  sgst: num,
  igst: num,
  payment_mode: str,
  line_items: z
    .array(z.object({ description: z.string().catch(""), amount: num }))
    .catch([])
    .default([]),
  language: str,
  suggested_category: z.enum(CATEGORIES).nullable().catch(null).default(null),
  is_handwritten: z.boolean().nullable().catch(null).default(null),
});

export type Extraction = z.infer<typeof extractionSchema> & { raw_text?: string | null };

const PROMPT = `You read Indian business expense bills: printed, thermal, handwritten (kaccha),
UPI payment screenshots, in any language (English, Hindi, Gujarati, Marathi and others).
Return ONLY a JSON object with these keys; use null for anything you cannot read clearly:
vendor (string, the business paid), bill_date (YYYY-MM-DD), invoice_number (string),
currency (ISO 4217 code; INR if a rupee symbol or no symbol on an Indian bill),
total (number, the final amount paid), subtotal (number, before tax),
gstin (15-character GSTIN of the vendor), cgst, sgst, igst (numbers, tax amounts not rates),
payment_mode (one of: cash, upi, card, bank_transfer, other),
line_items (array of {"description": string, "amount": number}),
language (main language of the bill), is_handwritten (boolean),
suggested_category (one of: ${CATEGORIES.join(", ")}).
Never guess digits you cannot see. Amounts are plain numbers without currency symbols or commas.`;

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

export function parseModelText(text: string): Extraction {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/, "")
    .trim();
  return extractionSchema.parse(JSON.parse(cleaned));
}

export async function extract(data: Buffer, mime: string): Promise<Extraction> {
  const { GEMINI_ENABLED, GEMINI_API_KEY, GEMINI_MODEL } = config();
  if (!GEMINI_ENABLED || !GEMINI_API_KEY) {
    throw new CloudUnavailable("Cloud reading is switched off. Please fill in the details by hand.");
  }
  await reserveCall();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ parts: [{ inline_data: { mime_type: mime, data: data.toString("base64") } }, { text: PROMPT }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0 },
      }),
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new CloudUnavailable("Could not reach the cloud reader. Please try again later.");
  }
  if (response.status === 429) {
    throw new CloudUnavailable("The cloud reader is busy (free-tier limit). Please try again in a minute.");
  }
  if (!response.ok) throw new CloudUnavailable("The cloud reader could not read this bill. Please fill in the details by hand.");
  try {
    const body = (await response.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = body.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    return parseModelText(text);
  } catch {
    throw new CloudUnavailable("The cloud reader returned something unreadable. Please fill in the details by hand.");
  }
}
