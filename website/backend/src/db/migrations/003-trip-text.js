/** Store trip name directly on expenses so trips can be entered as required free text. */
import { sql } from "kysely";

export async function up(db) {
    await sql`ALTER TABLE expenses ADD COLUMN trip_name TEXT NOT NULL DEFAULT ''`.execute(db);
    await sql`UPDATE expenses SET trip_name = COALESCE((SELECT name FROM trips WHERE trips.id = expenses.trip_id), '') WHERE trip_id IS NOT NULL`.execute(db);
}

export async function down(db) {
    await sql`ALTER TABLE expenses DROP COLUMN trip_name`.execute(db);
}
