/** Excel and JSON downloads. Employees get their own; the founder can get anyone's. */
import { Router } from "express";
import { config } from "../config.js";
import { db } from "../db/database.js";
import { MONTH_ABBR, monthRange, nowISO } from "../lib/dates.js";
import { HttpError, notFound } from "../lib/errors.js";
import { minorToString } from "../lib/money.js";
import { me } from "../middleware/auth.js";
import { expenseFilterSchema, yearQuery } from "../schemas.js";
import { isAdmin, targetUserId } from "../services/access.js";
import { CapacityError, TemplateError, buildWorkbook } from "../services/excel/build.js";
import { IN_EXCEL, toBillLines, toOut } from "../services/expense-view.js";
export const exportsRouter = Router();
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const filenamePart = (text) => text.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "employee";
exportsRouter.get("/excel", async (req, res) => {
    const user = me(res);
    const { year, user_id } = yearQuery.parse(req.query);
    const owner = await db().selectFrom("users").selectAll().where("id", "=", targetUserId(user, user_id)).executeTakeFirst();
    if (!owner)
        throw notFound("Person not found.");
    const rows = await db()
        .selectFrom("expenses")
        .selectAll()
        .where("user_id", "=", owner.id)
        .where("status", "in", [...IN_EXCEL])
        .where("bill_date", ">=", `${year}-01-01`)
        .where("bill_date", "<=", `${year}-12-31`)
        .execute();
    const advances = new Map();
    for (const a of await db()
        .selectFrom("cash_advances")
        .select(["given_on", "amount_paise"])
        .where("user_id", "=", owner.id)
        .where("given_on", ">=", `${year}-01-01`)
        .where("given_on", "<=", `${year}-12-31`)
        .execute()) {
        const month = Number(a.given_on.slice(5, 7));
        advances.set(month, (advances.get(month) ?? 0) + a.amount_paise);
    }
    try {
        const result = await buildWorkbook(config().resolve(config().TEMPLATE_PATH), year, { fullName: owner.full_name, designation: owner.designation, reportingManager: owner.reporting_manager }, await toBillLines(rows), advances);
        res.set({
            "Content-Type": XLSX,
            "Content-Disposition": `attachment; filename="Reimbursement-${filenamePart(owner.full_name)}-${year}.xlsx"`,
            "Cache-Control": "private, no-store",
            "X-XPNS-Warnings": result.warnings.join(" | ").slice(0, 1000),
        });
        res.send(result.content);
    }
    catch (err) {
        if (err instanceof TemplateError)
            throw new HttpError(500, err.message);
        if (err instanceof CapacityError)
            throw new HttpError(409, err.message);
        throw err;
    }
});
exportsRouter.get("/json", async (req, res) => {
    const user = me(res);
    const f = expenseFilterSchema.parse(req.query);
    let q = db().selectFrom("expenses").selectAll();
    if (!isAdmin(user) || f.user_id !== undefined)
        q = q.where("user_id", "=", targetUserId(user, f.user_id));
    else
        q = q.where((eb) => eb.or([eb("status", "!=", "draft"), eb("user_id", "=", user.id)]));
    if (f.year)
        q = q.where("bill_date", ">=", `${f.year}-01-01`).where("bill_date", "<=", `${f.year}-12-31`);
    if (f.month) {
        const { from, to } = monthRange(Number(f.month.slice(0, 4)), Number(f.month.slice(5, 7)));
        q = q.where("bill_date", ">=", from).where("bill_date", "<=", to);
    }
    if (f.date_from)
        q = q.where("bill_date", ">=", f.date_from);
    if (f.date_to)
        q = q.where("bill_date", "<=", f.date_to);
    if (f.status)
        q = q.where("status", "=", f.status);
    if (f.trip_id)
        q = q.where("trip_id", "=", f.trip_id);
    const rows = await q.orderBy("bill_date").orderBy("id").execute();
    const label = f.month
        ? `${MONTH_ABBR[Number(f.month.slice(5, 7)) - 1] ?? ""}-${f.month.slice(0, 4)}`
        : f.year
            ? String(f.year)
            : "all";
    res.set({
        "Content-Disposition": `attachment; filename="XPNS-expenses-${label}.json"`,
        "Cache-Control": "private, no-store",
    });
    res.json({
        generated_at: nowISO(),
        generated_by: user.email,
        filters: { ...f },
        count: rows.length,
        total_inr: minorToString(rows.reduce((s, r) => s + r.amount_inr_paise, 0)),
        expenses: await toOut(rows),
    });
});
