/**
 * Checks a claim against its own bill: does the amount claimed, and the date, match what the
 * bill says? Used on every bill card in the Excel and the PDF.
 *
 * What the bill says comes from the reading made when it was uploaded (stored with the expense),
 * or, for a PDF, Word, Excel or email bill never read, from its text now. A photo that was never
 * read is not guessed at: its card says it was not checked.
 */
import { db } from "../db/database.js";
import { MONTH_ABBR } from "../lib/dates.js";
import * as storage from "./storage.js";
import { TEXT_DOCUMENTS, documentText } from "./documents.js";
import { parseBillText } from "./ocr/parse.js";
import { pdfText } from "./pdf.js";

const toMinor = (value) => {
    if (value === null || value === undefined || value === "")
        return null;
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(n * 100) : null;
};
function money(minor, currency) {
    try {
        return new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(minor / 100);
    }
    catch {
        return `${currency} ${(minor / 100).toFixed(2)}`;
    }
}
function longDate(iso) {
    const [y, m, d] = iso.split("-");
    return `${String(Number(d))} ${MONTH_ABBR[Number(m) - 1] ?? ""} ${y ?? ""}`;
}

/** The stored reading of a bill, if it has a total or a date. */
export function storedReading(extractionJson) {
    try {
        const e = typeof extractionJson === "string" ? JSON.parse(extractionJson) : extractionJson;
        if (e && (e.total || e.bill_date))
            return { total: e.total ?? null, bill_date: e.bill_date ?? null, currency: e.currency ?? null };
    }
    catch {
        // not a reading
    }
    return null;
}

/** Reads the total and date from a bill's own text, or null when it has no text (a photo). */
export async function readBillText(data, mime) {
    let text = null;
    if (mime === "application/pdf")
        text = await pdfText(data).catch(() => null);
    else if (TEXT_DOCUMENTS.includes(mime))
        text = await documentText(data, mime).catch(() => null);
    if (!text)
        return null;
    const e = parseBillText(text);
    return e.total || e.bill_date ? { total: e.total, bill_date: e.bill_date, currency: e.currency } : null;
}

/**
 * claim: { amountMinor, currency, billDate, lines } summed over every claimed line of this bill.
 * Returns { state: "match" | "mismatch" | "unchecked", text }.
 */
export function compareWithBill(reading, claim) {
    if (!reading)
        return { state: "unchecked", text: "Not checked automatically: compare the bill with the row." };
    const problems = [];
    const across = claim.lines > 1 ? ` across ${String(claim.lines)} rows` : "";
    const billTotal = toMinor(reading.total);
    const billCurrency = (reading.currency || claim.currency).toUpperCase();
    if (billTotal === null)
        problems.push("the total could not be read on the bill");
    else if (billCurrency !== claim.currency || Math.abs(billTotal - claim.amountMinor) > 1)
        problems.push(`bill says ${money(billTotal, billCurrency)}, claimed ${money(claim.amountMinor, claim.currency)}${across}`);
    if (reading.bill_date && reading.bill_date !== claim.billDate)
        problems.push(`bill dated ${longDate(reading.bill_date)}, claimed ${longDate(claim.billDate)}`);
    if (problems.length === 1 && billTotal === null)
        return { state: "unchecked", text: `Not checked: ${problems[0] ?? ""}.` };
    if (problems.length) {
        const text = problems.filter((p) => !p.startsWith("the total could not")).join("; ");
        return { state: "mismatch", text: `Check this: ${text}.` };
    }
    const date = reading.bill_date ? ` on ${longDate(reading.bill_date)}` : "";
    return { state: "match", text: `Matches the bill: ${money(billTotal ?? 0, billCurrency)}${date}${across}.` };
}

// A stored bill file never changes (approved ones are locked), so its text reading is kept by hash.
const textReadings = new Map();
const TEXT_BILL = ["application/pdf", ...TEXT_DOCUMENTS];

/**
 * receipt id -> { state, text } for the app's lists and bill pages: every live line claimed on a
 * bill is checked against it as a whole.
 */
export async function checksForReceipts(receiptIds) {
    const checks = new Map();
    if (!receiptIds.length)
        return checks;
    const lines = await db()
        .selectFrom("expenses")
        .select(["receipt_id", "bill_date", "currency", "amount_original_minor", "extraction"])
        .where("receipt_id", "in", receiptIds)
        .where("status", "!=", "rejected")
        .execute();
    const receipts = await db().selectFrom("receipts").select(["id", "storage_key", "mime", "sha256"]).where("id", "in", receiptIds).execute();
    for (const receipt of receipts) {
        const own = lines.filter((l) => l.receipt_id === receipt.id);
        if (!own.length)
            continue;
        let reading = own.map((l) => storedReading(l.extraction)).find(Boolean) ?? null;
        if (!reading && TEXT_BILL.includes(receipt.mime)) {
            if (!textReadings.has(receipt.sha256)) {
                const data = await storage.read(receipt.storage_key).catch(() => null);
                textReadings.set(receipt.sha256, data ? await readBillText(data, receipt.mime) : null);
            }
            reading = textReadings.get(receipt.sha256) ?? null;
        }
        checks.set(receipt.id, compareWithBill(reading, {
            amountMinor: own.reduce((s, l) => s + l.amount_original_minor, 0),
            currency: own[0]?.currency ?? "INR",
            billDate: own[0]?.bill_date ?? "",
            lines: own.length,
        }));
    }
    return checks;
}
