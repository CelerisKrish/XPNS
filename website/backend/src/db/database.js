/**
 * The MongoDB connection and the few helpers every query uses.
 *
 * - With MONGODB_URI set (the company's MongoDB, e.g. Atlas), XPNS uses that database.
 * - Without it, outside production, XPNS starts a MongoDB of its own on this machine: kept in
 *   MONGO_LOCAL_DIR between runs, or (in tests) only in memory.
 *
 * Every record keeps a numeric `id` (1, 2, 3 …, from the `counters` collection), so links such as
 * /expenses/12, the Excel form and the app screens are the same as before. MongoDB's own `_id` is
 * never sent out. Bill files live in GridFS (see services/storage.js).
 */
import fs from "node:fs";
import { GridFSBucket, MongoClient } from "mongodb";
import { config } from "../config.js";

let client = null;
let database = null;
let localServer = null;
let transactions = false;
let connecting = null;

/** Every collection XPNS keeps, with its indexes. */
const INDEXES = {
    users: [[{ id: 1 }, { unique: true }], [{ email: 1 }, { unique: true }]],
    trips: [[{ id: 1 }, { unique: true }], [{ user_id: 1 }]],
    cash_advances: [[{ id: 1 }, { unique: true }], [{ user_id: 1 }], [{ trip_id: 1 }]],
    receipts: [[{ id: 1 }, { unique: true }], [{ storage_key: 1 }, { unique: true }], [{ sha256: 1 }], [{ upload_sha256: 1 }, { sparse: true }]],
    expenses: [
        [{ id: 1 }, { unique: true }],
        [{ user_id: 1, bill_date: 1 }],
        [{ status: 1 }],
        [{ trip_id: 1 }],
        [{ receipt_id: 1 }],
        [{ bill_date: 1 }],
        [{ split_group: 1 }],
    ],
    status_events: [[{ id: 1 }, { unique: true }], [{ expense_id: 1, id: 1 }]],
    notifications: [[{ id: 1 }, { unique: true }], [{ user_id: 1, id: -1 }]],
    push_subscriptions: [[{ id: 1 }, { unique: true }], [{ endpoint: 1 }, { unique: true }], [{ user_id: 1 }]],
    // Android app installs signed up for Firebase alerts: one row per phone (token).
    device_tokens: [[{ token: 1 }, { unique: true }], [{ user_id: 1 }]],
    ai_usage: [],
    app_settings: [],
    counters: [],
};
export const COLLECTIONS = Object.keys(INDEXES);

async function startLocalServer() {
    const { MongoMemoryReplSet, MongoMemoryServer } = await import("mongodb-memory-server");
    const { NODE_ENV, MONGO_LOCAL_DIR, MONGO_LOCAL_PORT } = config();
    if (NODE_ENV === "test") {
        // In memory and thrown away afterwards; a replica set, so transactions are tested too.
        localServer = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
        return localServer.getUri();
    }
    // A single local server, kept on disk so people and bills survive a restart.
    const dbPath = config().resolve(MONGO_LOCAL_DIR);
    fs.mkdirSync(dbPath, { recursive: true });
    localServer = await MongoMemoryServer.create({ instance: { port: MONGO_LOCAL_PORT, dbPath, storageEngine: "wiredTiger" } });
    console.log(`No MONGODB_URI set: using the local MongoDB in ${MONGO_LOCAL_DIR}.`);
    return localServer.getUri();
}

/** Connects once (the company's MongoDB, or a local one) and makes sure every index exists. */
export async function connect() {
    if (database)
        return database;
    connecting ??= (async () => {
        const { MONGODB_URI, MONGODB_DB, isProduction } = config();
        if (!MONGODB_URI && isProduction)
            throw new Error("Set MONGODB_URI before running in production.");
        const uri = MONGODB_URI || (await startLocalServer());
        // journal: a write is confirmed only once it is safely on disk.
        client = await MongoClient.connect(uri, { writeConcern: { w: "majority", journal: true } });
        const db = client.db(MONGODB_DB);
        const hello = await db.admin().command({ hello: 1 });
        // Transactions need a replica set (MongoDB Atlas always is one) or a sharded cluster.
        transactions = Boolean(hello.setName) || hello.msg === "isdbgrid";
        for (const [name, indexes] of Object.entries(INDEXES)) {
            for (const [keys, options] of indexes)
                await db.collection(name).createIndex(keys, options ?? {});
        }
        database = db;
        return db;
    })();
    try {
        return await connecting;
    }
    finally {
        connecting = null;
    }
}
/** Kept for the start-up code, which used to run database migrations here. */
export const migrate = connect;

