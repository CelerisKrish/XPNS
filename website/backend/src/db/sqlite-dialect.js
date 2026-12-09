/**
 * Kysely dialect for Node's built-in SQLite (node:sqlite). No native add-ons to compile.
 * Swap for Kysely's PostgresDialect once hosting is chosen; queries and migrations stay the same.
 */
import { DatabaseSync } from "node:sqlite";
import { SqliteDialect } from "kysely";
function toParam(value) {
    if (typeof value === "boolean")
        return value ? 1 : 0;
    if (value instanceof Date)
        return value.toISOString();
    if (value === undefined)
        return null;
    return value;
}
class Statement {
    stmt;
    reader;
    constructor(stmt) {
        this.stmt = stmt;
        this.reader = stmt.columns().length > 0;
    }
    all(parameters) {
        return this.stmt.all(...parameters.map(toParam));
    }
    run(parameters) {
        const result = this.stmt.run(...parameters.map(toParam));
        return { changes: result.changes, lastInsertRowid: result.lastInsertRowid };
    }
    iterate(parameters) {
        return this.stmt.iterate(...parameters.map(toParam));
    }
}
export function nodeSqliteDialect(file) {
    const db = new DatabaseSync(file);
    db.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
    const database = {
        close: () => {
            db.close();
        },
        prepare: (sql) => new Statement(db.prepare(sql)),
    };
    return new SqliteDialect({ database });
}
