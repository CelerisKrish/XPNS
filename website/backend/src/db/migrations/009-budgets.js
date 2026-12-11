/**
 * A monthly budget for each person, in paise. Employees start at ₹4,000 and founders at ₹5,000;
 * the founder can change anyone's budget on the People page.
 */
import { sql } from "kysely";
export const EMPLOYEE_BUDGET_PAISE = 400_000;
export const FOUNDER_BUDGET_PAISE = 500_000;
export async function up(db) {
    await db.schema
        .alterTable("users")
        .addColumn("monthly_budget_paise", "integer", (c) => c.notNull().defaultTo(EMPLOYEE_BUDGET_PAISE))
        .execute();
    await sql`UPDATE users SET monthly_budget_paise = ${FOUNDER_BUDGET_PAISE} WHERE role = 'admin'`.execute(db);
}
