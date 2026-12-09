import { sql } from "kysely";
export async function up(db) {
    await db.schema
        .createTable("users")
        .addColumn("id", "integer", (c) => c.primaryKey().autoIncrement())
        .addColumn("email", "varchar(254)", (c) => c.notNull().unique())
        .addColumn("full_name", "varchar(120)", (c) => c.notNull())
        .addColumn("designation", "varchar(120)", (c) => c.notNull().defaultTo(""))
        .addColumn("reporting_manager", "varchar(120)", (c) => c.notNull().defaultTo(""))
        .addColumn("role", "varchar(16)", (c) => c.notNull().defaultTo("employee"))
        .addColumn("password_hash", "varchar(255)", (c) => c.notNull())
        .addColumn("is_active", "integer", (c) => c.notNull().defaultTo(1))
        .addColumn("token_version", "integer", (c) => c.notNull().defaultTo(0))
        .addColumn("created_at", "varchar(40)", (c) => c.notNull())
        .execute();
    await db.schema
        .createTable("trips")
        .addColumn("id", "integer", (c) => c.primaryKey().autoIncrement())
        .addColumn("user_id", "integer", (c) => c.notNull().references("users.id"))
        .addColumn("name", "varchar(160)", (c) => c.notNull())
        .addColumn("project_client", "varchar(160)", (c) => c.notNull().defaultTo(""))
        .addColumn("location", "varchar(160)", (c) => c.notNull().defaultTo(""))
        .addColumn("start_date", "varchar(10)", (c) => c.notNull())
        .addColumn("end_date", "varchar(10)", (c) => c.notNull())
        .addColumn("purpose", "text", (c) => c.notNull().defaultTo(""))
        .addColumn("created_at", "varchar(40)", (c) => c.notNull())
        .execute();
    await db.schema.createIndex("ix_trips_user").on("trips").column("user_id").execute();
    await db.schema
        .createTable("cash_advances")
        .addColumn("id", "integer", (c) => c.primaryKey().autoIncrement())
        .addColumn("user_id", "integer", (c) => c.notNull().references("users.id"))
        .addColumn("trip_id", "integer", (c) => c.references("trips.id"))
        .addColumn("amount_paise", "integer", (c) => c.notNull())
        .addColumn("given_on", "varchar(10)", (c) => c.notNull())
        .addColumn("note", "varchar(255)", (c) => c.notNull().defaultTo(""))
        .addColumn("recorded_by_id", "integer", (c) => c.notNull().references("users.id"))
        .addColumn("created_at", "varchar(40)", (c) => c.notNull())
        .execute();
    await db.schema
        .createTable("receipts")
        .addColumn("id", "integer", (c) => c.primaryKey().autoIncrement())
        .addColumn("user_id", "integer", (c) => c.notNull().references("users.id"))
        .addColumn("storage_key", "varchar(80)", (c) => c.notNull().unique())
        .addColumn("mime", "varchar(64)", (c) => c.notNull())
        .addColumn("size_bytes", "integer", (c) => c.notNull())
        .addColumn("sha256", "varchar(64)", (c) => c.notNull())
        .addColumn("created_at", "varchar(40)", (c) => c.notNull())
        .execute();
    await db.schema.createIndex("ix_receipts_sha256").on("receipts").column("sha256").execute();
    await db.schema
        .createTable("expenses")
        .addColumn("id", "integer", (c) => c.primaryKey().autoIncrement())
        .addColumn("user_id", "integer", (c) => c.notNull().references("users.id"))
        .addColumn("trip_id", "integer", (c) => c.references("trips.id"))
        .addColumn("receipt_id", "integer", (c) => c.references("receipts.id"))
        .addColumn("status", "varchar(16)", (c) => c.notNull().defaultTo("draft"))
        .addColumn("bill_date", "varchar(10)", (c) => c.notNull())
        .addColumn("paid_to", "varchar(200)", (c) => c.notNull())
        .addColumn("project_client", "varchar(160)", (c) => c.notNull().defaultTo(""))
        .addColumn("description", "varchar(300)", (c) => c.notNull().defaultTo(""))
        .addColumn("category", "varchar(32)", (c) => c.notNull())
        .addColumn("bill_available", "integer", (c) => c.notNull().defaultTo(1))
        .addColumn("currency", "varchar(3)", (c) => c.notNull().defaultTo("INR"))
        .addColumn("amount_original_minor", "integer", (c) => c.notNull())
        .addColumn("fx_rate_micros", "integer", (c) => c.notNull().defaultTo(1_000_000))
        .addColumn("amount_inr_paise", "integer", (c) => c.notNull())
        .addColumn("payment_mode", "varchar(32)", (c) => c.notNull().defaultTo(""))
        .addColumn("invoice_number", "varchar(64)", (c) => c.notNull().defaultTo(""))
        .addColumn("gstin", "varchar(15)", (c) => c.notNull().defaultTo(""))
        .addColumn("cgst_paise", "integer")
        .addColumn("sgst_paise", "integer")
        .addColumn("igst_paise", "integer")
        .addColumn("extraction", "text", (c) => c.notNull().defaultTo("{}"))
        .addColumn("extraction_source", "varchar(16)", (c) => c.notNull().defaultTo("manual"))
        .addColumn("split_group", "varchar(36)")
        .addColumn("possible_duplicate_of", "integer")
        .addColumn("review_note", "varchar(500)", (c) => c.notNull().defaultTo(""))
        .addColumn("payment_reference", "varchar(100)", (c) => c.notNull().defaultTo(""))
        .addColumn("submitted_at", "varchar(40)")
        .addColumn("reviewed_at", "varchar(40)")
        .addColumn("paid_at", "varchar(10)")
        .addColumn("created_at", "varchar(40)", (c) => c.notNull())
        .addColumn("updated_at", "varchar(40)", (c) => c.notNull())
        .execute();
    await db.schema.createIndex("ix_expenses_user_date").on("expenses").columns(["user_id", "bill_date"]).execute();
    await db.schema.createIndex("ix_expenses_status").on("expenses").column("status").execute();
    await db.schema.createIndex("ix_expenses_trip").on("expenses").column("trip_id").execute();
    await db.schema.createIndex("ix_expenses_receipt").on("expenses").column("receipt_id").execute();
    await db.schema.createIndex("ix_expenses_bill_date").on("expenses").column("bill_date").execute();
    await db.schema
        .createTable("status_events")
        .addColumn("id", "integer", (c) => c.primaryKey().autoIncrement())
        .addColumn("expense_id", "integer", (c) => c.notNull().references("expenses.id").onDelete("cascade"))
        .addColumn("actor_id", "integer", (c) => c.notNull().references("users.id"))
        .addColumn("from_status", "varchar(16)", (c) => c.notNull())
        .addColumn("to_status", "varchar(16)", (c) => c.notNull())
        .addColumn("note", "varchar(500)", (c) => c.notNull().defaultTo(""))
        .addColumn("created_at", "varchar(40)", (c) => c.notNull())
        .execute();
    await db.schema.createIndex("ix_status_events_expense").on("status_events").column("expense_id").execute();
    await db.schema
        .createTable("ai_usage")
        .addColumn("day", "varchar(10)", (c) => c.primaryKey())
        .addColumn("calls", "integer", (c) => c.notNull().defaultTo(0))
        .execute();
    await sql `select 1`.execute(db);
}
export async function down(db) {
    for (const table of ["ai_usage", "status_events", "expenses", "receipts", "cash_advances", "trips", "users"]) {
        await db.schema.dropTable(table).ifExists().execute();
    }
}
