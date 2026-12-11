import fs from "node:fs";
import path from "node:path";
import { Kysely } from "kysely";
import { Migrator } from "kysely/migration";
import { config } from "../config.js";
import * as initial from "./migrations/001-initial.js";
import * as onboarding from "./migrations/002-onboarding.js";
import * as tripText from "./migrations/003-trip-text.js";
import * as lockApproved from "./migrations/004-lock-approved.js";
import * as reopenApproved from "./migrations/005-reopen-approved.js";
import * as billAuthenticity from "./migrations/006-bill-authenticity.js";
import * as narrowReceiptLock from "./migrations/007-narrow-receipt-lock.js";
import * as notifications from "./migrations/008-notifications.js";
import * as budgets from "./migrations/009-budgets.js";
import { nodeSqliteDialect } from "./sqlite-dialect.js";
// Migrations are listed in code (not read from disk) so they work the same from src/ and dist/.
const migrations = {
    "001-initial": initial,
    "002-onboarding": onboarding,
    "003-trip-text": tripText,
    "004-lock-approved": lockApproved,
    "005-reopen-approved": reopenApproved,
    "006-bill-authenticity": billAuthenticity,
    "007-narrow-receipt-lock": narrowReceiptLock,
    "008-notifications": notifications,
    "009-budgets": budgets,
};
const provider = { getMigrations: () => Promise.resolve(migrations) };
let instance = null;
export function db() {
    if (instance)
        return instance;
    const file = config().DATABASE_FILE;
    if (file !== ":memory:")
        fs.mkdirSync(path.dirname(config().resolve(file)), { recursive: true });
    instance = new Kysely({ dialect: nodeSqliteDialect(file === ":memory:" ? file : config().resolve(file)) });
    return instance;
}
export async function migrate() {
    const migrator = new Migrator({ db: db(), provider });
    const { error, results } = await migrator.migrateToLatest();
    for (const r of results ?? []) {
        if (r.status === "Error")
            console.error(`Migration ${r.migrationName} failed`);
    }
    if (error)
        throw error instanceof Error ? error : new Error("Migration failed");
}
export async function closeDb() {
    if (instance)
        await instance.destroy();
    instance = null;
}
