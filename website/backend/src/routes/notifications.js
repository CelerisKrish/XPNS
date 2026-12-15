/** The bell: each person's notifications, marking them read, and push sign-up for this device. */
import express from "express";
import { z } from "zod";
import { col, count, deleteMany, findAll, nextId, updateMany } from "../db/database.js";
import { me } from "../middleware/auth.js";
import { announceData } from "../services/live.js";
import { vapidKeys } from "../services/push.js";

export const notificationsRouter = express.Router();

notificationsRouter.get("/", async (_req, res) => {
    const user = me(res);
    const items = await findAll("notifications", { user_id: user.id }, { sort: { id: -1 }, limit: 50 });
    const unread = await count("notifications", { user_id: user.id, read_at: null });
    res.json({ items, unread });
});

const readSchema = z.object({ ids: z.array(z.number().int().positive()).max(200).optional() });
notificationsRouter.post("/read", async (req, res) => {
    const user = me(res);
    const { ids } = readSchema.parse(req.body ?? {});
    await updateMany("notifications", { user_id: user.id, read_at: null, ...(ids?.length ? { id: { $in: ids } } : {}) }, { read_at: new Date().toISOString() });
    res.status(204).end();
    // The bell on this person's other screens (phone, other tabs) clears too.
    announceData("notifications", user.id);
});

notificationsRouter.get("/push-key", async (_req, res) => {
    res.json({ publicKey: (await vapidKeys()).publicKey });
});

const subscriptionSchema = z.object({
    endpoint: z.url().max(1000).refine((u) => u.startsWith("https://"), "Push addresses are https."),
    keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
});
notificationsRouter.post("/subscribe", async (req, res) => {
    const user = me(res);
    const sub = subscriptionSchema.parse(req.body);
    // The same browser signing in as someone else now alerts that person instead.
    await col("push_subscriptions").updateOne({ endpoint: sub.endpoint }, {
        $set: { user_id: user.id, p256dh: sub.keys.p256dh, auth: sub.keys.auth },
        $setOnInsert: { id: await nextId("push_subscriptions"), created_at: new Date().toISOString() },
    }, { upsert: true });
    res.status(204).end();
});

notificationsRouter.post("/unsubscribe", async (req, res) => {
    const user = me(res);
    const { endpoint } = z.object({ endpoint: z.string().max(1000) }).parse(req.body);
    await deleteMany("push_subscriptions", { user_id: user.id, endpoint });
    res.status(204).end();
});

/** The Android app signs this phone up for Firebase alerts after the person allows them. */
const deviceSchema = z.object({ token: z.string().min(20).max(4096), platform: z.enum(["android", "ios"]).default("android") });
notificationsRouter.post("/device", async (req, res) => {
    const user = me(res);
    const { token, platform } = deviceSchema.parse(req.body);
    // The same phone signing in as someone else now alerts that person instead.
    await col("device_tokens").updateOne({ token }, {
        $set: { user_id: user.id, platform, updated_at: new Date().toISOString() },
        $setOnInsert: { created_at: new Date().toISOString() },
    }, { upsert: true });
    res.status(204).end();
});

/** On sign-out: this phone stops alerting that person. */
notificationsRouter.post("/device/remove", async (req, res) => {
    const user = me(res);
    const { token } = z.object({ token: z.string().max(4096) }).parse(req.body);
    await deleteMany("device_tokens", { user_id: user.id, token });
    res.status(204).end();
});
