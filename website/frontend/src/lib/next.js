/**
 * Where to go after signing in. A link opened while signed out (an alert, a bookmark, a shared
 * bill) comes back to that page instead of landing on Home.
 */

/** Only a page of XPNS itself: no other site ("//evil.example"), no loop back to sign-in. */
export function safeNext(raw) {
    if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\"))
        return null;
    const path = raw.split(/[?#]/)[0] ?? "";
    if (path === "/login" || path.startsWith("/api/"))
        return null;
    return raw;
}

/** The sign-in page, remembering the page you were on (Home needs no reminder). */
export function loginUrl(location = window.location) {
    const here = `${location.pathname}${location.search ?? ""}`;
    return safeNext(here) && location.pathname !== "/" ? `/login?next=${encodeURIComponent(here)}` : "/login";
}

/** The page to open once signed in: the remembered one if this person may see it, else their home. */
export function afterSignIn(user, raw) {
    const home = user.role === "admin" ? "/admin" : "/";
    const next = safeNext(raw);
    if (!next)
        return home;
    if (next.startsWith("/admin") && user.role !== "admin")
        return "/";
    return next;
}
