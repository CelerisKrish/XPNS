/** Private receipt storage on local disk. Swap for private object storage once hosting is chosen. */
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config.js";
import { DOCX, EML, XLSX } from "./documents.js";
export const ALLOWED_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "application/pdf": ".pdf",
    [DOCX]: ".docx",
    [XLSX]: ".xlsx",
    [EML]: ".eml",
};
function root() {
    return path.join(config().resolve(config().STORAGE_DIR), "receipts");
}
export async function save(data, mime) {
    const extension = ALLOWED_TYPES[mime] ?? ".bin";
    const key = `${randomUUID().replaceAll("-", "")}${extension}`;
    await fs.mkdir(root(), { recursive: true });
    await fs.writeFile(path.join(root(), key), data, { flag: "wx" });
    return { key, sha256: createHash("sha256").update(data).digest("hex") };
}
export function pathFor(key) {
    if (!/^[a-f0-9]{32}\.(jpg|png|webp|pdf|docx|xlsx|eml)$/.test(key))
        throw new Error("Invalid storage key");
    return path.join(root(), key);
}
export async function read(key) {
    return fs.readFile(pathFor(key));
}
export async function remove(key) {
    await fs.rm(pathFor(key), { force: true });
}
