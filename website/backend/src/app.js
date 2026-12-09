/** Express application: JSON API under /api, plus the built React app in production. */
import fs from "node:fs";
import path from "node:path";
import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import { config } from "./config.js";
import { requireUser } from "./middleware/auth.js";
import { errorHandler } from "./middleware/errors.js";
import { sameOrigin } from "./middleware/same-origin.js";
import { authRouter } from "./routes/auth.js";
import { expensesRouter } from "./routes/expenses.js";
import { exportsRouter } from "./routes/exports.js";
import { tripsRouter } from "./routes/trips.js";
import { usersRouter } from "./routes/users.js";
export function createApp() {
    const app = express();
    app.disable("x-powered-by");
    app.set("trust proxy", "loopback");
    app.use(helmet({
        contentSecurityPolicy: {
            directives: {
                "default-src": ["'self'"],
                "img-src": ["'self'", "blob:", "data:"],
                "worker-src": ["'self'", "blob:"],
                // tesseract.js loads its language data from jsDelivr and its wasm core from a data: URL.
                "connect-src": ["'self'", "data:", "https://cdn.jsdelivr.net", "https://tessdata.projectnaptha.com"],
                "script-src": ["'self'", "'wasm-unsafe-eval'", "https://cdn.jsdelivr.net"],
                "frame-src": ["'self'", "blob:"],
                "object-src": ["'self'", "blob:"],
            },
        },
        crossOriginEmbedderPolicy: false,
    }));
    app.use(cookieParser());
    app.use(express.json({ limit: "256kb" }));
    const api = express.Router();
    api.use(sameOrigin);
    api.get("/health", (_req, res) => {
        res.json({ ok: true });
    });
    api.use("/auth", authRouter);
    api.use("/users", requireUser, usersRouter);
    api.use("/exports", requireUser, exportsRouter);
    api.use(requireUser, tripsRouter);
    api.use(requireUser, expensesRouter);
    api.use((_req, res) => {
        res.status(404).json({ detail: "Not found." });
    });
    app.use("/api", api);
    const dist = config().resolve(config().FRONTEND_DIST);
    const index = path.join(dist, "index.html");
    if (fs.existsSync(index)) {
        app.use(express.static(dist, { index: false, maxAge: "1h" }));
        // Page routes get the app; a missing file (anything with an extension) stays a 404.
        app.get(/^(?!\/api\/)(?!.*\.[A-Za-z0-9]+$).*/, (_req, res) => {
            res.set("Cache-Control", "no-cache");
            res.sendFile(index);
        });
    }
    app.use(errorHandler);
    return app;
}
