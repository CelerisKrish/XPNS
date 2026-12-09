/** Synthetic demo accounts and bills. Never runs in production. */
import { config } from "../config.js";
import { closeDb, db, migrate } from "../db/database.js";
import { nowISO, todayISO } from "../lib/dates.js";
import { hashPassword } from "../lib/security.js";
if (config().isProduction) {
    console.error("seed-demo refuses to run in production.");
    process.exit(1);
}
const PASSWORD = "xpns-demo-2026";
await migrate();
const hash = await hashPassword(PASSWORD);
const people = [
    { email: "founder@xpns.test", full_name: "Meera Founder", designation: "Founder & CEO", reporting_manager: "", role: "admin" },
    { email: "asha@xpns.test", full_name: "Asha Verma", designation: "Product Engineer", reporting_manager: "Meera Founder", role: "employee" },
    { email: "rohan@xpns.test", full_name: "Rohan Iyer", designation: "Sales Associate", reporting_manager: "Meera Founder", role: "employee" },
];
const ids = {};
for (const p of people) {
    const found = await db().selectFrom("users").select("id").where("email", "=", p.email).executeTakeFirst();
    if (found) {
        ids[p.email] = found.id;
        continue;
    }
    const row = await db()
        .insertInto("users")
        .values({ ...p, password_hash: hash, is_active: 1, token_version: 0, created_at: nowISO() })
        .returning("id")
        .executeTakeFirstOrThrow();
    ids[p.email] = row.id;
}
const asha = ids["asha@xpns.test"];
const already = asha === undefined ? null : await db().selectFrom("expenses").select("id").where("user_id", "=", asha).executeTakeFirst();
if (asha !== undefined && !already) {
    const today = todayISO();
    const now = nowISO();
    const base = {
        user_id: asha,
        trip_id: null,
        receipt_id: null,
        bill_available: 0,
        currency: "INR",
        fx_rate_micros: 1_000_000,
        payment_mode: "UPI",
        invoice_number: "",
        gstin: "",
        cgst_paise: null,
        sgst_paise: null,
        igst_paise: null,
        extraction: "{}",
        extraction_source: "manual",
        split_group: null,
        possible_duplicate_of: null,
        review_note: "",
        payment_reference: "",
        reviewed_at: null,
        paid_at: null,
        created_at: now,
        updated_at: now,
    };
    await db()
        .insertInto("expenses")
        .values([
        { ...base, status: "submitted", bill_date: today, paid_to: "Demo Cabs", project_client: "Demo client", description: "Airport to office", category: "travel_domestic", amount_original_minor: 45000, amount_inr_paise: 45000, submitted_at: now },
        { ...base, status: "draft", bill_date: today, paid_to: "Demo Cafe", project_client: "Demo client", description: "Team lunch", category: "food_on_job", amount_original_minor: 82000, amount_inr_paise: 82000, submitted_at: null },
    ])
        .execute();
}
await closeDb();
console.log(`Demo accounts ready (password: ${PASSWORD}): ${people.map((p) => p.email).join(", ")}`);
