/**
 * Puts a backup made by backup.js back into a database:
 *   node --env-file=.env src/cli/restore.js --from <backup folder> --db <database name> [--replace]
 *
 * Reads the database from RESTORE_URI, else ATLAS_URI, else MONGODB_URI. Refuses to write into a
 * database that already has data unless --replace is given (which empties each collection first).
 */
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { parseArgs } from "node:util";
import { BSON, MongoClient } from "mongodb";

const { values } = parseArgs({ options: { from: { type: "string" }, db: { type: "string" }, replace: { type: "boolean", default: false } } });
const uri = process.env.RESTORE_URI || process.env.ATLAS_URI || process.env.MONGODB_URI;
if (!uri || !values.from || !values.db) {
    console.error("Usage: node --env-file=.env src/cli/restore.js --from <backup folder> --db <database name> [--replace]");
    process.exit(1);
}
const from = path.resolve(values.from);
const manifest = JSON.parse(fs.readFileSync(path.join(from, "manifest.json"), "utf8"));

const client = await MongoClient.connect(uri, { serverSelectionTimeoutMS: 30_000 });
try {
    const db = client.db(values.db);
    const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
    for (const name of Object.keys(manifest.collections)) {
        if (existing.has(name) && (await db.collection(name).estimatedDocumentCount()) > 0 && !values.replace) {
            console.error(`${values.db}.${name} already has data. Nothing was changed; add --replace to overwrite it.`);
            process.exit(1);
        }
    }
    for (const [name, info] of Object.entries(manifest.collections)) {
        const col = db.collection(name);
        if (values.replace)
            await col.deleteMany({});
        let batch = [];
        let count = 0;
        const lines = readline.createInterface({ input: fs.createReadStream(path.join(from, `${name}.jsonl`)), crlfDelay: Infinity });
        for await (const line of lines) {
            if (!line.trim())
                continue;
            batch.push(BSON.EJSON.parse(line, { relaxed: false }));
            if (batch.length === 500) {
                await col.insertMany(batch, { ordered: true });
                count += batch.length;
                batch = [];
            }
        }
        if (batch.length) {
            await col.insertMany(batch, { ordered: true });
            count += batch.length;
        }
        for (const { key, name: indexName, v: _v, ns: _ns, ...options } of info.indexes ?? [])
            await col.createIndex(key, { name: indexName, ...options });
        if (count !== info.count)
            throw new Error(`${name}: restored ${String(count)} of ${String(info.count)} records`);
        console.log(`${name.padEnd(22)} ${String(count)}`);
    }
    console.log(`Restored the backup of ${manifest.taken_at} into ${values.db}.`);
}
finally {
    await client.close();
}
