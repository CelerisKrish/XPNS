/** Create the founder (admin) account: npm run create-admin -- --email you@company.com --name "Full Name" */
import { parseArgs } from "node:util";
import readline from "node:readline";
import { Writable } from "node:stream";
import { closeDb, findOne, insertOne, migrate } from "../db/database.js";
import { defaultBudget } from "../services/budgets.js";
import { nowISO } from "../lib/dates.js";
import { hashPassword } from "../lib/security.js";
import { email as emailSchema, password as passwordSchema } from "../schemas.js";
function askHidden(question) {
    const muted = new Writable({ write: (_chunk, _enc, cb) => {
            cb();
        }, });
    process.stdout.write(question);
    const rl = readline.createInterface({ input: process.stdin, output: muted, terminal: true });
    return new Promise((resolve) => {
        rl.question("", (answer) => {
            rl.close();
            process.stdout.write("\n");
            resolve(answer);
        });
    });
}
const { values } = parseArgs({
    options: { email: { type: "string" }, name: { type: "string" }, designation: { type: "string", default: "Founder" } },
});
if (!values.email || !values.name) {
    console.error('Usage: npm run create-admin -- --email you@company.com --name "Full Name"');
    process.exit(1);
}
const email = emailSchema.parse(values.email);
const first = await askHidden("Password (10+ characters): ");
const again = await askHidden("Repeat password: ");
if (first !== again) {
    console.error("Passwords do not match.");
    process.exit(1);
}
const password = passwordSchema.parse(first);
await migrate();
const existing = await findOne("users", { email }, { fields: ["id"] });
if (existing) {
    console.error("An account with this email already exists.");
    process.exit(1);
}
await insertOne("users", {
    email,
    full_name: values.name.trim(),
    designation: values.designation ?? "",
    reporting_manager: "",
    role: "admin",
    password_hash: await hashPassword(password),
    is_active: 1,
    token_version: 0,
    created_at: nowISO(),
    onboarded_at: null,
    monthly_budget_paise: defaultBudget("admin"),
});
await closeDb();
console.log(`Admin ${email} created.`);
