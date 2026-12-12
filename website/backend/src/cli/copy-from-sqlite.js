/**
 * One-time copy of the old SQLite data into MongoDB: npm run copy:sqlite
 *
 * Reads DATABASE_FILE (people, bills, history, notifications …) and the bill files in
 * STORAGE_DIR/receipts, and writes them to the MongoDB in MONGODB_URI (or the local one), keeping
 * every id. The SQLite file and the folder are only read, never changed, so they stay as a backup.
 * It refuses to run if the MongoDB database already holds XPNS data.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "../config.js";
import { COLLECTIONS, closeDb, col, migrate, raiseCounter } from "../db/database.js";
import * as storage from "../services/storage.js";

const file = config().resolve(config().DATABASE_FILE);
try {
    await fs.access(file);
}
catch {
    console.error(`No SQLite database at ${file}. Nothing to copy.`);
    process.exit(1);
}
const sqlite = new DatabaseSync(file, { readOnly: true });
const tables = new Set(sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name));
const rowsOf = (table) => (tables.has(table) ? sqlite.prepare(`SELECT * FROM "${table}" ORDER BY rowid`).all().map((r) => ({ ...r })) : []);

await migrate();
for (const name of COLLECTIONS) {
    if (name !== "counters" && (await col(name).estimatedDocumentCount()) > 0) {
        console.error(`The MongoDB database already has XPNS data ("${name}" is not empty). Copy into an empty database.`);
        await closeDb();
        process.exit(1);
    }
}

// Records with numeric ids, copied as they are; the counters then continue after the highest id.
const numbered = ["users", "trips", "cash_advances", "receipts", "expenses", "status_events", "notifications", "push_subscriptions"];
for (const table of numbered) {
    let rows = rowsOf(table);
    if (table === "users")
        rows = rows.map((u) => ({ monthly_budget_paise: u.role === "admin" ? 500_000 : 400_000, ...u }));
    if (rows.length)
        await col(table).insertMany(rows);
    await raiseCounter(table, rows.reduce((max, r) => Math.max(max, r.id), 0));
    console.log(`${table.padEnd(19)} ${String(rows.length)}`);
}
// Small keyed records.
const usage = rowsOf("ai_usage").map((r) => ({ _id: r.day, calls: r.calls }));
if (usage.length)
    await col("ai_usage").insertMany(usage);
const settings = rowsOf("app_settings").map((r) => ({ _id: r.key, value: r.value }));
if (settings.length)
    await col("app_settings").insertMany(settings);

// The bill files, into GridFS under the same keys.
const folder = path.join(config().resolve(config().STORAGE_DIR), "receipts");
let copied = 0;
const missing = [];
for (const r of rowsOf("receipts")) {
    try {
        await storage.replace(r.storage_key, await fs.readFile(path.join(folder, r.storage_key)), r.mime);
        copied++;
    }
    catch {
        missing.push(r.storage_key);
    }
}
console.log(`bill files          ${String(copied)}`);
if (missing.length)
    console.warn(`Not found in ${folder} (those bills will show no file): ${missing.join(", ")}`);
sqlite.close();
await closeDb();
console.log("Done. The SQLite file and the bill folder were not changed; keep them as a backup.");
