/**
 * Approved and paid bills are proof: once the founder signs off, neither the claim nor its bill
 * file can change. The API already refuses such edits; these triggers make the database refuse
 * them too, whatever code path tries.
 */
import { sql } from "kysely";

const LOCKED = "('approved', 'paid')";

export async function up(db) {
    await sql.raw(`CREATE TRIGGER lock_approved_expense
        BEFORE UPDATE OF receipt_id, bill_date, paid_to, category, description, currency,
            amount_original_minor, fx_rate_micros, amount_inr_paise, bill_available, user_id
        ON expenses
        WHEN OLD.status IN ${LOCKED}
        BEGIN SELECT RAISE(ABORT, 'This bill is approved and locked.'); END`).execute(db);
    // An approved bill can only move on to paid; a paid bill stays paid.
    await sql.raw(`CREATE TRIGGER lock_approved_status
        BEFORE UPDATE OF status ON expenses
        WHEN (OLD.status = 'approved' AND NEW.status NOT IN ('approved', 'paid'))
            OR (OLD.status = 'paid' AND NEW.status <> 'paid')
        BEGIN SELECT RAISE(ABORT, 'This bill is approved and locked.'); END`).execute(db);
    await sql.raw(`CREATE TRIGGER lock_approved_expense_delete
        BEFORE DELETE ON expenses
        WHEN OLD.status IN ${LOCKED}
        BEGIN SELECT RAISE(ABORT, 'This bill is approved and locked.'); END`).execute(db);
    await sql.raw(`CREATE TRIGGER lock_approved_receipt
        BEFORE UPDATE ON receipts
        WHEN EXISTS (SELECT 1 FROM expenses WHERE receipt_id = OLD.id AND status IN ${LOCKED})
        BEGIN SELECT RAISE(ABORT, 'This bill file belongs to an approved claim and is locked.'); END`).execute(db);
    await sql.raw(`CREATE TRIGGER lock_approved_receipt_delete
        BEFORE DELETE ON receipts
        WHEN EXISTS (SELECT 1 FROM expenses WHERE receipt_id = OLD.id AND status IN ${LOCKED})
        BEGIN SELECT RAISE(ABORT, 'This bill file belongs to an approved claim and is locked.'); END`).execute(db);
}

export async function down(db) {
    for (const name of ["lock_approved_expense", "lock_approved_status", "lock_approved_expense_delete", "lock_approved_receipt", "lock_approved_receipt_delete"])
        await sql.raw(`DROP TRIGGER IF EXISTS ${name}`).execute(db);
}
