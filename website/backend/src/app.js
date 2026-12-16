/** Express application: JSON API under /api, plus the built React app in production. */
import fs from "node:fs";
import path from "node:path";
import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import { config } from "./config.js";
import { me, requireUser } from "./middleware/auth.js";
import { errorHandler } from "./middleware/errors.js";
import { sameOrigin } from "./middleware/same-origin.js";
import { authRouter } from "./routes/auth.js";
import { expensesRouter } from "./routes/expenses.js";
import { exportsRouter } from "./routes/exports.js";
import { notificationsRouter } from "./routes/notifications.js";
import { tripsRouter } from "./routes/trips.js";
import { usersRouter } from "./routes/users.js";
import { subscribe } from "./services/live.js";
/** Removes bill_authenticity from an expense, a list of them, or { expenses: [...] }. */
function withoutRisk(body) {
    const strip = (value) => {
        if (Array.isArray(value))
            return value.map(strip);
        if (value && typeof value === "object" && "bill_authenticity" in value) {
            const { bill_authenticity: _hidden, ...rest } = value;
            return rest;
        }
        return value;
    };
    if (body && typeof body === "object" && !Array.isArray(body) && Array.isArray(body.expenses))
        return { ...body, expenses: strip(body.expenses) };
    return strip(body);
}
export function createApp() {
    const app = express();
    app.disable("x-powered-by");
    // Hosted (Render and similar), one proxy sits in front: trust it, so each person's own IP is
    // seen (login throttling counts per IP). Locally only a proxy on this machine is trusted.
    app.set("trust proxy", config().isProduction ? 1 : "loopback");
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
                // Only when served over https (COOKIE_SECURE). Over plain http on the office Wi-Fi
                // (a phone, or the Android app) it would send every script to https and leave a blank page.
                "upgrade-insecure-requests": config().COOKIE_SECURE ? [] : null,
            },
        },
        strictTransportSecurity: config().COOKIE_SECURE,
        crossOriginEmbedderPolicy: false,
    }));
    app.use(cookieParser());
    app.use(express.json({ limit: "256kb" }));
    const api = express.Router();
    api.use(sameOrigin);
    api.get("/health", (_req, res) => {
        // The Android app's offline page (served from the phone, not this site) asks this while the
        // server wakes up, so any origin may read it. It says nothing but "up".
        res.set("Access-Control-Allow-Origin", "*");
        res.set("Cross-Origin-Resource-Policy", "cross-origin");
        res.set("Cache-Control", "no-store");
        res.json({ ok: true });
    });
    // The fake-bill risk score is for the founder only: an employee never sees how their bill scored.
    api.use((_req, res, next) => {
        const json = res.json.bind(res);
        res.json = (body) => {
            const safe = res.locals.user?.role === "admin" ? body : withoutRisk(body);
            // A download people open themselves (res.locals.readable) is indented, one field per line.
            if (!res.locals.readable)
                return json(safe);
            res.type("application/json; charset=utf-8");
            return res.send(`${JSON.stringify(safe, null, 2)}\n`);
        };
        next();
    });
    api.use("/auth", authRouter);
    // Live sync: one open stream per signed-in screen (see services/live.js).
    api.get("/events", requireUser, (req, res) => {
        subscribe(req, res, me(res));
    });
    api.use("/users", requireUser, usersRouter);
    api.use("/notifications", requireUser, notificationsRouter);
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
        // The page to share for installing the Android app (its link preview shows the XPNS logo).
        const downloadPage = path.join(dist, "download.html");
        app.get(["/download", "/download/"], (_req, res) => {
            res.set("Cache-Control", "no-cache");
            res.sendFile(downloadPage);
        });
        // Page routes get the app; a missing file (anything with an extension) stays a 404.
        app.get(/^(?!\/api\/)(?!.*\.[A-Za-z0-9]+$).*/, (_req, res) => {
            res.set("Cache-Control", "no-cache");
            res.sendFile(index);
        });
    }
    app.use(errorHandler);
    return app;
}
