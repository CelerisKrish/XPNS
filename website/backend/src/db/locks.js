/**
 * Approved and paid bills are locked. With SQLite this was enforced by database triggers; MongoDB
 * has none, so every change to a bill or a bill file goes through these functions instead, and
 * they refuse the same things the triggers did:
 *
 * - an approved or paid bill's money, date, vendor, category, file or owner cannot change;
 * - an approved bill can only become paid, or go back to "submitted" when its latest history
 *   entry is a recorded reopen; a paid bill never changes status;
 * - neither can be deleted;
 * - a bill file used by an approved or paid bill cannot be changed or deleted.
 */
import { HttpError } from "../lib/errors.js";
import { deleteMany, findAll, findOne, updateMany } from "./database.js";

export class Locked extends HttpError {
    constructor(message = "This bill is approved and locked.") {
        super(409, message);
    }
}
const LOCKED = ["approved", "paid"];
const LOCKED_FIELDS = ["receipt_id", "bill_date", "paid_to", "category", "description", "currency", "amount_original_minor", "fx_rate_micros", "amount_inr_paise", "bill_available", "user_id"];
const LOCKED_RECEIPT_FIELDS = ["user_id", "storage_key", "mime", "size_bytes", "sha256", "created_at"];
const FILE_LOCKED = "This bill file belongs to an approved claim and is locked.";

async function statusAllowed(bill, to, session) {
    if (bill.status === "paid")
        return to === "paid";
    if (bill.status !== "approved")
        return true;
    if (to === "approved" || to === "paid")
        return true;
    if (to !== "submitted")
        return false;
    const last = await findOne("status_events", { expense_id: bill.id }, { sort: { id: -1 }, fields: ["to_status"], session });
    return last?.to_status === "reopened";
}

/** Changes bills, refusing anything the lock forbids. Returns how many bills matched. */
export async function updateExpenses(filter, set, { session } = {}) {
    const touchesLocked = Object.keys(set).some((k) => LOCKED_FIELDS.includes(k));
    const touchesStatus = "status" in set;
    if (touchesLocked || touchesStatus) {
        for (const bill of await findAll("expenses", filter, { fields: ["id", "status"], session })) {
            if (touchesLocked && LOCKED.includes(bill.status))
                throw new Locked();
            if (touchesStatus && !(await statusAllowed(bill, set.status, session)))
                throw new Locked();
        }
    }
    // Checked again in the write itself, in case the bill was approved a moment ago.
    const guarded = touchesLocked ? { $and: [filter, { status: { $nin: LOCKED } }] } : filter;
    return updateMany("expenses", guarded, set, { session });
}

/** Deletes bills, never an approved or paid one. Returns how many went. */
export async function deleteExpenses(filter, { session } = {}) {
    if (await findOne("expenses", { $and: [filter, { status: { $in: LOCKED } }] }, { fields: ["id"], session }))
        throw new Locked();
    return deleteMany("expenses", { $and: [filter, { status: { $nin: LOCKED } }] }, { session });
}

async function fileLocked(receiptIds, session) {
    if (!receiptIds.length)
        return false;
    return Boolean(await findOne("expenses", { receipt_id: { $in: receiptIds }, status: { $in: LOCKED } }, { fields: ["id"], session }));
}

/** Changes bill-file records; the file of an approved bill keeps its identity. */
export async function updateReceipts(filter, set, { session } = {}) {
    if (Object.keys(set).some((k) => LOCKED_RECEIPT_FIELDS.includes(k))) {
        const ids = (await findAll("receipts", filter, { fields: ["id"], session })).map((r) => r.id);
        if (await fileLocked(ids, session))
            throw new Locked(FILE_LOCKED);
    }
    return updateMany("receipts", filter, set, { session });
}

/** Deletes bill-file records, never one an approved bill uses. */
export async function deleteReceipts(filter, { session } = {}) {
    const ids = (await findAll("receipts", filter, { fields: ["id"], session })).map((r) => r.id);
    if (await fileLocked(ids, session))
        throw new Locked(FILE_LOCKED);
    return deleteMany("receipts", filter, { session });
}
