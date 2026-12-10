/** Each test file gets its own temp database, storage folder and the synthetic template. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "xpns-test-"));
process.env.NODE_ENV = "test";
process.env.DATABASE_FILE = path.join(tmp, "test.db");
process.env.STORAGE_DIR = path.join(tmp, "storage");
process.env.TEMPLATE_PATH = fileURLToPath(new URL("./fixtures/template.xlsx", import.meta.url));
process.env.GEMINI_ENABLED = "false";
process.env.FRONTEND_DIST = path.join(tmp, "no-frontend");
process.env.SUBMIT_COOLDOWN_MINUTES = "0";
