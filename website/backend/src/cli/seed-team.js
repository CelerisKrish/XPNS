/**
 * The team's test accounts, the same on every laptop: npm run seed:team
 *
 * Founders sign in as <name>@founder.test with "founder-test", employees as <name>@employee.test
 * with "employee-test". These passwords are public (they are in git), so this refuses to run in
 * production. Running it again resets these accounts' passwords, roles and budgets; other accounts
 * and all bills are left alone.
 */
import { config } from "../config.js";
import { closeDb, findOne, insertOne, migrate, updateMany } from "../db/database.js";
import { nowISO } from "../lib/dates.js";
import { hashPassword } from "../lib/security.js";
import { defaultBudget } from "../services/budgets.js";
// Never on the live database either, even from a laptop: only a local MongoDB may get these.
const uri = config().MONGODB_URI;
if (config().isProduction || (uri && !/^mongodb:\/\/(localhost|127\.0\.0\.1)[:/]/.test(uri))) {
    console.error("seed:team uses public test passwords and refuses to run in production or on a shared database.");
    process.exit(1);
}
const FOUNDERS = ["Heramb", "Nilesh", "Dipti", "Chaitnya"];
const EMPLOYEES = ["Khuzaima", "Siddhi", "Sara", "Arnav", "Precious", "Hitesh"];
const TEAM = [
    ...FOUNDERS.map((name) => ({ name, role: "admin", email: `${name.toLowerCase()}@founder.test`, password: "founder-test", designation: "Founder" })),
    ...EMPLOYEES.map((name) => ({ name, role: "employee", email: `${name.toLowerCase()}@employee.test`, password: "employee-test", designation: "" })),
];
await migrate();
const hashes = { "founder-test": await hashPassword("founder-test"), "employee-test": await hashPassword("employee-test") };
for (const p of TEAM) {
    const found = await findOne("users", { email: p.email }, { fields: ["id", "token_version"] });
    const values = {
        full_name: p.name,
        role: p.role,
        password_hash: hashes[p.password],
        is_active: 1,
        monthly_budget_paise: defaultBudget(p.role),
    };
    if (found) {
        // A reset password signs the old sessions out, as it does from the People page.
        await updateMany("users", { id: found.id }, { ...values, token_version: found.token_version + 1 });
    }
    else {
        await insertOne("users", { ...values, email: p.email, designation: p.designation, reporting_manager: "", token_version: 0, created_at: nowISO(), onboarded_at: null });
    }
    console.log(`${found ? "updated" : "added  "}  ${p.role === "admin" ? "founder " : "employee"}  ${p.email.padEnd(28)} ${p.password}`);
}
await closeDb();
