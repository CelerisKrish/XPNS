/** Excel and JSON downloads. Employees get their own; the founder can get anyone's. */
import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { db } from "../db/database.js";
import { MONTH_ABBR, monthRange, nowISO } from "../lib/dates.js";
import { HttpError, notFound } from "../lib/errors.js";
import { minorToString } from "../lib/money.js";
import { me, requireAdmin } from "../middleware/auth.js";
import { expenseFilterSchema, yearQuery } from "../schemas.js";
import { isAdmin, targetUserId } from "../services/access.js";
import { CATEGORY_HEADERS } from "../categories.js";
import { gstinIsValid } from "../services/checks.js";
import { CapacityError, TemplateError, buildWorkbook, formRows } from "../services/excel/build.js";
import { IN_EXCEL, toBillLines, toOut } from "../services/expense-view.js";
import { rowsForMonth } from "../services/excel/rows.js";
import { buildProofPdf } from "../services/proof-pdf.js";
import { loadHistory, loadProofs } from "../services/proof-pack.js";
export const exportsRouter = Router();
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const filenamePart = (text) => text.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "employee";
/** A year's claim, or one month of it (month: YYYY-MM, its year implied). */
const claimQuery = z
    .object({
    year: z.coerce.number().int().min(2000).max(2100).optional(),
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
    user_id: yearQuery.shape.user_id,
})
    .refine((q) => q.year !== undefined || q.month !== undefined, "Choose a year or a month.")
    .refine((q) => !q.year || !q.month || Number(q.month.slice(0, 4)) === q.year, "The month must be in that year.");
