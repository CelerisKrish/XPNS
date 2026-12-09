import fs from "node:fs";
import path from "node:path";

import { Kysely } from "kysely";
import { Migrator, type Migration, type MigrationProvider } from "kysely/migration";

import { config } from "../config.js";
import * as initial from "./migrations/001-initial.js";
import * as onboarding from "./migrations/002-onboarding.js";
import type { Database } from "./schema.js";
import { nodeSqliteDialect } from "./sqlite-dialect.js";

// Migrations are listed in code (not read from disk) so they work the same from src/ and dist/.
const migrations: Record<string, Migration> = {
  "001-initial": initial,
  "002-onboarding": onboarding,
};

const provider: MigrationProvider = { getMigrations: () => Promise.resolve(migrations) };

let instance: Kysely<Database> | null = null;

export function db(): Kysely<Database> {
  if (instance) return instance;
  const file = config().DATABASE_FILE;
  if (file !== ":memory:") fs.mkdirSync(path.dirname(config().resolve(file)), { recursive: true });
  instance = new Kysely<Database>({ dialect: nodeSqliteDialect(file === ":memory:" ? file : config().resolve(file)) });
  return instance;
}

export async function migrate(): Promise<void> {
  const migrator = new Migrator({ db: db(), provider });
  const { error, results } = await migrator.migrateToLatest();
  for (const r of results ?? []) {
    if (r.status === "Error") console.error(`Migration ${r.migrationName} failed`);
  }
  if (error) throw error instanceof Error ? error : new Error("Migration failed");
}

export async function closeDb(): Promise<void> {
  if (instance) await instance.destroy();
  instance = null;
}
