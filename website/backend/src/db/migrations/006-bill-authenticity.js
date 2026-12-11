/** What a bill file itself says about where it came from (services/authenticity.js), kept as JSON. */
export async function up(db) {
    await db.schema.alterTable("receipts").addColumn("authenticity", "text").execute();
}

export async function down(db) {
    await db.schema.alterTable("receipts").dropColumn("authenticity").execute();
}
