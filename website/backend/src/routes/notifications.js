/** The bell: each person's notifications, marking them read, and push sign-up for this device. */
import express from "express";
import { z } from "zod";
import { db } from "../db/database.js";
import { me } from "../middleware/auth.js";
import { announceData } from "../services/live.js";
import { vapidKeys } from "../services/push.js";

export const notificationsRouter = express.Router();

notificationsRouter.get("/", async (_req, res) => {
    const user = me(res);
    const items = await db().selectFrom("notifications").selectAll().where("user_id", "=", user.id).orderBy("id", "desc").limit(50).execute();
    const unread = await db().selectFrom("notifications").select((eb) => eb.fn.countAll().as("n")).where("user_id", "=", user.id).where("read_at", "is", null).executeTakeFirst();
    res.json({ items, unread: Number(unread?.n ?? 0) });
});

const readSchema = z.object({ ids: z.array(z.number().int().positive()).max(200).optional() });
notificationsRouter.post("/read", async (req, res) => {
    const user = me(res);
    const { ids } = readSchema.parse(req.body ?? {});
    let q = db().updateTable("notifications").set({ read_at: new Date().toISOString() }).where("user_id", "=", user.id).where("read_at", "is", null);
    if (ids?.length)
        q = q.where("id", "in", ids);
    await q.execute();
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
    await db()
        .insertInto("push_subscriptions")
        .values({ user_id: user.id, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, created_at: new Date().toISOString() })
        // The same browser signing in as someone else now alerts that person instead.
        .onConflict((oc) => oc.column("endpoint").doUpdateSet({ user_id: user.id, p256dh: sub.keys.p256dh, auth: sub.keys.auth }))
        .execute();
    res.status(204).end();
});

notificationsRouter.post("/unsubscribe", async (req, res) => {
    const user = me(res);
    const { endpoint } = z.object({ endpoint: z.string().max(1000) }).parse(req.body);
    await db().deleteFrom("push_subscriptions").where("user_id", "=", user.id).where("endpoint", "=", endpoint).execute();
    res.status(204).end();
});