/** One person's approved and paid bills for a year (or one month), with everything shown as proof. */
async function loadClaim(user, query) {
    const parsed = claimQuery.parse(query);
    const month = parsed.month ? Number(parsed.month.slice(5, 7)) : null;
    const year = parsed.year ?? Number(parsed.month.slice(0, 4));
    const user_id = parsed.user_id;
    const { from, to } = month ? monthRange(year, month) : { from: `${year}-01-01`, to: `${year}-12-31` };
    const owner = await db().selectFrom("users").selectAll().where("id", "=", targetUserId(user, user_id)).executeTakeFirst();
    if (!owner)
        throw notFound("Person not found.");
    const rows = await db()
        .selectFrom("expenses")
        .selectAll()
        .where("user_id", "=", owner.id)
        .where("status", "in", [...IN_EXCEL])
        .where("bill_date", ">=", from)
        .where("bill_date", "<=", to)
        .execute();
    const advances = new Map();
    for (const a of await db()
        .selectFrom("cash_advances")
        .select(["given_on", "amount_paise"])
        .where("user_id", "=", owner.id)
        .where("given_on", ">=", from)
        .where("given_on", "<=", to)
        .execute()) {
        const month = Number(a.given_on.slice(5, 7));
        advances.set(month, (advances.get(month) ?? 0) + a.amount_paise);
    }
    // Every bill goes into the downloads as proof, as it was uploaded, with who approved it.
    const proofs = await loadProofs(rows, { withRisk: isAdmin(user) });
    const history = await loadHistory(rows.map((r) => r.id));
    // Names the download: "2026" or "Mar-2026".
    const period = month ? `${MONTH_ABBR[month - 1] ?? ""}-${String(year)}` : String(year);
    return { year, month, period, owner, rows, advances, proofs, history };
}
exportsRouter.get("/excel", async (req, res) => {
    const { year, period, owner, rows, advances, proofs, history } = await loadClaim(me(res), req.query);
    try {
        const result = await buildWorkbook(config().resolve(config().TEMPLATE_PATH), year, { fullName: owner.full_name, designation: owner.designation, reportingManager: owner.reporting_manager }, await toBillLines(rows), advances, proofs, history);
        res.set({
            "Content-Type": XLSX,
            "Content-Disposition": `attachment; filename="Reimbursement-${filenamePart(owner.full_name)}-${period}.xlsx"`,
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
/** The same bills as the Excel, in one PDF that opens anywhere. */
exportsRouter.get("/pdf", async (req, res) => {
    const { year, month: onlyMonth, period, owner, rows, proofs, history } = await loadClaim(me(res), req.query);
    const lines = await toBillLines(rows);
    let form;
    try {
        form = await formRows(config().resolve(config().TEMPLATE_PATH));
    }
    catch (err) {
        if (err instanceof TemplateError)
            throw new HttpError(500, err.message);
        throw err;
    }
    const bills = [];
    for (let month = 1; month <= 12; month++) {
        if (onlyMonth && month !== onlyMonth)
            continue;
        const monthLines = lines.filter((l) => Number(l.billDate.slice(5, 7)) === month && Number(l.billDate.slice(0, 4)) === year);
        if (!monthLines.length)
            continue;
        let grouped;
        try {
            grouped = rowsForMonth(monthLines, form.capacity).rows;
        }
        catch (err) {
            if (err instanceof CapacityError)
                throw new HttpError(409, err.message);
            throw err;
        }
        grouped.forEach((row, offset) => {
            for (const line of row.members)
                bills.push({ month, row: form.firstRow + offset, line, proof: line.receiptId ? proofs.get(line.receiptId) ?? null : null, events: history.get(line.id) ?? [] });
        });
    }
    const content = await buildProofPdf(year, { fullName: owner.full_name, designation: owner.designation, reportingManager: owner.reporting_manager }, bills);
    res.set({
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="Expense-Claim-${filenamePart(owner.full_name)}-${period}.pdf"`,
        "Cache-Control": "private, no-store",
    });
    res.send(content);
});
/** The bills a download covers: the person's own, or (founder) anyone's, narrowed by the filters. */
async function filteredBills(user, f) {
    let q = db().selectFrom("expenses").selectAll();
    if (!isAdmin(user) || f.user_id !== undefined)
        q = q.where("user_id", "=", targetUserId(user, f.user_id));
    // Other people's drafts stay private in every view: they are not submitted yet.
    if (isAdmin(user))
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
    return q.orderBy("bill_date").orderBy("id").execute();
}
const periodLabel = (f) => f.month
        ? `${MONTH_ABBR[Number(f.month.slice(5, 7)) - 1] ?? ""}-${f.month.slice(0, 4)}`
        : f.year
            ? String(f.year)
            : "all";
exportsRouter.get("/json", async (req, res) => {
    const user = me(res);
    const f = expenseFilterSchema.parse(req.query);
    const rows = await filteredBills(user, f);
    res.set({
        "Content-Disposition": `attachment; filename="XPNS-expenses-${periodLabel(f)}.json"`,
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
const STATUS_LABEL = { draft: "Draft", submitted: "Waiting for approval", sent_back: "Sent back", approved: "Approved", rejected: "Rejected", paid: "Paid" };
/**
 * The same bills as the JSON, as a table that opens in Excel or Google Sheets: one row per bill.
 * The founder's copy adds the fake-bill risk; an employee's never carries it.
 */
exportsRouter.get("/csv", async (req, res) => {
    const user = me(res);
    const f = expenseFilterSchema.parse(req.query);
    const bills = await toOut(await filteredBills(user, f));
    const founder = isAdmin(user);
    const columns = [
        ["Bill date", (b) => b.bill_date],
        ["Person", (b) => b.owner_name],
        ["Paid to", (b) => b.paid_to],
        ["Category", (b) => CATEGORY_HEADERS[b.category] ?? b.category],
        ["Description", (b) => b.description],
        ["Project / client", (b) => b.project_client],
        ["Trip", (b) => b.trip_name ?? ""],
        ["Amount (INR)", (b) => b.amount_inr],
        ["Currency", (b) => b.currency],
        ["Amount (bill currency)", (b) => b.amount_original],
        ["Payment mode", (b) => b.payment_mode],
        ["Invoice no.", (b) => b.invoice_number],
        ["GSTIN", (b) => b.gstin],
        ["CGST", (b) => b.cgst ?? ""],
        ["SGST", (b) => b.sgst ?? ""],
        ["IGST", (b) => b.igst ?? ""],
        ["Status", (b) => STATUS_LABEL[b.status] ?? b.status],
        ["Founder's note", (b) => b.review_note],
        ["Paid on", (b) => b.paid_at ?? ""],
        ["Payment reference", (b) => b.payment_reference],
        ["Bill attached", (b) => (b.receipt_id ? "Yes" : "No")],
        ["Bill file code", (b) => b.receipt_fingerprint ?? ""],
        ...(founder
            ? [
                ["Fake-bill risk %", (b) => b.bill_authenticity?.percent ?? ""],
                ["AI-generated", (b) => (b.bill_authenticity?.ai_generated ? "Yes" : "")],
                ["Possible duplicate", (b) => (b.possible_duplicate_of ? "Yes" : "")],
            ]
            : []),
    ];
    const lines = [columns.map(([name]) => csvCell(name)).join(","), ...bills.map((b) => columns.map(([, value]) => csvCell(value(b))).join(","))];
    res.set({
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="XPNS-bills-${periodLabel(f)}.csv"`,
        "Cache-Control": "private, no-store",
    });
    // The byte-order mark makes Excel read the rupee sign and Indian names correctly.
    res.send(`\uFEFF${lines.join("\r\n")}\r\n`);
});
const insightsQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100).optional() });
function csvCell(value) {
    const s = String(value ?? "");
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
async function loadInsightsData(year) {
    let q = db().selectFrom("expenses").selectAll().where("status", "in", [...IN_EXCEL]);
    if (year)
        q = q.where("bill_date", ">=", `${year}-01-01`).where("bill_date", "<=", `${year}-12-31`);
    const rows = await q.orderBy("bill_date", "desc").orderBy("id", "desc").execute();
    const userIds = [...new Set(rows.map((r) => r.user_id))];
    const users = userIds.length
        ? await db().selectFrom("users").select(["id", "full_name"]).where("id", "in", userIds).execute()
        : [];
    const ownerName = new Map(users.map((u) => [u.id, u.full_name]));
    const byPersonMap = new Map();
    const byProjectMap = new Map();
    const byMonthMap = new Map();
    let totalPaise = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;
    let claimableGst = 0;
    let gstBillsCount = 0;
    let missingGstinCount = 0;
    const gstBills = [];
    for (const r of rows) {
        const cgst = r.cgst_paise ?? 0;
        const sgst = r.sgst_paise ?? 0;
        const igst = r.igst_paise ?? 0;
        const gstSum = cgst + sgst + igst;
        const hasValidGstin = Boolean(r.gstin) && gstinIsValid(r.gstin);
        totalPaise += r.amount_inr_paise;
        if (gstSum > 0) {
            gstBillsCount += 1;
            totalCgst += cgst;
            totalSgst += sgst;
            totalIgst += igst;
            if (hasValidGstin)
                claimableGst += gstSum;
            else
                missingGstinCount += 1;
        }
        if (gstSum > 0 || r.gstin) {
            gstBills.push({
                id: r.id,
                bill_date: r.bill_date,
                owner_name: ownerName.get(r.user_id) ?? "",
                paid_to: r.paid_to,
                project_client: r.project_client,
                trip_name: r.trip_name,
                invoice_number: r.invoice_number,
                gstin: r.gstin,
                gstin_valid: hasValidGstin,
                status: r.status,
                amount_inr: minorToString(r.amount_inr_paise),
                cgst: minorToString(cgst),
                sgst: minorToString(sgst),
                igst: minorToString(igst),
                total_gst: minorToString(gstSum),
            });
        }
        const personName = ownerName.get(r.user_id) ?? "Unknown";
        const pEntry = byPersonMap.get(r.user_id) ?? { user_id: r.user_id, full_name: personName, bills: 0, total_paise: 0, gst_paise: 0 };
        pEntry.bills += 1;
        pEntry.total_paise += r.amount_inr_paise;
        pEntry.gst_paise += gstSum;
        byPersonMap.set(r.user_id, pEntry);
        const projKey = r.project_client.trim() || "Unassigned";
        const projEntry = byProjectMap.get(projKey) ?? { project_client: projKey, bills: 0, total_paise: 0, gst_paise: 0 };
        projEntry.bills += 1;
        projEntry.total_paise += r.amount_inr_paise;
        projEntry.gst_paise += gstSum;
        byProjectMap.set(projKey, projEntry);
        const monthKey = r.bill_date.slice(0, 7);
        const mEntry = byMonthMap.get(monthKey) ?? { month: monthKey, bills: 0, total_paise: 0, gst_paise: 0 };
        mEntry.bills += 1;
        mEntry.total_paise += r.amount_inr_paise;
        mEntry.gst_paise += gstSum;
        byMonthMap.set(monthKey, mEntry);
    }
    const formatGroup = (items) => items.map(({ total_paise, gst_paise, ...rest }) => ({
        ...rest,
        total_inr: minorToString(total_paise),
        gst_inr: minorToString(gst_paise),
    }));
    return {
        totals: {
            bills_count: rows.length,
            total_inr: minorToString(totalPaise),
            total_gst_inr: minorToString(totalCgst + totalSgst + totalIgst),
            claimable_gst_inr: minorToString(claimableGst),
            cgst_inr: minorToString(totalCgst),
            sgst_inr: minorToString(totalSgst),
            igst_inr: minorToString(totalIgst),
            gst_bills_count: gstBillsCount,
            missing_gstin_count: missingGstinCount,
        },
        by_person: formatGroup([...byPersonMap.values()].sort((a, b) => b.total_paise - a.total_paise)),
        by_project: formatGroup([...byProjectMap.values()].sort((a, b) => b.total_paise - a.total_paise)),
        by_month: formatGroup([...byMonthMap.values()].sort((a, b) => a.month.localeCompare(b.month))),
        gst_bills: gstBills,
    };
}
exportsRouter.get("/insights", requireAdmin, async (req, res) => {
    const { year } = insightsQuery.parse(req.query);
    res.json(await loadInsightsData(year));
});
exportsRouter.get("/gst-report", requireAdmin, async (req, res) => {
    const { year } = insightsQuery.parse(req.query);
    const data = await loadInsightsData(year);
    const headers = [
        "Bill ID",
        "Bill Date",
        "Employee",
        "Vendor",
        "Project / Client",
        "Trip",
        "Invoice Number",
        "Vendor GSTIN",
        "GSTIN Valid",
        "Status",
        "Total Amount (INR)",
        "CGST (INR)",
        "SGST (INR)",
        "IGST (INR)",
        "Total GST (INR)",
    ];
    const lines = [headers.map(csvCell).join(",")];
    for (const b of data.gst_bills) {
        lines.push([
            b.id,
            b.bill_date,
            b.owner_name,
            b.paid_to,
            b.project_client,
            b.trip_name,
            b.invoice_number,
            b.gstin,
            b.gstin_valid ? "Yes" : "No",
            b.status,
            b.amount_inr,
            b.cgst,
            b.sgst,
            b.igst,
            b.total_gst,
        ].map(csvCell).join(","));
    }
    res.set({
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="XPNS-GST-Report-${year ?? "all"}.csv"`,
        "Cache-Control": "private, no-store",
    });
    res.send(lines.join("\r\n"));
});
