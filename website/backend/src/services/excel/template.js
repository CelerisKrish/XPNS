import fs from "node:fs/promises";
import { db } from "../../db/database.js";
import { Workbook } from "./xlsx.js";

/** The app_settings document that holds the company Excel template when no file is on disk (hosted servers). */
export const TEMPLATE_SETTING = "reimbursement_template";

/** True when the bytes open as a workbook. A file damaged in upload (saved as text, say) does not. */
async function opens(data) {
    if (!(data?.length > 4) || data[0] !== 0x50 || data[1] !== 0x4b)
        return false;
    try {
        await Workbook.load(data);
        return true;
    }
    catch {
        return false;
    }
}

/**
 * The company Excel template: the file at templatePath when it is there and opens,
 * otherwise the copy stored in the database. Returns null when neither exists.
 */
export async function readTemplate(templatePath) {
    try {
        const data = await fs.readFile(templatePath);
        if (await opens(data))
            return data;
    }
    catch {
        // No file here: fall through to the stored copy.
    }
    try {
        const stored = await db().collection("app_settings").findOne({ _id: TEMPLATE_SETTING });
        const data = stored?.file ? Buffer.from(stored.file.buffer ?? stored.file) : null;
        return (await opens(data)) ? data : null;
    }
    catch {
        return null;
    }
}
