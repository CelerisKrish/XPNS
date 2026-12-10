/**
 * The founder can reopen an approved (not yet paid) bill to fix a mistake, but only on the record:
 * the bill may leave "approved" for "submitted" only when its latest status event is a "reopened"
 * entry, which carries the founder's reason. Every other way out of approved stays refused.
 */
import { sql } from "kysely";

const LATEST_IS_REOPEN = `(SELECT to_status FROM status_events WHERE expense_id = OLD.id ORDER BY id DESC LIMIT 1) = 'reopened'`;

export async function up(db) {
    await sql.raw("DROP TRIGGER IF EXISTS lock_approved_status").execute(db);
    await sql.raw(`CREATE TRIGGER lock_approved_status
        BEFORE UPDATE OF status ON expenses
        WHEN (OLD.status = 'approved' AND NEW.status NOT IN ('approved', 'paid')
                AND NOT (NEW.status = 'submitted' AND ${LATEST_IS_REOPEN}))
            OR (OLD.status = 'paid' AND NEW.status <> 'paid')
        BEGIN SELECT RAISE(ABORT, 'This bill is approved and locked.'); END`).execute(db);
}

export async function down(db) {
    await sql.raw("DROP TRIGGER IF EXISTS lock_approved_status").execute(db);
    await sql.raw(`CREATE TRIGGER lock_approved_status
        BEFORE UPDATE OF status ON expenses
        WHEN (OLD.status = 'approved' AND NEW.status NOT IN ('approved', 'paid'))
            OR (OLD.status = 'paid' AND NEW.status <> 'paid')
        BEGIN SELECT RAISE(ABORT, 'This bill is approved and locked.'); END`).execute(db);
}
