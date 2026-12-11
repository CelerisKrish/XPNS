/**
 * Everything the downloads show as proof of a claim, gathered once so the Excel and the PDF
 * always agree: each bill exactly as uploaded, its fingerprint (and whether the stored file still
 * matches it), whether the claim matches the bill, and who submitted and approved what, when.
 */
import { createHash } from "node:crypto";
import { db } from "../db/database.js";
import { billPictures } from "./bill-proof.js";
import { riskScore } from "./authenticity.js";
import { compareWithBill, readBillText, storedReading } from "./bill-check.js";
import * as storage from "./storage.js";

const IST = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
export const istTime = (iso) => IST.format(new Date(iso)).replace(",", "");
/** The first 12 characters of the SHA-256, in groups of four: easy to read out and compare. */
export const fingerprintCode = (sha256) => sha256.slice(0, 12).toUpperCase().replace(/(.{4})(?=.)/g, "$1 ");

/**
 * receipt id -> { data, mime, pages, more, note, original, fingerprint, checks }
 * where `checks` maps each expense id on that bill to { state, text }.
 */
/**
 * withRisk: the founder's downloads also carry each bill's fake-bill risk; an employee's never do.
 */
export async function loadProofs(rows, { withRisk = false } = {}) {
    const proofs = new Map();
    const receiptIds = [...new Set(rows.map((r) => r.receipt_id).filter((id) => id !== null))];
    if (!receiptIds.length)
        return proofs;
    const receipts = await db()
        .selectFrom("receipts")
        .innerJoin("users", "users.id", "receipts.user_id")
        .select(["receipts.id", "receipts.storage_key", "receipts.mime", "receipts.sha256", "receipts.created_at", "receipts.authenticity", "users.full_name"])
        .where("receipts.id", "in", receiptIds)
        .execute();
    // Every live line claimed on each bill (a bill split into rows is checked as a whole).
    const claimed = await db()
        .selectFrom("expenses")
        .select(["id", "receipt_id", "bill_date", "currency", "amount_original_minor", "extraction", "status", "gstin"])
        .where("receipt_id", "in", receiptIds)
        .where("status", "not in", ["rejected"])
        .execute();
    for (const receipt of receipts) {
        const lines = claimed.filter((c) => c.receipt_id === receipt.id);
        let data;
        try {
            data = await storage.read(receipt.storage_key);
        }
        catch {
            proofs.set(receipt.id, { pages: [], more: 0, note: "The bill file is missing on the server.", checks: new Map(), fingerprint: null });
            continue;
        }
        const sha = createHash("sha256").update(data).digest("hex");
        const pictures = await billPictures(data, receipt.mime);
        const reading = lines.map((l) => storedReading(l.extraction)).find(Boolean) ?? (await readBillText(data, receipt.mime));
        const claim = {
            amountMinor: lines.reduce((s, l) => s + l.amount_original_minor, 0),
            currency: lines[0]?.currency ?? "INR",
            billDate: lines[0]?.bill_date ?? "",
            lines: lines.length,
        };
        const check = compareWithBill(reading, claim);
        let risk = null;
        if (withRisk && receipt.authenticity) {
            try {
                risk = riskScore(JSON.parse(receipt.authenticity), { gstin: lines[0]?.gstin ?? "", billDate: claim.billDate });
            }
            catch {
                risk = null;
            }
        }
        proofs.set(receipt.id, {
            ...pictures,
            data,
            mime: receipt.mime,
            fingerprint: {
                code: fingerprintCode(receipt.sha256),
                verified: sha === receipt.sha256,
                uploadedBy: receipt.full_name,
                uploadedAt: istTime(receipt.created_at),
            },
            checks: new Map(lines.map((l) => [l.id, check])),
            risk,
        });
    }
    return proofs;
}

/** expense id -> [{ to, by, at, note }] in order: submitted, approved, paid... */
export async function loadHistory(expenseIds) {
    const history = new Map();
    if (!expenseIds.length)
        return history;
    const events = await db()
        .selectFrom("status_events")
        .innerJoin("users", "users.id", "status_events.actor_id")
        .select(["status_events.expense_id", "status_events.to_status", "status_events.note", "status_events.created_at", "users.full_name"])
        .where("status_events.expense_id", "in", expenseIds)
        .orderBy("status_events.id")
        .execute();
    for (const e of events)
        history.set(e.expense_id, [...(history.get(e.expense_id) ?? []), { to: e.to_status, by: e.full_name, at: e.created_at, note: e.note }]);
    return history;
}
