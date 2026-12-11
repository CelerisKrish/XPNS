/**
 * Notifications: what each person is told about their bills (a bill sent to the founder; a
 * decision sent back to the employee), kept so the bell shows them even after a reload.
 * Push subscriptions: the browsers and phones that asked to be alerted while XPNS is closed.
 * App settings: small server values, such as the push signing keys made on first start.
 */
export async function up(db) {
    await db.schema
        .createTable("notifications")
        .addColumn("id", "integer", (c) => c.primaryKey().autoIncrement())
        .addColumn("user_id", "integer", (c) => c.notNull().references("users.id"))
        .addColumn("kind", "varchar(24)", (c) => c.notNull())
        .addColumn("expense_id", "integer")
        .addColumn("title", "varchar(200)", (c) => c.notNull())
        .addColumn("body", "varchar(600)", (c) => c.notNull().defaultTo(""))
        .addColumn("tone", "varchar(16)", (c) => c.notNull().defaultTo("info"))
        .addColumn("created_at", "varchar(40)", (c) => c.notNull())
        .addColumn("read_at", "varchar(40)")
        .execute();
    await db.schema.createIndex("ix_notifications_user").on("notifications").columns(["user_id", "id"]).execute();
    await db.schema
        .createTable("push_subscriptions")
        .addColumn("id", "integer", (c) => c.primaryKey().autoIncrement())
        .addColumn("user_id", "integer", (c) => c.notNull().references("users.id"))
        .addColumn("endpoint", "varchar(1000)", (c) => c.notNull().unique())
        .addColumn("p256dh", "varchar(200)", (c) => c.notNull())
        .addColumn("auth", "varchar(100)", (c) => c.notNull())
        .addColumn("created_at", "varchar(40)", (c) => c.notNull())
        .execute();
    await db.schema
        .createTable("app_settings")
        .addColumn("key", "varchar(64)", (c) => c.primaryKey())
        .addColumn("value", "text", (c) => c.notNull())
        .execute();
}

export async function down(db) {
    await db.schema.dropTable("app_settings").execute();
    await db.schema.dropTable("push_subscriptions").execute();
    await db.schema.dropTable("notifications").execute();
}
