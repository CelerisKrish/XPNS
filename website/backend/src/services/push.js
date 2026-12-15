/**
 * Push alerts to browsers and phones while XPNS is closed (the Web Push standard). The signing
 * keys (VAPID) come from the environment, or are made once and kept in app_settings.
 */
import webpush from "web-push";
import { config } from "../config.js";
import { col, deleteMany, findAll } from "../db/database.js";
import { sendToDevices } from "./fcm.js";

let keys = null;

export async function vapidKeys() {
    if (keys)
        return keys;
    const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY } = config();
    if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
        keys = { publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY };
        return keys;
    }
    const stored = await col("app_settings").findOne({ _id: "vapid" });
    if (stored) {
        keys = JSON.parse(stored.value);
        return keys;
    }
    const made = webpush.generateVAPIDKeys();
    // Two servers starting together keep whichever keys were saved first.
    await col("app_settings").updateOne({ _id: "vapid" }, { $setOnInsert: { value: JSON.stringify(made) } }, { upsert: true });
    const kept = await col("app_settings").findOne({ _id: "vapid" });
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

/** Alerts every browser and Android app each person signed up, and forgets ones that have gone away. */
export async function pushTo(userIds, message) {
    if (!userIds.length)
        return;
    await Promise.all([webPushTo(userIds, message), sendToDevices(userIds, message)]);
}

async function webPushTo(userIds, message) {
    const subs = await findAll("push_subscriptions", { user_id: { $in: userIds } });
    await Promise.all(subs.map(async (s) => {
        try {
            await sender({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(message));
        }
        catch (error) {
            const status = error && typeof error === "object" && "statusCode" in error ? error.statusCode : 0;
            if (status === 404 || status === 410)
                await deleteMany("push_subscriptions", { id: s.id });
        }
    }));
}
