import { findOne } from "../db/database.js";
import { HttpError } from "../lib/errors.js";
import { COOKIE_NAME, readToken } from "../lib/security.js";
function tokenFrom(req) {
    const header = req.get("authorization");
    if (header?.toLowerCase().startsWith("bearer "))
        return header.slice(7).trim();
    const cookies = req.cookies;
    return cookies?.[COOKIE_NAME] ?? null;
}
/** Every route after this needs a signed-in, active user whose session was not revoked. */
export async function requireUser(req, res, next) {
    const unauthorised = new HttpError(401, "Please sign in.");
    const token = tokenFrom(req);
    if (!token)
        throw unauthorised;
    const session = await readToken(token);
    if (!session)
        throw unauthorised;
    const user = await findOne("users", { id: session.userId });
    if (!user || !user.is_active || user.token_version !== session.version)
        throw unauthorised;
    // A first password someone else chose (or one that follows a pattern) must be replaced before
    // anything else: until then only these few calls work.
    if (user.must_change_password && !BEFORE_OWN_PASSWORD.has(`${req.method} ${req.originalUrl.split("?")[0]}`))
        throw new HttpError(403, "Choose your own password first.");
    res.locals.user = user;
    next();
}
const BEFORE_OWN_PASSWORD = new Set(["GET /api/auth/me", "POST /api/auth/password", "POST /api/auth/onboarded"]);
export function requireAdmin(_req, res, next) {
    if (res.locals.user?.role !== "admin")
        throw new HttpError(403, "Only the founder can do this.");
    next();
}
export function me(res) {
    const user = res.locals.user;
    if (!user)
        throw new HttpError(401, "Please sign in.");
    return user;
}
