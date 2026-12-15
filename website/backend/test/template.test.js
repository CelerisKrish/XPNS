import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "../src/db/database.js";
import { readTemplate, TEMPLATE_SETTING } from "../src/services/excel/template.js";
import { resetDb } from "./helpers.js";

beforeAll(resetDb);
/** The synthetic template the other tests use (the company one is never committed). */
const real = process.env.TEMPLATE_PATH;
const tmp = (name) => path.join(os.tmpdir(), `xpns-${process.pid}-${name}`);

describe("readTemplate", () => {
    afterEach(() => db().collection("app_settings").deleteOne({ _id: TEMPLATE_SETTING }));

    it("uses the file when it opens", async () => {
        expect((await readTemplate(real))?.equals(await fs.readFile(real))).toBe(true);
    });

    it("falls back to the stored copy when the file is missing", async () => {
        const bytes = await fs.readFile(real);
        await db().collection("app_settings").insertOne({ _id: TEMPLATE_SETTING, file: bytes });
        expect((await readTemplate(tmp("missing.xlsx")))?.equals(bytes)).toBe(true);
    });

    it("falls back to the stored copy when the file was damaged in upload", async () => {
        const bytes = await fs.readFile(real);
        const damaged = tmp("damaged.xlsx");
        await fs.writeFile(damaged, Buffer.from(bytes.toString("latin1").replace(/[\x80-\xff]/g, "?"), "latin1"));
        await db().collection("app_settings").insertOne({ _id: TEMPLATE_SETTING, file: bytes });
        expect((await readTemplate(damaged))?.equals(bytes)).toBe(true);
        await fs.rm(damaged, { force: true });
    });

    it("returns null when there is no usable template anywhere", async () => {
        expect(await readTemplate(tmp("missing.xlsx"))).toBeNull();
    });
});
