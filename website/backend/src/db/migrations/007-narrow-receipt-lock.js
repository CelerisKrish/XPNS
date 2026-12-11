/**
 * The approval lock on receipts guards the bill file itself (owner, key, type, size, fingerprint,
 * upload time) rather than the whole row, so a note about the file, such as its fake-bill risk
 * reading, can still be added once the claim is approved.
 */
import { sql } from "kysely";

const LOCKED = "('approved', 'paid')";
const FILE_COLUMNS = "user_id, storage_key, mime, size_bytes, sha256, created_at";
const raise = "BEGIN SELECT RAISE(ABORT, 'This bill file belongs to an approved claim and is locked.'); END";
const whenLocked = `WHEN EXISTS (SELECT 1 FROM expenses WHERE receipt_id = OLD.id AND status IN ${LOCKED})`;

export async function up(db) {
    await sql.raw("DROP TRIGGER IF EXISTS lock_approved_receipt").execute(db);
    await sql.raw(`CREATE TRIGGER lock_approved_receipt BEFORE UPDATE OF ${FILE_COLUMNS} ON receipts ${whenLocked} ${raise}`).execute(db);
}

export async function down(db) {
    await sql.raw("DROP TRIGGER IF EXISTS lock_approved_receipt").execute(db);
    await sql.raw(`CREATE TRIGGER lock_approved_receipt BEFORE UPDATE ON receipts ${whenLocked} ${raise}`).execute(db);
}
