/** Finds bills that look like they were already claimed, by anyone in the company. */
import { db } from "../db/database.js";
import type { ExpenseRow } from "../db/schema.js";
import { normaliseVendor } from "./checks.js";

/** Exact same file already attached to a submitted (not draft, not rejected) claim. */
export async function receiptAlreadyUsed(sha256: string, excludeReceiptId: number | null): Promise<boolean> {
  let query = db()
    .selectFrom("expenses")
    .innerJoin("receipts", "receipts.id", "expenses.receipt_id")
    .select("expenses.id")
    .where("receipts.sha256", "=", sha256)
    .where("expenses.status", "not in", ["draft", "rejected"]);
  if (excludeReceiptId !== null) query = query.where("receipts.id", "!=", excludeReceiptId);
  return (await query.limit(1).executeTakeFirst()) !== undefined;
}

/** Same vendor, date, amount and currency, or the same GSTIN + invoice number. */
export async function findSimilar(expense: ExpenseRow, excludeIds: Set<number>): Promise<number | null> {
  const candidates = await db()
    .selectFrom("expenses")
    .selectAll()
    .where("bill_date", "=", expense.bill_date)
    .where("status", "!=", "rejected")
    .execute();
  const vendor = normaliseVendor(expense.paid_to);
  for (const other of candidates) {
    if (other.id === expense.id || excludeIds.has(other.id)) continue;
    if (expense.receipt_id !== null && other.receipt_id === expense.receipt_id) continue;
    const sameInvoice =
      Boolean(expense.invoice_number && expense.gstin) &&
      other.invoice_number.trim().toLowerCase() === expense.invoice_number.trim().toLowerCase() &&
      other.gstin === expense.gstin;
    const sameBill =
      normaliseVendor(other.paid_to) === vendor &&
      other.amount_original_minor === expense.amount_original_minor &&
      other.currency === expense.currency;
    if (sameInvoice || sameBill) return other.id;
  }
  return null;
}
