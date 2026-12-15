/**
 * Everything the downloads show as proof of a claim, gathered once so the Excel and the PDF
 * always agree: each bill exactly as uploaded, its fingerprint (and whether the stored file still
 * matches it), whether the claim matches the bill, and who submitted and approved what, when.
 */
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { findAll, namesOf } from "../db/database.js";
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
    const found = await findAll("receipts", { id: { $in: receiptIds } }, { fields: ["id", "user_id", "storage_key", "mime", "sha256", "created_at", "authenticity"] });
    const uploader = await namesOf(found.map((r) => r.user_id));
    const receipts = found.map((r) => ({ ...r, full_name: uploader.get(r.user_id) ?? "" }));
    // Every live line claimed on each bill (a bill split into rows is checked as a whole).
    const claimed = await findAll("expenses", { receipt_id: { $in: receiptIds }, status: { $nin: ["rejected"] } }, {
        fields: ["id", "receipt_id", "bill_date", "currency", "amount_original_minor", "extraction", "status", "gstin"],
        sort: { id: 1 },
    });
    // Time spent fetching bill files and preparing their pictures, for the Server-Timing header.
    const timing = { fetchMs: 0, picturesMs: 0 };
    proofs.timing = timing;
    // Several bills at once: each waits mostly on the database, so one after another was slow.
    await eachLimited(receipts, 4, async (receipt) => {
        const lines = claimed.filter((c) => c.receipt_id === receipt.id);
        let data;
        const fetchStart = performance.now();
        try {
            data = await storage.read(receipt.storage_key);
        }
        catch {
            proofs.set(receipt.id, { pages: [], more: 0, note: "The bill file is missing on the server.", checks: new Map(), fingerprint: null });
            return;
        }
        timing.fetchMs += performance.now() - fetchStart;
        const sha = createHash("sha256").update(data).digest("hex");
        const picturesStart = performance.now();
        const pictures = await billPictures(data, receipt.mime);
        timing.picturesMs += performance.now() - picturesStart;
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
    });
    return proofs;
}

/** Runs fn on every item, at most `limit` at a time. */
async function eachLimited(items, limit, fn) {
    let next = 0;
    const worker = async () => {
        while (next < items.length)
            await fn(items[next++]);
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

/** expense id -> [{ to, by, at, note }] in order: submitted, approved, paid... */
export async function loadHistory(expenseIds) {
    const history = new Map();
    if (!expenseIds.length)
        return history;
    const events = await findAll("status_events", { expense_id: { $in: expenseIds } }, { sort: { id: 1 } });
    const names = await namesOf(events.map((e) => e.actor_id));
    for (const e of events)
        history.set(e.expense_id, [...(history.get(e.expense_id) ?? []), { to: e.to_status, by: names.get(e.actor_id) ?? "", at: e.created_at, note: e.note }]);
    return history;
}
