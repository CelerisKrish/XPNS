/**
 * Kysely dialect for Node's built-in SQLite (node:sqlite). No native add-ons to compile.
 * Swap for Kysely's PostgresDialect once hosting is chosen; queries and migrations stay the same.
 */
import { DatabaseSync, type SQLInputValue, type StatementSync } from "node:sqlite";

import { SqliteDialect, type SqliteDatabase, type SqliteStatement } from "kysely";

function toParam(value: unknown): SQLInputValue {
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value instanceof Date) return value.toISOString();
  if (value === undefined) return null;
  return value as SQLInputValue;
}

class Statement implements SqliteStatement {
  readonly reader: boolean;
  constructor(private readonly stmt: StatementSync) {
    this.reader = stmt.columns().length > 0;
  }
  all(parameters: readonly unknown[]): unknown[] {
    return this.stmt.all(...parameters.map(toParam));
  }
  run(parameters: readonly unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint } {
    const result = this.stmt.run(...parameters.map(toParam));
    return { changes: result.changes, lastInsertRowid: result.lastInsertRowid };
  }
  iterate(parameters: readonly unknown[]): IterableIterator<unknown> {
    return this.stmt.iterate(...parameters.map(toParam)) as IterableIterator<unknown>;
  }
}

export function nodeSqliteDialect(file: string): SqliteDialect {
  const db = new DatabaseSync(file);
  db.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
  const database: SqliteDatabase = {
    close: () => {
      db.close();
    },
    prepare: (sql: string) => new Statement(db.prepare(sql)),
  };
  return new SqliteDialect({ database });
}
