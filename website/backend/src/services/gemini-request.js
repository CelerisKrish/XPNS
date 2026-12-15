/**
 * One Gemini request that reads a bill image or PDF into an Extraction.
 * No database or config imports, so the accuracy benchmark can call it directly.
 */
import { z } from "zod";
import { CATEGORIES } from "../categories.js";
export class CloudUnavailable extends Error {
}
/** This model's free-tier allowance is used up; another model may still have some. */
export class QuotaExceeded extends CloudUnavailable {
}
const num = z
    .union([z.number(), z.string()])
    .nullable()
    .optional()
    .transform((v) => {
    if (v === null || v === undefined || v === "")
        return null;
    const n = Number(String(v).replace(/,/g, ""));
    return Number.isFinite(n) ? n.toFixed(2) : null;
});
const positive = num.transform((v) => (v !== null && Number(v) >= 0 ? v : null));
const str = z
    .string()
    .nullable()
    .optional()
    .transform((v) => (v?.trim() ? v.trim() : null));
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
    total: positive,
    subtotal: positive,
    gstin: str.transform((v) => (v ? v.toUpperCase().replace(/\s/g, "") : null)),
    cgst: positive,
    sgst: positive,
    igst: positive,
    // Service charge, VAT, cess, round-off: may be negative when discounts outweigh them.
    other_charges: num,
    payment_mode: str,
    line_items: z
        .array(z.object({ description: z.string().catch(""), amount: positive }))
        .catch([])
        .default([]),
    language: str,
    suggested_category: z.enum(CATEGORIES).nullable().catch(null).default(null),
    is_handwritten: z.boolean().nullable().catch(null).default(null),
});
export const PROMPT = `You read business expense bills from phone photos, scans and PDFs: printed, thermal,
handwritten (kaccha), UPI payment screenshots, in any language (English, Hindi, Gujarati, Marathi and others).
Photos may be creased, tilted, shadowed or blurred: read carefully, character by character.
Return ONLY a JSON object with these keys; use null for anything you cannot read clearly:
vendor (string, the business that issued the bill, e.g. the restaurant or company name; not a payment gateway,
  social media handle or slogan),
bill_date (YYYY-MM-DD; Indian bills write dates day first, so 05/12/2026 is 2026-12-05),
invoice_number (string: bill no, invoice no, receipt no or transaction reference, exactly as printed),
currency (ISO 4217 code; INR if a rupee symbol or no symbol on an Indian bill),
total (number: the final amount paid, e.g. Grand Total, Gross Amount, Net Payable, Amount Paid),
subtotal (number: the amount before taxes and charges, if printed),
gstin (15-character GSTIN of the vendor, only if printed),
cgst, sgst, igst (numbers: GST tax amounts, not rates),
other_charges (number: the sum of every other line between the subtotal and the total, such as service charge,
  service tax, VAT, cess, delivery, packing, round off and adjustments; discounts count as negative),
payment_mode (one of: cash, upi, card, bank_transfer, other),
line_items (array of {"description": string, "amount": number}: every purchased item in order, with the line
  amount as printed; never include subtotal, taxes, charges or totals as items),
language (main language of the bill), is_handwritten (boolean),
suggested_category (one of: ${CATEGORIES.join(", ")}).
Before answering, check that subtotal + cgst + sgst + igst + other_charges equals total, and that the item
amounts add up to the subtotal; if they do not, re-read the digits. Never guess digits you cannot see.
Amounts are plain numbers without currency symbols or thousands separators.`;
export function parseModelText(text) {
    const cleaned = text
        .trim()
        .replace(/^```(?:json)?/i, "")
        .replace(/```$/, "")
        .trim();
    return extractionSchema.parse(JSON.parse(cleaned));
}
/**
 * thinking: how long a Gemini 3 model reasons before answering ("low", "minimal", "high"), or ""
 * for the model's default. Reading a bill needs little: "low" answers about three times sooner.
 */
export async function requestExtraction(data, mime, apiKey, model, thinking = "") {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    let response;
    try {
        response = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify({
                contents: [{ parts: [{ inline_data: { mime_type: mime, data: data.toString("base64") } }, { text: PROMPT }] }],
                generationConfig: {
                    responseMimeType: "application/json",
                    temperature: 0,
                    // Only Gemini 3 models take a thinking level; older ones refuse the field.
                    ...(thinking && /^gemini-3/.test(model) ? { thinkingConfig: { thinkingLevel: thinking } } : {}),
                },
            }),
            signal: AbortSignal.timeout(90_000),
        });
    }
    catch (err) {
        // Kept as the cause so the server log can say why (timeout, DNS, reset), never shown to users.
        throw new CloudUnavailable("Could not reach the cloud reader. Please try again later.", { cause: err });
    }
    if (response.status === 429) {
        throw new QuotaExceeded("The AI reader has reached its free-tier limit. Please try again later or fill in the details by hand.");
    }
    if (!response.ok)
        throw new CloudUnavailable("The cloud reader could not read this bill. Please fill in the details by hand.");
    try {
        const body = (await response.json());
        const text = body.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text ?? "";
        return parseModelText(text);
    }
    catch {
        throw new CloudUnavailable("The cloud reader returned something unreadable. Please fill in the details by hand.");
    }
}
