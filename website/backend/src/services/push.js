/**
 * Push alerts to browsers and phones while XPNS is closed (the Web Push standard). The signing
 * keys (VAPID) come from the environment, or are made once and kept in app_settings.
 */
import webpush from "web-push";
import { config } from "../config.js";
import { db } from "../db/database.js";

let keys = null;

export async function vapidKeys() {
    if (keys)
        return keys;
    const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY } = config();
    if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
        keys = { publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY };
        return keys;
    }
    const stored = await db().selectFrom("app_settings").select("value").where("key", "=", "vapid").executeTakeFirst();
    if (stored) {
        keys = JSON.parse(stored.value);
        return keys;
    }
    const made = webpush.generateVAPIDKeys();
    await db().insertInto("app_settings").values({ key: "vapid", value: JSON.stringify(made) }).onConflict((oc) => oc.doNothing()).execute();
    const kept = await db().selectFrom("app_settings").select("value").where("key", "=", "vapid").executeTakeFirstOrThrow();
    keys = JSON.parse(kept.value);
    return keys;
}

/** Sends one message to one subscription. Swappable in tests, where there is no push service. */
let sender = async (subscription, payload) => {
    const { publicKey, privateKey } = await vapidKeys();
    await webpush.sendNotification(subscription, payload, {
        vapidDetails: { subject: config().VAPID_SUBJECT, publicKey, privateKey },
        // A note about a bill is no use a day later; urgent so phones wake for it.
        TTL: 24 * 60 * 60,
        urgency: "high",
    });
};
export function setPushSender(fn) {
    sender = fn;
}

/** Alerts every browser or phone each person signed up, and forgets ones that have gone away. */
export async function pushTo(userIds, message) {
    if (!userIds.length)
        return;
    const subs = await db().selectFrom("push_subscriptions").selectAll().where("user_id", "in", userIds).execute();
    await Promise.all(subs.map(async (s) => {
        try {
            await sender({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(message));
        }
        catch (error) {
            const status = error && typeof error === "object" && "statusCode" in error ? error.statusCode : 0;
            if (status === 404 || status === 410)
                await db().deleteFrom("push_subscriptions").where("id", "=", s.id).execute();
        }
    }));
}
