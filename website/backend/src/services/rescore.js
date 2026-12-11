/**
 * When the fake-bill checks improve, bills already uploaded are judged again, once, in the
 * background after the server starts: one at a time, so the server stays quick meanwhile.
 */
import { db } from "../db/database.js";
import { ASSESSMENT_VERSION, assessFile } from "./authenticity.js";
import * as storage from "./storage.js";

export async function rescoreOldBills() {
    const receipts = await db().selectFrom("receipts").select(["id", "storage_key", "mime", "authenticity"]).execute();
    let done = 0;
    for (const r of receipts) {
        let version;
        try {
            version = r.authenticity ? Number(JSON.parse(r.authenticity).version ?? 1) : 0;
        }
        catch {
            version = 0;
        }
        if (version >= ASSESSMENT_VERSION)
            continue;
        const data = await storage.read(r.storage_key).catch(() => null);
        if (!data)
            continue;
        const value = await assessFile(data, { data, mime: r.mime }).catch(() => null);
        if (!value)
            continue;
        await db().updateTable("receipts").set({ authenticity: JSON.stringify(value) }).where("id", "=", r.id).execute().catch(() => undefined);
        done++;
    }
    return done;
}
