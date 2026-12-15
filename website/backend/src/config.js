import path from "node:path";
import { z } from "zod";
const bool = z
    .string()
    .optional()
    .transform((v) => v === "true" || v === "1");
const schema = z.object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(4000),
    // The company's MongoDB (e.g. mongodb+srv://user:password@cluster/...). Keep it secret: .env only.
    // Empty outside production: XPNS runs a MongoDB of its own, kept in MONGO_LOCAL_DIR.
    MONGODB_URI: z.string().default(""),
    MONGODB_DB: z.string().default("xpns"),
    MONGO_LOCAL_DIR: z.string().default("./data/mongo"),
    MONGO_LOCAL_PORT: z.coerce.number().int().positive().default(27027),
    // The old SQLite database and bill folder, read only by `npm run copy:sqlite`.
    DATABASE_FILE: z.string().default("./data/xpns.db"),
    JWT_SECRET: z.string().min(32).default("dev-only-change-me-dev-only-change-me-dev-only"),
    COOKIE_SECURE: bool,
    SESSION_HOURS: z.coerce.number().int().positive().default(12),
    ALLOWED_EMAIL_DOMAINS: z.string().default(""),
    STORAGE_DIR: z.string().default("./storage"),
    TEMPLATE_PATH: z.string().default("./templates/reimbursement-template.xlsx"),
    MAX_UPLOAD_MB: z.coerce.number().positive().default(10),
    GEMINI_ENABLED: bool,
    GEMINI_API_KEY: z.string().default(""),
    GEMINI_MODEL: z.string().default("gemini-3-flash-preview"),
    GEMINI_DAILY_LIMIT: z.coerce.number().int().nonnegative().default(200),
    // How long Gemini 3 thinks before answering. "" keeps the model's own default (measured on
    // the eval set); "low" answers about 3x sooner and is switched on once the eval shows it is
    // as accurate (run eval/run.js with GEMINI_THINKING=low).
    GEMINI_THINKING: z.enum(["", "minimal", "low", "medium", "high"]).default(""),
    FX_API_URL: z.url().default("https://api.frankfurter.dev/v1"),
    FRONTEND_DIST: z.string().default("../frontend/dist"),
    // Push alerts while XPNS is closed. Keys are made on first start and kept in the database
    // unless set here; the subject is the contact push services see (a mailto: or https: URL).
    VAPID_PUBLIC_KEY: z.string().default(""),
    VAPID_PRIVATE_KEY: z.string().default(""),
    VAPID_SUBJECT: z.string().default("https://celerisventures.ai"),
    // Alerts on the Android app go through Firebase Cloud Messaging. The Firebase service-account
    // key (a secret): its JSON in FIREBASE_SERVICE_ACCOUNT, a file at the path below, or a Render
    // Secret File named firebase-service-account.json.
    FIREBASE_SERVICE_ACCOUNT: z.string().default(""),
    FIREBASE_SERVICE_ACCOUNT_FILE: z.string().default("./firebase-service-account.json"),
});
let cached = null;
export function config() {
    if (cached)
        return cached;
    const parsed = schema.parse(process.env);
    const isProduction = parsed.NODE_ENV === "production";
    if (isProduction && parsed.JWT_SECRET.startsWith("dev-only")) {
        throw new Error("Set JWT_SECRET before running in production.");
    }
    cached = {
        ...parsed,
        isProduction,
        emailDomains: parsed.ALLOWED_EMAIL_DOMAINS.split(",")
            .map((d) => d.trim().toLowerCase())
            .filter(Boolean),
        resolve: (p) => path.resolve(process.cwd(), p),
    };
    return cached;
}
/** Tests change env between runs. */
export function resetConfig() {
    cached = null;
}
