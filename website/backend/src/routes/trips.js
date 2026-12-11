/** Trips (site visits) group bills; cash advances are recorded by the founder. */
import { Router } from "express";
import { z } from "zod";
import { db } from "../db/database.js";
import { nowISO } from "../lib/dates.js";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors.js";
import { minorToString } from "../lib/money.js";
import { me, requireAdmin } from "../middleware/auth.js";
import { advanceSchema, tripSchema } from "../schemas.js";
import { ensureCanView, isAdmin, targetUserId } from "../services/access.js";
import { announceData } from "../services/live.js";
export const tripsRouter = Router();
const idParam = z.coerce.number().int().positive();
const listQuery = z.object({ user_id: idParam.optional(), trip_id: idParam.optional() });
async function getTrip(id, user) {
    const trip = await db().selectFrom("trips").selectAll().where("id", "=", id).executeTakeFirst();
    if (!trip)
        throw notFound("Trip not found.");
    ensureCanView(user, trip.user_id);
    return trip;
}
async function summaries(trips) {
    if (trips.length === 0)
        return [];
    const ids = trips.map((t) => t.id);
    const [expenses, advances, owners] = await Promise.all([
        db()
            .selectFrom("expenses")
            .select(["trip_id", "status", "amount_inr_paise"])
            .where("trip_id", "in", ids)
            .execute(),
        db().selectFrom("cash_advances").select(["trip_id", "amount_paise"]).where("trip_id", "in", ids).execute(),
        db()
            .selectFrom("users")
            .select(["id", "full_name"])
            .where("id", "in", [...new Set(trips.map((t) => t.user_id))])
            .execute(),
    ]);
    const ownerName = new Map(owners.map((o) => [o.id, o.full_name]));
    return trips.map((t) => {
        const mine = expenses.filter((e) => e.trip_id === t.id);
        const live = mine.filter((e) => e.status !== "rejected");
        return {
            ...t,
            expense_count: mine.length,
            total_inr: minorToString(live.reduce((s, e) => s + e.amount_inr_paise, 0)),
            advance_inr: minorToString(advances.filter((a) => a.trip_id === t.id).reduce((s, a) => s + a.amount_paise, 0)),
            owner_name: ownerName.get(t.user_id) ?? "",
        };
    });
}
tripsRouter.get("/trips", async (req, res) => {
    const user = me(res);
    const query = listQuery.parse(req.query);
    let q = db().selectFrom("trips").selectAll().orderBy("start_date", "desc").orderBy("id", "desc");
    if (!isAdmin(user))
        q = q.where("user_id", "=", user.id);
    if (query.user_id !== undefined)
        q = q.where("user_id", "=", targetUserId(user, query.user_id));
    res.json(await summaries(await q.execute()));
});
tripsRouter.post("/trips", async (req, res) => {
    const body = tripSchema.parse(req.body);
    const { id } = await db()
        .insertInto("trips")
        .values({ ...body, user_id: me(res).id, created_at: nowISO() })
        .returning("id")
        .executeTakeFirstOrThrow();
    res.status(201).json((await summaries([await getTrip(id, me(res))]))[0]);
    announceData("trips", me(res).id);
});
tripsRouter.get("/trips/:id", async (req, res) => {
    res.json((await summaries([await getTrip(idParam.parse(req.params.id), me(res))]))[0]);
});
tripsRouter.put("/trips/:id", async (req, res) => {
    const trip = await getTrip(idParam.parse(req.params.id), me(res));
    if (trip.user_id !== me(res).id)
        throw forbidden("Only the person who made this trip can edit it.");
    await db().updateTable("trips").set(tripSchema.parse(req.body)).where("id", "=", trip.id).execute();
    res.json((await summaries([await getTrip(trip.id, me(res))]))[0]);
    announceData("trips", trip.user_id);
});
tripsRouter.delete("/trips/:id", async (req, res) => {
    const trip = await getTrip(idParam.parse(req.params.id), me(res));
    if (trip.user_id !== me(res).id)
        throw forbidden("Only the person who made this trip can delete it.");
    const bills = await db().selectFrom("expenses").select("id").where("trip_id", "=", trip.id).executeTakeFirst();
    const advance = await db().selectFrom("cash_advances").select("id").where("trip_id", "=", trip.id).executeTakeFirst();
    if (bills || advance)
        throw conflict("This trip has bills or advances. Remove them first.");
    await db().deleteFrom("trips").where("id", "=", trip.id).execute();
    res.status(204).end();
    announceData("trips", trip.user_id);
});
const advanceOut = (a) => ({
    id: a.id,
    user_id: a.user_id,
    trip_id: a.trip_id,
    amount_inr: minorToString(a.amount_paise),
    given_on: a.given_on,
    note: a.note,
});
tripsRouter.get("/advances", async (req, res) => {
    const user = me(res);
    const query = listQuery.parse(req.query);
    let q = db().selectFrom("cash_advances").selectAll().orderBy("given_on", "desc");
    if (!isAdmin(user))
        q = q.where("user_id", "=", user.id);
    if (query.user_id !== undefined)
        q = q.where("user_id", "=", targetUserId(user, query.user_id));
    if (query.trip_id !== undefined)
        q = q.where("trip_id", "=", query.trip_id);
    res.json((await q.execute()).map(advanceOut));
});
tripsRouter.post("/advances", requireAdmin, async (req, res) => {
    const body = advanceSchema.parse(req.body);
    const person = await db().selectFrom("users").select("id").where("id", "=", body.user_id).executeTakeFirst();
    if (!person)
        throw notFound("Person not found.");
    if (body.trip_id) {
        const trip = await db().selectFrom("trips").select("user_id").where("id", "=", body.trip_id).executeTakeFirst();
        if (trip?.user_id !== body.user_id)
            throw badRequest("That trip does not belong to this person.");
    }
    const row = await db()
        .insertInto("cash_advances")
        .values({
        user_id: body.user_id,
        trip_id: body.trip_id ?? null,
        amount_paise: body.amount_inr,
        given_on: body.given_on,
        note: body.note,
        recorded_by_id: me(res).id,
        created_at: nowISO(),
    })
        .returningAll()
        .executeTakeFirstOrThrow();
    res.status(201).json(advanceOut(row));
    announceData("advances", row.user_id);
});
tripsRouter.delete("/advances/:id", requireAdmin, async (req, res) => {
    const gone = await db().deleteFrom("cash_advances").where("id", "=", idParam.parse(req.params.id)).returning("user_id").executeTakeFirst();
    if (!gone)
        throw notFound("Advance not found.");
    res.status(204).end();
    announceData("advances", gone.user_id);
});
