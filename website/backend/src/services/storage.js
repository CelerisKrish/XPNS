/**
 * Private bill-file storage in MongoDB GridFS (the "receipts" bucket), so files live in the same
 * database as everything else. Each file is found by its key: a random name such as
 * "3f9c…e1.jpg"; the receipts collection keeps the key, type, size and SHA-256.
 */
import { createHash, randomUUID } from "node:crypto";
import { bucket } from "../db/database.js";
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
function checkKey(key) {
    if (!/^[a-f0-9]{32}\.(jpg|png|webp|pdf|docx|xlsx|eml)$/.test(key))
        throw new Error("Invalid storage key");
    return key;
}
function write(key, data, mime) {
    return new Promise((resolve, reject) => {
        const stream = bucket().openUploadStream(key, { metadata: { mime } });
        stream.once("finish", resolve);
        stream.once("error", reject);
        stream.end(data);
    });
}
export async function save(data, mime) {
    const extension = ALLOWED_TYPES[mime] ?? ".bin";
    const key = `${randomUUID().replaceAll("-", "")}${extension}`;
    await write(key, data, mime);
    return { key, sha256: createHash("sha256").update(data).digest("hex") };
}
export async function read(key) {
    const chunks = [];
    for await (const chunk of bucket().openDownloadStreamByName(checkKey(key)))
        chunks.push(chunk);
    return Buffer.concat(chunks);
}
export async function remove(key) {
    for (const file of await bucket().find({ filename: checkKey(key) }).toArray())
        await bucket().delete(file._id);
}
/**
 * Puts different bytes under an existing key. Only for copying old files in, and for the test
 * that proves a file changed after upload is caught; the app itself never rewrites a bill.
 */
export async function replace(key, data, mime = "application/octet-stream") {
    await remove(key);
    await write(checkKey(key), data, mime);
}
