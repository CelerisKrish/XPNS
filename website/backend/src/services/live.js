/**
 * Live sync: every signed-in screen keeps one open event stream (Server-Sent Events), and each
 * change to a bill is pushed at once to the people allowed to see it: the person who owns it and
 * every founder. Drafts stay private to their owner. Nothing is stored here; a screen that was
 * offline reloads its lists when it reconnects, so it never misses a change.
 */
import { findAll, findOne, namesOf } from "../db/database.js";
/** Adds each bill's owner's name, as the old join did. */
export async function withNames(rows) {
    const names = await namesOf(rows.map((r) => r.user_id));
    return rows.map((r) => ({ ...r, full_name: names.get(r.user_id) ?? "" }));
}

// A screen that hears nothing for a little over two heartbeats treats its connection as dead and
// reconnects, so a connection that died silently is replaced within seconds.
export const HEARTBEAT_MS = 5_000;
// How often an open stream re-checks that its person may still sign in.
const ACCESS_CHECK_MS = 30_000;
const clients = new Set();

const send = (client, event, data) => {
    client.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
};

/** Opens the stream for a signed-in user and keeps it until the screen closes or the session ends. */
export function subscribe(req, res, user) {
    res.status(200).set({
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        // Tells a reverse proxy (nginx) not to hold the stream back.
        "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    // Reconnect quickly after a dropped connection.
    res.write("retry: 1000\n\n");
    const client = { res, userId: user.id, isAdmin: user.role === "admin", version: user.token_version };
    clients.add(client);
    send(client, "ready", { at: new Date().toISOString(), heartbeat_ms: HEARTBEAT_MS });
    const heartbeat = setInterval(() => {
        send(client, "ping", { at: new Date().toISOString() });
    }, HEARTBEAT_MS);
    const accessCheck = setInterval(() => {
        void (async () => {
            // A deactivated person, or one whose password was reset, loses the stream too.
            const now = await findOne("users", { id: user.id }, { fields: ["is_active", "token_version", "role"] });
            if (!now || !now.is_active || now.token_version !== client.version) {
                res.end();
                return;
            }
            client.isAdmin = now.role === "admin";
        })().catch(() => { res.end(); });
    }, ACCESS_CHECK_MS);
    const drop = () => {
        clearInterval(heartbeat);
        clearInterval(accessCheck);
        clients.delete(client);
    };
    req.on("close", drop);
    res.on("close", drop);
}

/**
 * Tells everyone who can see these bills that they changed.
 * kind: created | updated | submitted | deleted | approved | sent_back | rejected | reopened | paid
 */
export async function announce(kind, expenseIds, actor, known = null) {
    if (!clients.size || !expenseIds.length)
        return;
    const rows = known ?? await withNames(await findAll("expenses", { id: { $in: expenseIds } }, { fields: ["id", "user_id", "status", "paid_to", "amount_inr_paise"] }));
    const first = rows[0];
    if (!first)
        return;
    const event = {
        kind,
        ids: rows.map((r) => r.id),
        owner_id: first.user_id,
        owner_name: first.full_name,
        actor_id: actor.id,
        actor_name: actor.full_name,
        status: first.status,
        paid_to: first.paid_to,
        amount_inr: (rows.reduce((sum, r) => sum + r.amount_inr_paise, 0) / 100).toFixed(2),
        // When the change was made, by the server clock.
        at: new Date().toISOString(),
    };
    const ownerOnly = first.status === "draft" || kind === "deleted";
    for (const client of clients) {
        if (client.userId === event.owner_id || (client.isAdmin && !ownerOnly))
            send(client, "change", event);
    }
}

/**
 * Tells screens that data other than a bill changed, so they reload it:
 * scope trips | advances | people go to the person concerned and every founder;
 * scope notifications (marked read) goes to that person's other screens only.
 */
export function announceData(scope, ownerId) {
    const data = { scope, at: new Date().toISOString() };
    for (const client of clients) {
        if (client.userId === ownerId || (client.isAdmin && scope !== "notifications"))
            send(client, "sync", data);
    }
}

/**
 * Closes every open stream of this person, so their screens reconnect under their new role, or
 * stop, if they were deactivated or their password was reset. Waiting for the 30-second check
 * would let a demoted founder keep seeing everyone's bills for that long.
 */
export function endStreams(userId) {
    for (const client of clients) {
        if (client.userId === userId)
            client.res.end();
    }
}

/** Sends an event to every open screen of these people. */
export function sendTo(userIds, event, data) {
    for (const client of clients) {
        if (userIds.includes(client.userId))
            send(client, event, data);
    }
}

/** Ends every open stream, so the server can shut down or restart without waiting for them. */
export function closeLive() {
    for (const client of clients)
        client.res.end();
    clients.clear();
}

export const liveClients = () => clients.size;
