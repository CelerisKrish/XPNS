/** Sign in with the email and password the founder issued. There is no sign-up. */
import { Router } from "express";
import { config } from "../config.js";
import { db } from "../db/database.js";
import { HttpError, badRequest } from "../lib/errors.js";
import { COOKIE_NAME, createToken, hashPassword, verifyPassword } from "../lib/security.js";
import { nowISO } from "../lib/dates.js";
import { minorToString } from "../lib/money.js";
import { me, requireUser } from "../middleware/auth.js";
import { loginSchema, passwordChangeSchema } from "../schemas.js";
export const authRouter = Router();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const failures = new Map();
let dummyHash = null;
export function resetLoginThrottle() {
    failures.clear();
}
function throttleKey(req, email) {
    return `${req.ip ?? "unknown"}|${email}`;
}
function tooMany(key) {
    const cutoff = Date.now() - WINDOW_MS;
    const recent = (failures.get(key) ?? []).filter((t) => t > cutoff);
    failures.set(key, recent);
    return recent.length >= MAX_ATTEMPTS;
}
export function publicUser(user) {
    return {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        designation: user.designation,
        reporting_manager: user.reporting_manager,
        role: user.role,
        is_active: Boolean(user.is_active),
        created_at: user.created_at,
        onboarded: user.onboarded_at !== null,
        monthly_budget_inr: minorToString(user.monthly_budget_paise ?? 0),
    };
}
export function setSessionCookie(res, token) {
    res.cookie(COOKIE_NAME, token, {
        httpOnly: true,
        secure: config().COOKIE_SECURE,
        sameSite: "lax",
        maxAge: config().SESSION_HOURS * 3600 * 1000,
        path: "/",
    });
}
authRouter.post("/login", async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const key = throttleKey(req, email);
    if (tooMany(key))
        throw new HttpError(429, "Too many attempts. Please wait 15 minutes.");
    const user = await db().selectFrom("users").selectAll().where("email", "=", email).executeTakeFirst();
    // Hash even when the email is unknown, so timing does not reveal which emails exist.
    dummyHash ??= hashPassword("timing-equaliser-not-a-real-password");
    const valid = await verifyPassword(password, user?.password_hash ?? (await dummyHash));
    if (!user || !valid || !user.is_active) {
        failures.set(key, [...(failures.get(key) ?? []), Date.now()]);
        throw new HttpError(401, "Email or password is incorrect.");
    }
    failures.delete(key);
    const token = await createToken(user.id, user.token_version);
    setSessionCookie(res, token);
    res.json({ user: publicUser(user), token });
});
authRouter.post("/logout", (_req, res) => {
    res.clearCookie(COOKIE_NAME, { path: "/" });
    res.status(204).end();
});
authRouter.get("/me", requireUser, (_req, res) => {
    res.json(publicUser(me(res)));
});
authRouter.post("/password", requireUser, async (req, res) => {
    const user = me(res);
    const body = passwordChangeSchema.parse(req.body);
    if (!(await verifyPassword(body.current_password, user.password_hash)))
        throw badRequest("Your current password is incorrect.");
    const version = user.token_version + 1;
    await db()
        .updateTable("users")
        .set({ password_hash: await hashPassword(body.new_password), token_version: version })
        .where("id", "=", user.id)
        .execute();
    setSessionCookie(res, await createToken(user.id, version));
    res.status(204).end();
});
/** The person finished (or skipped) the first-run welcome. */
authRouter.post("/onboarded", requireUser, async (_req, res) => {
    await db().updateTable("users").set({ onboarded_at: nowISO() }).where("id", "=", me(res).id).execute();
    res.status(204).end();
});
