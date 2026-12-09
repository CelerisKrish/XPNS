import type { Kysely } from "kysely";

/** When the person finished the first-run welcome. Null until then, so new accounts see it once. */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable("users").addColumn("onboarded_at", "varchar(40)").execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable("users").dropColumn("onboarded_at").execute();
}
