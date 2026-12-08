/** Private receipt storage on local disk. Swap for private object storage once hosting is chosen. */
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import { config } from "../config.js";

export const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "application/pdf": ".pdf",
};

/** The file's first bytes must match its declared type. */
export function sniffMatches(mime: string, data: Buffer): boolean {
  const starts = (bytes: number[]) => bytes.every((b, i) => data[i] === b);
  switch (mime) {
    case "image/jpeg":
      return starts([0xff, 0xd8, 0xff]);
    case "image/png":
      return starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "image/webp":
      return data.subarray(0, 4).toString("latin1") === "RIFF" && data.subarray(8, 12).toString("latin1") === "WEBP";
    case "application/pdf":
      return data.subarray(0, 4).toString("latin1") === "%PDF";
    default:
      return false;
  }
}

function root(): string {
  return path.join(config().resolve(config().STORAGE_DIR), "receipts");
}

export async function save(data: Buffer, mime: string): Promise<{ key: string; sha256: string }> {
  const extension = ALLOWED_TYPES[mime] ?? ".bin";
  const key = `${randomUUID().replaceAll("-", "")}${extension}`;
  await fs.mkdir(root(), { recursive: true });
  await fs.writeFile(path.join(root(), key), data, { flag: "wx" });
  return { key, sha256: createHash("sha256").update(data).digest("hex") };
}

export function pathFor(key: string): string {
  if (!/^[a-f0-9]{32}\.(jpg|png|webp|pdf)$/.test(key)) throw new Error("Invalid storage key");
  return path.join(root(), key);
}

export async function read(key: string): Promise<Buffer> {
  return fs.readFile(pathFor(key));
}

export async function remove(key: string): Promise<void> {
  await fs.rm(pathFor(key), { force: true });
}