/** The connected database. connect() must have run first (it does at start-up). */
export function db() {
    if (!database)
        throw new Error("The database is not connected yet.");
    return database;
}
export const col = (name) => db().collection(name);
export const bucket = () => new GridFSBucket(db(), { bucketName: "receipts" });

export async function closeDb() {
    if (client)
        await client.close();
    if (localServer)
        await localServer.stop({ doCleanup: config().NODE_ENV === "test" });
    client = null;
    database = null;
    localServer = null;
}

/** The next number for a collection's records: 1, 2, 3 … (gaps are fine). */
export async function nextId(name) {
    const row = await col("counters").findOneAndUpdate({ _id: name }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" });
    return row.seq;
}
/** Makes the next number at least `min` + 1 (after copying records that already have numbers). */
export async function raiseCounter(name, min) {
    await col("counters").updateOne({ _id: name }, { $max: { seq: min } }, { upsert: true });
}

/**
 * Runs `fn(session)` as one transaction where MongoDB supports it; elsewhere `fn(undefined)`,
 * and the caller undoes its own partial work (every caller here is written for both).
 */
export async function withTransaction(fn) {
    if (!transactions)
        return fn(undefined);
    const session = client.startSession();
    try {
        let result;
        await session.withTransaction(async () => {
            result = await fn(session);
        });
        return result;
    }
    finally {
        await session.endSession();
    }
}

// ---------- small helpers, so queries read like the old ones ----------

const projection = (fields) => (fields ? Object.fromEntries([["_id", 0], ...fields.map((f) => [f, 1])]) : { _id: 0 });
/** Every matching record, without MongoDB's _id. `sort` is like { bill_date: -1, id: -1 }. */
export function findAll(name, filter = {}, { sort, limit, fields, session } = {}) {
    let cursor = col(name).find(filter, { projection: projection(fields), session });
    if (sort)
        cursor = cursor.sort(sort);
    if (limit)
        cursor = cursor.limit(limit);
    return cursor.toArray();
}
/** The first matching record, or undefined. */
export async function findOne(name, filter, { sort, fields, session } = {}) {
    const row = await col(name).findOne(filter, { projection: projection(fields), sort, session });
    return row ?? undefined;
}
/** Inserts one record with the next id; returns it as stored (without _id). */
export async function insertOne(name, values, { session } = {}) {
    const row = { id: await nextId(name), ...values };
    await col(name).insertOne({ ...row }, { session });
    return row;
}
/** Inserts several records, each with its own next id; returns them. */
export async function insertMany(name, list, { session } = {}) {
    if (!list.length)
        return [];
    const rows = [];
    for (const values of list)
        rows.push({ id: await nextId(name), ...values });
    await col(name).insertMany(rows.map((r) => ({ ...r })), { session });
    return rows;
}
/** Sets fields on every matching record; returns how many matched. */
export async function updateMany(name, filter, set, { session } = {}) {
    return (await col(name).updateMany(filter, { $set: set }, { session })).matchedCount;
}
/** Deletes every matching record; returns how many went. */
export async function deleteMany(name, filter, { session } = {}) {
    return (await col(name).deleteMany(filter, { session })).deletedCount;
}
export function count(name, filter = {}) {
    return col(name).countDocuments(filter);
}
/** All conditions together; {} when there are none. */
export const allOf = (conditions) => (conditions.length ? { $and: conditions } : {});
/** id -> full name, for the people in `ids`. */
export async function namesOf(ids) {
    const unique = [...new Set(ids)];
    const users = unique.length ? await findAll("users", { id: { $in: unique } }, { fields: ["id", "full_name"] }) : [];
    return new Map(users.map((u) => [u.id, u.full_name]));
}
