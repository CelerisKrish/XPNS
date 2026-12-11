/** Shapes database rows for the API (money as "450.00" strings) and for the Excel filler. */
import { db } from "../db/database.js";
import { MONTH_NAME, monthRange } from "../lib/dates.js";
import { microsToString, minorToString } from "../lib/money.js";
import { assessFile, riskScore } from "./authenticity.js";
import { checksForReceipts } from "./bill-check.js";
import * as storage from "./storage.js";
import { countRows } from "./excel/rows.js";
export const ROW_LIMIT = 16; // bill rows per month in the company's form
export const IN_EXCEL = ["approved", "paid"];
const optionalMoney = (v) => (v === null ? null : minorToString(v));
function parseExtraction(text) {
    try {
        const value = JSON.parse(text);
        return value && typeof value === "object" ? value : {};
    }
    catch {
        return {};
    }
}
/**
 * receipt id -> what its file says about where it came from. Bills uploaded before this check
 * existed are judged once, from the stored file, and the result kept.
 */
async function authenticityOf(receipts) {
    const out = new Map();
    for (const r of receipts) {
        let value;
        try {
            value = r.authenticity ? JSON.parse(r.authenticity) : null;
        }
        catch {
            value = null;
        }
        if (!value) {
            const data = await storage.read(r.storage_key).catch(() => null);
            value = data ? await assessFile(data, { data, mime: r.mime }).catch(() => null) : null;
            // Keeping the result only saves work next time; a failure here never breaks the answer.
            if (value)
                await db().updateTable("receipts").set({ authenticity: JSON.stringify(value) }).where("id", "=", r.id).execute().catch(() => undefined);
        }
        out.set(r.id, value);
    }
    return out;
}
export async function toOut(rows) {
    if (rows.length === 0)
        return [];
    const userIds = [...new Set(rows.map((r) => r.user_id))];
    const tripIds = [...new Set(rows.map((r) => r.trip_id).filter((v) => v !== null))];
    const receiptIds = [...new Set(rows.map((r) => r.receipt_id).filter((v) => v !== null))];
    const [users, trips, receipts] = await Promise.all([
        db().selectFrom("users").select(["id", "full_name"]).where("id", "in", userIds).execute(),
        tripIds.length ? db().selectFrom("trips").select(["id", "name"]).where("id", "in", tripIds).execute() : [],
        receiptIds.length ? db().selectFrom("receipts").select(["id", "mime", "sha256", "storage_key", "authenticity"]).where("id", "in", receiptIds).execute() : [],
    ]);
    const userName = new Map(users.map((u) => [u.id, u.full_name]));
    const tripName = new Map(trips.map((t) => [t.id, t.name]));
    const receiptMime = new Map(receipts.map((r) => [r.id, r.mime]));
    // The first 12 characters of the file's SHA-256: the same code printed on its proof card.
    const checks = await checksForReceipts(receiptIds);
    const assessed = await authenticityOf(receipts);
    const receiptCode = new Map(receipts.map((r) => [r.id, r.sha256.slice(0, 12).toUpperCase().replace(/(.{4})(?=.)/g, "$1 ")]));
    return rows.map((e) => ({
        id: e.id,
        user_id: e.user_id,
        owner_name: userName.get(e.user_id) ?? "",
        trip_id: e.trip_id,
        trip_name: e.trip_name || (e.trip_id === null ? null : (tripName.get(e.trip_id) ?? null)),
        status: e.status,
        bill_date: e.bill_date,
        paid_to: e.paid_to,
        project_client: e.project_client,
        description: e.description,
        category: e.category,
        bill_available: Boolean(e.bill_available),
        currency: e.currency,
        amount_original: minorToString(e.amount_original_minor),
        fx_rate: microsToString(e.fx_rate_micros),
        amount_inr: minorToString(e.amount_inr_paise),
        payment_mode: e.payment_mode,
        invoice_number: e.invoice_number,
        gstin: e.gstin,
        cgst: optionalMoney(e.cgst_paise),
        sgst: optionalMoney(e.sgst_paise),
        igst: optionalMoney(e.igst_paise),
        extraction: parseExtraction(e.extraction),
        extraction_source: e.extraction_source,
        receipt_id: e.receipt_id,
        receipt_mime: e.receipt_id === null ? null : (receiptMime.get(e.receipt_id) ?? null),
        receipt_fingerprint: e.receipt_id === null ? null : (receiptCode.get(e.receipt_id) ?? null),
        // Does the claim match its own bill? { state: match | mismatch | unchecked, text }
        bill_check: e.receipt_id === null ? null : (checks.get(e.receipt_id) ?? null),
        // Fake-bill risk, founder only (removed from employees' answers in app.js).
        bill_authenticity: e.receipt_id === null ? null : riskScore(assessed.get(e.receipt_id) ?? null, { gstin: e.gstin, billDate: e.bill_date }),
        split_group: e.split_group,
        possible_duplicate_of: e.possible_duplicate_of,
        review_note: e.review_note,
        payment_reference: e.payment_reference,
        submitted_at: e.submitted_at,
        reviewed_at: e.reviewed_at,
        paid_at: e.paid_at,
        created_at: e.created_at,
        updated_at: e.updated_at,
    }));
}
export async function toBillLines(rows) {
    const tripIds = [...new Set(rows.map((r) => r.trip_id).filter((v) => v !== null))];
    const trips = tripIds.length
        ? await db().selectFrom("trips").select(["id", "project_client"]).where("id", "in", tripIds).execute()
        : [];
    const project = new Map(trips.map((t) => [t.id, t.project_client]));
    return rows.map((e) => ({
        id: e.id,
        receiptId: e.receipt_id,
        billDate: e.bill_date,
        paidTo: e.paid_to,
        projectClient: e.project_client || (e.trip_id === null ? "" : (project.get(e.trip_id) ?? "")),
        description: e.description,
        category: e.category,
        amountPaise: e.amount_inr_paise,
        billAvailable: Boolean(e.bill_available),
        submittedAt: e.submitted_at,
    }));
}
/** Warn when a month needs more rows than the form has (counting everything not draft or rejected). */
export async function monthRowWarning(userId, billDate) {
    const year = Number(billDate.slice(0, 4));
    const month = Number(billDate.slice(5, 7));
    const { from, to } = monthRange(year, month);
    const rows = await db()
        .selectFrom("expenses")
        .selectAll()
        .where("user_id", "=", userId)
        .where("bill_date", ">=", from)
        .where("bill_date", "<=", to)
        .where("status", "not in", ["draft", "rejected"])
        .execute();
    const needed = countRows(await toBillLines(rows));
    if (needed <= ROW_LIMIT)
        return null;
    return (`${MONTH_NAME[month - 1] ?? ""} now needs ${needed} rows but the form has ${ROW_LIMIT}. ` +
        "XPNS will combine bills further when the Excel is made; every bill stays in the JSON.");
}
