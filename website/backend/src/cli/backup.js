/**
 * Backs up the whole XPNS database, bill photos included, into one folder per day:
 *   node --env-file=.env src/cli/backup.js --out <folder> [--keep 30]
 *
 * Reads the database from BACKUP_URI, else ATLAS_URI, else MONGODB_URI (never printed). Each
 * collection is saved as Extended JSON, one document per line, so every type (dates, ids, the
 * photos' binary data) comes back exactly with restore.js. Free MongoDB Atlas has no backups.
 */
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { BSON, MongoClient } from "mongodb";

const { values } = parseArgs({ options: { out: { type: "string" }, keep: { type: "string", default: "30" }, db: { type: "string", default: process.env.MONGODB_DB || "xpns" } } });
const uri = process.env.BACKUP_URI || process.env.ATLAS_URI || process.env.MONGODB_URI;
if (!uri || !values.out) {
    console.error("Usage: node --env-file=.env src/cli/backup.js --out <folder>  (needs ATLAS_URI or MONGODB_URI in .env)");
    process.exit(1);
}

const stamp = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 16).replace("T", "_").replace(":", "-");
const root = path.resolve(values.out);
const target = path.join(root, `xpns-${stamp}`);
const partial = `${target}.partial`;
fs.mkdirSync(partial, { recursive: true });

const client = await MongoClient.connect(uri, { serverSelectionTimeoutMS: 30_000 });
try {
    const db = client.db(values.db);
    const manifest = { database: values.db, taken_at: new Date().toISOString(), collections: {} };
    for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) {
        if (name.startsWith("system."))
            continue;
        const file = fs.createWriteStream(path.join(partial, `${name}.jsonl`));
        let count = 0;
        for await (const doc of db.collection(name).find().sort({ _id: 1 })) {
            if (!file.write(`${BSON.EJSON.stringify(doc, { relaxed: false })}\n`))
                await new Promise((resolve) => { file.once("drain", resolve); });
            count++;
        }
        await new Promise((resolve, reject) => { file.end((error) => { if (error) reject(error); else resolve(); }); });
        const indexes = (await db.collection(name).indexes()).filter((i) => i.name !== "_id_");
        manifest.collections[name] = { count, indexes };
    }
    fs.writeFileSync(path.join(partial, "manifest.json"), JSON.stringify(manifest, null, 2));
    // Only a finished backup gets its real name, so a half-written one is never mistaken for good.
    fs.renameSync(partial, target);
    const total = Object.values(manifest.collections).reduce((n, c) => n + c.count, 0);
    console.log(`Backed up ${String(total)} records in ${String(Object.keys(manifest.collections).length)} collections to ${target}`);
}
catch (error) {
    fs.rmSync(partial, { recursive: true, force: true });
    throw error;
}
finally {
    await client.close();
}

// Keep the newest backups only.
const keep = Math.max(1, Number(values.keep) || 30);
const old = fs.readdirSync(root).filter((n) => /^xpns-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}$/.test(n)).sort().slice(0, -keep);
for (const name of old)
    fs.rmSync(path.join(root, name), { recursive: true, force: true });
if (old.length)
    console.log(`Removed ${String(old.length)} backup(s) older than the newest ${String(keep)}.`);
