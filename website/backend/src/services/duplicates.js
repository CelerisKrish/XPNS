/** Finds bills that look like they were already claimed, by anyone in the company. */
import { findAll, findOne } from "../db/database.js";
import { normaliseVendor } from "./checks.js";
/**
 * Exact same file already attached to a submitted (not draft, not rejected) claim. A receipt is
 * known by the SHA-256 of the file kept and, for a photo stored smaller, of the file as uploaded:
 * pass both, so a photo uploaded again is caught whichever way either copy was kept.
 */
export async function receiptAlreadyUsed(receipt, excludeReceiptId) {
    const hashes = [receipt.sha256, receipt.upload_sha256].filter(Boolean);
    const same = await findAll("receipts", { $or: [{ sha256: { $in: hashes } }, { upload_sha256: { $in: hashes } }], ...(excludeReceiptId !== null ? { id: { $ne: excludeReceiptId } } : {}) }, { fields: ["id"] });
    if (!same.length)
        return false;
    return (await findOne("expenses", { receipt_id: { $in: same.map((r) => r.id) }, status: { $nin: ["draft", "rejected"] } }, { fields: ["id"] })) !== undefined;
}
/** Same vendor, date, amount and currency, or the same GSTIN + invoice number. */
export async function findSimilar(expense, excludeIds) {
    const candidates = await findAll("expenses", { bill_date: expense.bill_date, status: { $ne: "rejected" } }, { sort: { id: 1 } });
    const vendor = normaliseVendor(expense.paid_to);
    for (const other of candidates) {
        if (other.id === expense.id || excludeIds.has(other.id))
            continue;
        if (expense.receipt_id !== null && other.receipt_id === expense.receipt_id)
            continue;
        const sameInvoice = Boolean(expense.invoice_number && expense.gstin) &&
            other.invoice_number.trim().toLowerCase() === expense.invoice_number.trim().toLowerCase() &&
            other.gstin === expense.gstin;
        const sameBill = normaliseVendor(other.paid_to) === vendor &&
            other.amount_original_minor === expense.amount_original_minor &&
            other.currency === expense.currency;
        if (sameInvoice || sameBill)
            return other.id;
    }
    return null;
}
