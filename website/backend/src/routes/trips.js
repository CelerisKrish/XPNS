/** Trips (site visits) group bills; cash advances are recorded by the founder. */
import { Router } from "express";
import { z } from "zod";
import { allOf, deleteMany, findAll, findOne, insertOne, namesOf, updateMany } from "../db/database.js";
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
    const trip = await findOne("trips", { id });
    if (!trip)
        throw notFound("Trip not found.");
    ensureCanView(user, trip.user_id);
    return trip;
}
async function summaries(trips) {
    if (trips.length === 0)
        return [];
    const ids = trips.map((t) => t.id);
    const [expenses, advances, ownerName] = await Promise.all([
        findAll("expenses", { trip_id: { $in: ids } }, { fields: ["trip_id", "status", "amount_inr_paise"] }),
        findAll("cash_advances", { trip_id: { $in: ids } }, { fields: ["trip_id", "amount_paise"] }),
        namesOf(trips.map((t) => t.user_id)),
    ]);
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
    const where = [];
    if (!isAdmin(user))
        where.push({ user_id: user.id });
    if (query.user_id !== undefined)
        where.push({ user_id: targetUserId(user, query.user_id) });
    res.json(await summaries(await findAll("trips", allOf(where), { sort: { start_date: -1, id: -1 } })));
});
tripsRouter.post("/trips", async (req, res) => {
    const body = tripSchema.parse(req.body);
    const { id } = await insertOne("trips", { ...body, user_id: me(res).id, created_at: nowISO() });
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
    await updateMany("trips", { id: trip.id }, tripSchema.parse(req.body));
    res.json((await summaries([await getTrip(trip.id, me(res))]))[0]);
    announceData("trips", trip.user_id);
});
tripsRouter.delete("/trips/:id", async (req, res) => {
    const trip = await getTrip(idParam.parse(req.params.id), me(res));
    if (trip.user_id !== me(res).id)
        throw forbidden("Only the person who made this trip can delete it.");
    const bills = await findOne("expenses", { trip_id: trip.id }, { fields: ["id"] });
    const advance = await findOne("cash_advances", { trip_id: trip.id }, { fields: ["id"] });
    if (bills || advance)
        throw conflict("This trip has bills or advances. Remove them first.");
    await deleteMany("trips", { id: trip.id });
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
    const where = [];
    if (!isAdmin(user))
        where.push({ user_id: user.id });
    if (query.user_id !== undefined)
        where.push({ user_id: targetUserId(user, query.user_id) });
    if (query.trip_id !== undefined)
        where.push({ trip_id: query.trip_id });
    res.json((await findAll("cash_advances", allOf(where), { sort: { given_on: -1, id: -1 } })).map(advanceOut));
});
tripsRouter.post("/advances", requireAdmin, async (req, res) => {
    const body = advanceSchema.parse(req.body);
    const person = await findOne("users", { id: body.user_id }, { fields: ["id"] });
    if (!person)
        throw notFound("Person not found.");
    if (body.trip_id) {
        const trip = await findOne("trips", { id: body.trip_id }, { fields: ["user_id"] });
        if (trip?.user_id !== body.user_id)
            throw badRequest("That trip does not belong to this person.");
    }
    const row = await insertOne("cash_advances", {
        user_id: body.user_id,
        trip_id: body.trip_id ?? null,
        amount_paise: body.amount_inr,
        given_on: body.given_on,
        note: body.note,
        recorded_by_id: me(res).id,
        created_at: nowISO(),
    });
    res.status(201).json(advanceOut(row));
    announceData("advances", row.user_id);
});
tripsRouter.delete("/advances/:id", requireAdmin, async (req, res) => {
    const id = idParam.parse(req.params.id);
    const gone = await findOne("cash_advances", { id }, { fields: ["user_id"] });
    if (!gone || !(await deleteMany("cash_advances", { id })))
        throw notFound("Advance not found.");
    res.status(204).end();
    announceData("advances", gone.user_id);
});
