/** Receipts, extraction, expenses and the approval workflow. */
import { randomUUID } from "node:crypto";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { config } from "../config.js";
import { db } from "../db/database.js";
import { monthRange, nowISO } from "../lib/dates.js";
import { HttpError, badRequest, conflict, notFound } from "../lib/errors.js";
import { minorToString, toInrPaise } from "../lib/money.js";
import { me, requireAdmin } from "../middleware/auth.js";
import { budgetQuery, expenseCreateSchema, expenseFilterSchema, expenseUpdateSchema, fxQuery, paidSchema, reopenSchema, reviewSchema, yearQuery } from "../schemas.js";
import { ensureCanView, isAdmin, targetUserId } from "../services/access.js";
import { taxWarnings } from "../services/checks.js";
import { findSimilar, receiptAlreadyUsed } from "../services/duplicates.js";
import { countRows } from "../services/excel/rows.js";
import { ROW_LIMIT, monthRowWarning, toBillLines, toOut } from "../services/expense-view.js";
import { RateUnavailable, rateToInr } from "../services/fx.js";
import { publishChange } from "../services/changes.js";
import { monthBudgets } from "../services/budgets.js";
import { assessFile } from "../services/authenticity.js";
import { CloudUnavailable, cloudConfigured, extract, remainingToday } from "../services/gemini.js";
import { extractReceipt } from "../services/ocr/extract.js";
import { photoWarning } from "../services/bill-quality.js";
import { billPictures } from "../services/bill-proof.js";
import { DamagedDocument, TEXT_DOCUMENTS, normalizeUpload } from "../services/documents.js";
import { pdfText } from "../services/pdf.js";
import * as storage from "../services/storage.js";
export const expensesRouter = Router();
const idParam = z.coerce.number().int().positive();
const EDITABLE = ["draft", "sent_back"];
const DUPLICATE_NOTE = "This bill looks like one that was already claimed. The founder will check it.";
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { files: 1, fileSize: config().MAX_UPLOAD_MB * 1024 * 1024 },
});
async function getExpense(id, user) {
    const expense = await db().selectFrom("expenses").selectAll().where("id", "=", id).executeTakeFirst();
    if (!expense)
        throw notFound("Expense not found.");
    ensureCanView(user, expense.user_id);
    // Someone else's draft is not sent yet: it stays private even from the founder, as in every list.
    if (expense.status === "draft" && expense.user_id !== user.id)
        throw notFound("Expense not found.");
    return expense;
}
/**
 * A bill file another person may see: the founder sees it once it belongs to a sent bill, never
 * while it is only on a draft or not used at all yet.
 */
async function ensureCanViewReceipt(user, receipt) {
    ensureCanView(user, receipt.user_id);
    if (receipt.user_id === user.id)
        return;
    const sent = await db()
        .selectFrom("expenses")
        .select("id")
        .where("receipt_id", "=", receipt.id)
        .where("status", "!=", "draft")
        .executeTakeFirst();
    if (!sent)
        throw notFound();
}
async function one(id) {
    const row = await db().selectFrom("expenses").selectAll().where("id", "=", id).executeTakeFirstOrThrow();
    return (await toOut([row]))[0];
}
const STATUS_WORD = { draft: "a draft", submitted: "waiting for review", approved: "approved", rejected: "rejected", sent_back: "sent back", paid: "paid" };
/**
 * The version a screen last saw of a bill (its updated_at). Every action that changes a bill may
 * send it; if the bill changed since, the action is refused instead of applied to details the
 * person never saw.
 */
const versionSchema = z.object({ version: z.string().max(40).optional() });
const versionOf = (req) => versionSchema.parse(req.body ?? {}).version;
/**
 * The next version stamp of a bill: now, but always later than its last one, so two changes in the
 * same millisecond still get different versions and a stale screen is always caught.
 */
const nextVersion = (previous) => new Date(Math.max(Date.now(), Date.parse(previous) + 1)).toISOString();
/** Why a bill could not be changed: someone else acted on it, it changed, or it is gone. */
async function staleError(id, status) {
    const now = await db().selectFrom("expenses").select("status").where("id", "=", id).executeTakeFirst();
    if (!now)
        return conflict("This bill was deleted. Your screen now shows the latest.");
    if (now.status !== status)
        return conflict(`This bill is already ${STATUS_WORD[now.status] ?? now.status}: someone acted on it while you had it open. Your screen now shows the latest.`);
    return conflict("This bill changed after you opened it. Check the new details, then try again.");
}
/** Refuses at once when the screen's version is out of date. */
async function ensureVersion(expense, version) {
    if (version !== undefined && version !== expense.updated_at)
        throw await staleError(expense.id, expense.status);
}
/**
 * Moves a bill to a new status only if nobody changed it since it was read: the history entry and
 * the status change are written together, or neither is. Two people acting on the same bill at the
 * same moment (approve in one tab, send back in another) can never both succeed.
 * The history entry goes first, because the database lets an approved bill be reopened only when
 * its latest history entry says so.
 */
async function transition(expense, actor, to, { note = "", extra = {}, version, event = to } = {}) {
    await ensureVersion(expense, version);
    const now = nextVersion(expense.updated_at);
    const stale = await db().transaction().execute(async (trx) => {
        await trx
            .insertInto("status_events")
            .values({ expense_id: expense.id, actor_id: actor.id, from_status: expense.status, to_status: event, note, created_at: now })
            .execute();
        const result = await trx
            .updateTable("expenses")
            .set({ ...extra, status: to, updated_at: now })
            .where("id", "=", expense.id)
            .where("status", "=", expense.status)
            .where("updated_at", "=", expense.updated_at)
            .executeTakeFirst();
        if (Number(result.numUpdatedRows) === 1)
            return false;
        // Undo the history entry too.
        throw new StaleWrite();
    }).catch((error) => {
        if (error instanceof StaleWrite)
            return true;
        throw error;
    });
    if (stale)
        throw await staleError(expense.id, expense.status);
}
class StaleWrite extends Error {
}
async function checkTrip(tripId, user) {
    if (!tripId)
        return null;
    const trip = await db().selectFrom("trips").selectAll().where("id", "=", tripId).executeTakeFirst();
    if (trip?.user_id !== user.id)
        throw badRequest("Choose one of your own trips.");
    return trip;
}
async function flagDuplicate(expense, exclude) {
    const other = await findSimilar(expense, exclude);
    await db().updateTable("expenses").set({ possible_duplicate_of: other }).where("id", "=", expense.id).execute();
    return other !== null;
}
/** Pushes a bill change to every open screen allowed to see it; never fails the request. */
function tell(kind, ids, actor, known = null) {
    void publishChange(kind, ids, actor, known).catch((error) => {
        console.error("Live sync could not announce a change:", error instanceof Error ? error.message : error);
    });
}
async function submit(expense, user, version) {
    if (expense.receipt_id !== null) {
        const receipt = await db().selectFrom("receipts").select(["id", "sha256"]).where("id", "=", expense.receipt_id).executeTakeFirst();
        if (receipt && (await receiptAlreadyUsed(receipt.sha256, receipt.id)))
            throw conflict("This exact bill file was already submitted.");
    }
    await transition(expense, user, "submitted", { extra: { submitted_at: nowISO() }, version });
}
// ---------- receipts ----------
expensesRouter.post("/receipts", upload.single("file"), async (req, res) => {
    const user = me(res);
    const file = req.file;
    if (!file)
        throw badRequest("Choose a file to upload.");
    // The type comes from the file's own bytes. iPhone photos become JPEG; an emailed bill
    // becomes its attachment; a Word file that is only a pasted photo becomes that photo.
    let kept;
    try {
        kept = await normalizeUpload(file.buffer);
    }
    catch (error) {
        if (error instanceof DamagedDocument)
            throw new HttpError(422, error.message);
        kept = null;
    }
    if (!kept || !(kept.mime in storage.ALLOWED_TYPES))
        throw new HttpError(415, "Upload a photo (JPG, PNG, WebP, HEIC), a PDF, a Word or Excel file, or an email (.eml).");
    const mime = kept.mime;
    const { key, sha256 } = await storage.save(kept.data, mime);
    // Where the file came from (AI labels, editing apps, camera), judged on the bytes as uploaded.
    const authenticity = await assessFile(file.buffer, kept).catch(() => null);
    const receipt = await db()
        .insertInto("receipts")
        .values({ user_id: user.id, storage_key: key, mime, size_bytes: kept.data.length, sha256, created_at: nowISO(), authenticity: authenticity ? JSON.stringify(authenticity) : null })
        .returningAll()
        .executeTakeFirstOrThrow();
    const duplicate = await receiptAlreadyUsed(sha256, receipt.id);
    res.status(201).json({
        id: receipt.id,
        mime,
        size_bytes: receipt.size_bytes,
        sha256,
        created_at: receipt.created_at,
        duplicate_warning: duplicate ? "This exact file was already submitted. It cannot be claimed twice." : null,
        quality_warning: mime.startsWith("image/") ? await photoWarning(kept.data).catch(() => null) : null,
        // Text layer of digital PDFs, read here; it is returned to the uploader only and not logged.
        pdf_text: mime === "application/pdf" ? await pdfText(kept.data) : null,
        cloud_available: cloudConfigured() && (await remainingToday()) > 0,
    });
});
expensesRouter.get("/receipts/:id/file", async (req, res) => {
    const receipt = await db().selectFrom("receipts").selectAll().where("id", "=", idParam.parse(req.params.id)).executeTakeFirst();
    if (!receipt)
        throw notFound();
    await ensureCanViewReceipt(me(res), receipt);
    res.set({ "Content-Type": receipt.mime, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
    // Word, Excel and email files download instead of opening in the browser.
    if (TEXT_DOCUMENTS.includes(receipt.mime))
        res.attachment(`bill-${String(receipt.id)}${storage.ALLOWED_TYPES[receipt.mime] ?? ""}`);
    res.send(await storage.read(receipt.storage_key));
});
/** The bill as it will appear in the Excel and the PDF (first page), for the preview at upload. */
expensesRouter.get("/receipts/:id/preview", async (req, res) => {
    const receipt = await db().selectFrom("receipts").selectAll().where("id", "=", idParam.parse(req.params.id)).executeTakeFirst();
    if (!receipt)
        throw notFound();
    await ensureCanViewReceipt(me(res), receipt);
    const first = (await billPictures(await storage.read(receipt.storage_key), receipt.mime)).pages[0];
    if (!first)
        throw notFound("This bill has no picture to show.");
    res.set({ "Content-Type": first.ext === "png" ? "image/png" : "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
    res.send(first.data);
});
expensesRouter.post("/receipts/:id/extract", async (req, res) => {
    const receipt = await db().selectFrom("receipts").selectAll().where("id", "=", idParam.parse(req.params.id)).executeTakeFirst();
    if (receipt?.user_id !== me(res).id)
        throw notFound();
    const result = await extractReceipt(await storage.read(receipt.storage_key), receipt.mime);
    res.json(result);
});
expensesRouter.post("/receipts/:id/cloud-extract", async (req, res) => {
    const receipt = await db().selectFrom("receipts").selectAll().where("id", "=", idParam.parse(req.params.id)).executeTakeFirst();
    if (receipt?.user_id !== me(res).id)
        throw notFound();
    try {
        const extraction = await extract(await storage.read(receipt.storage_key), receipt.mime);
        res.json({ extraction, source: "cloud", remaining_today: await remainingToday() });
    }
    catch (err) {
        if (err instanceof CloudUnavailable)
            throw new HttpError(503, err.message);
        throw err;
    }
});
expensesRouter.get("/fx", async (req, res) => {
    const { currency, on } = fxQuery.parse(req.query);
    try {
        const rate = await rateToInr(currency, on);
        res.json({ currency: currency.toUpperCase(), date: rate.date, rate: (rate.micros / 1_000_000).toFixed(6), source: rate.source ?? "ECB reference rate" });
    }
    catch (err) {
        if (err instanceof RateUnavailable)
            throw new HttpError(503, err.message);
        throw err;
    }
});
// ---------- expenses ----------
expensesRouter.post("/expenses", async (req, res) => {
    const user = me(res);
    const body = expenseCreateSchema.parse(req.body);
    const trip = await checkTrip(body.trip_id, user);
    const receiptId = body.receipt_id ?? null;
    if (receiptId !== null) {
        const receipt = await db().selectFrom("receipts").selectAll().where("id", "=", receiptId).executeTakeFirst();
        if (receipt?.user_id !== user.id)
            throw badRequest("Receipt not found.");
        if (await receiptAlreadyUsed(receipt.sha256, receipt.id))
            throw conflict("This exact bill file was already submitted.");
    }
    const warnings = taxWarnings(body.gstin, body.cgst, body.sgst, body.igst);
    const rate = body.currency === "INR" ? 1_000_000 : body.fx_rate;
    const splitGroup = body.lines.length > 1 ? randomUUID() : null;
    const now = nowISO();
    const ids = await db()
        .transaction()
        .execute(async (trx) => {
        const created = [];
        for (const line of body.lines) {
            const { id } = await trx
                .insertInto("expenses")
                .values({
                user_id: user.id,
                trip_id: body.trip_id ?? null,
                trip_name: body.trip_name,
                receipt_id: receiptId,
                status: "draft",
                bill_date: body.bill_date,
                paid_to: body.paid_to,
                project_client: body.project_client || trip?.project_client || "",
                description: line.description,
                category: line.category,
                bill_available: body.bill_available && receiptId !== null ? 1 : 0,
                currency: body.currency,
                amount_original_minor: line.amount_original,
                fx_rate_micros: rate,
                amount_inr_paise: toInrPaise(line.amount_original, rate),
                payment_mode: body.payment_mode,
                invoice_number: body.invoice_number,
                gstin: body.gstin,
                cgst_paise: body.cgst,
                sgst_paise: body.sgst,
                igst_paise: body.igst,
                extraction: JSON.stringify(body.extraction).slice(0, 20_000),
                extraction_source: body.extraction_source,
                split_group: splitGroup,
                possible_duplicate_of: null,
                review_note: "",
                payment_reference: "",
                submitted_at: null,
                reviewed_at: null,
                paid_at: null,
                created_at: now,
                updated_at: now,
            })
                .returning("id")
                .executeTakeFirstOrThrow();
            created.push(id);
        }
        return created;
    });
    const own = new Set(ids);
    const rows = await db().selectFrom("expenses").selectAll().where("id", "in", ids).execute();
    let duplicate = false;
    for (const row of rows)
        if (await flagDuplicate(row, own))
            duplicate = true;
    if (duplicate)
        warnings.push(DUPLICATE_NOTE);
    if (body.submit) {
        for (const row of rows)
            await submit(row, user);
    }
    const rowWarning = await monthRowWarning(user.id, body.bill_date);
    if (rowWarning)
        warnings.push(rowWarning);
    const fresh = await db().selectFrom("expenses").selectAll().where("id", "in", ids).orderBy("id").execute();
    res.status(201).json({ expenses: await toOut(fresh), warnings });
    tell(body.submit ? "submitted" : "created", ids, user);
});
expensesRouter.get("/expenses", async (req, res) => {
    const user = me(res);
    const f = expenseFilterSchema.parse(req.query);
    let q = db().selectFrom("expenses").selectAll();
    if (!isAdmin(user))
        q = q.where("user_id", "=", user.id);
    if (f.user_id !== undefined)
        q = q.where("user_id", "=", targetUserId(user, f.user_id));
    if (f.trip_id !== undefined)
        q = q.where("trip_id", "=", f.trip_id);
    if (f.status)
        q = q.where("status", "=", f.status);
    if (f.month) {
        const { from, to } = monthRange(Number(f.month.slice(0, 4)), Number(f.month.slice(5, 7)));
        q = q.where("bill_date", ">=", from).where("bill_date", "<=", to);
    }
    if (f.year)
        q = q.where("bill_date", ">=", `${f.year}-01-01`).where("bill_date", "<=", `${f.year}-12-31`);
    if (f.date_from)
        q = q.where("bill_date", ">=", f.date_from);
    if (f.date_to)
        q = q.where("bill_date", "<=", f.date_to);
    if (isAdmin(user)) {
        // Other people's drafts stay private, whether the founder looks at everyone or at one person:
        // they are not submitted yet.
        q = q.where((eb) => eb.or([eb("status", "!=", "draft"), eb("user_id", "=", user.id)]));
    }
    const rows = await q.orderBy("bill_date", "desc").orderBy("id", "desc").execute();
    res.json(await toOut(rows));
});
const vendorQuery = z.object({ name: z.string().trim().min(2).max(200) });
const vendorKey = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
/**
 * What this employee chose the last time they claimed a bill from the same vendor:
 * their spelling of the name, the category and the project. Only their own bills are used.
 */
expensesRouter.get("/expenses/vendor-memory", async (req, res) => {
    const { name } = vendorQuery.parse(req.query);
    const key = vendorKey(name);
    const rows = await db()
        .selectFrom("expenses")
        .select(["paid_to", "category", "project_client"])
        .where("user_id", "=", me(res).id)
        .orderBy("bill_date", "desc")
        .orderBy("id", "desc")
        .limit(500)
        .execute();
    const match = key.length >= 3 ? rows.find((r) => vendorKey(r.paid_to) === key) : undefined;
    res.json(match ?? null);
});
/** The month's budget use: the founder sees everyone who can sign in, an employee only themselves. */
expensesRouter.get("/budgets", async (req, res) => {
    const user = me(res);
    const { month } = budgetQuery.parse(req.query);
    res.json(await monthBudgets(month, isAdmin(user) ? undefined : [user.id]));
});
expensesRouter.get("/expenses/summary", async (req, res) => {
    const user = me(res);
    const { year, user_id } = yearQuery.parse(req.query);
    const owner = targetUserId(user, user_id);
    const rows = await db()
        .selectFrom("expenses")
        .selectAll()
        .where("user_id", "=", owner)
        .where("bill_date", ">=", `${year}-01-01`)
        .where("bill_date", "<=", `${year}-12-31`)
        .execute();
    const summaries = [];
    for (let month = 1; month <= 12; month++) {
        const items = rows.filter((e) => Number(e.bill_date.slice(5, 7)) === month);
        const live = items.filter((e) => e.status !== "draft" && e.status !== "rejected");
        const byStatus = {};
        for (const e of items)
            byStatus[e.status] = (byStatus[e.status] ?? 0) + e.amount_inr_paise;
        summaries.push({
            month: `${year}-${String(month).padStart(2, "0")}`,
            total_inr: minorToString(live.reduce((s, e) => s + e.amount_inr_paise, 0)),
            by_status: Object.fromEntries(Object.entries(byStatus).map(([k, v]) => [k, minorToString(v)])),
            count: items.length,
            excel_rows: countRows(await toBillLines(live)),
            row_limit: ROW_LIMIT,
        });
    }
    res.json(summaries);
});
expensesRouter.get("/expenses/:id", async (req, res) => {
    res.json(await one((await getExpense(idParam.parse(req.params.id), me(res))).id));
});
expensesRouter.put("/expenses/:id", async (req, res) => {
    const user = me(res);
    const expense = await getExpense(idParam.parse(req.params.id), user);
    if (expense.user_id !== user.id || !EDITABLE.includes(expense.status)) {
        throw conflict("Only your own drafts or bills sent back can be edited.");
    }
    const body = expenseUpdateSchema.parse(req.body);
    await ensureVersion(expense, versionOf(req));
    await checkTrip(body.trip_id, user);
    const rate = body.currency === "INR" ? 1_000_000 : body.fx_rate;
    await db()
        .updateTable("expenses")
        .set({
        trip_id: body.trip_id ?? null,
        trip_name: body.trip_name,
        bill_date: body.bill_date,
        paid_to: body.paid_to,
        project_client: body.project_client,
        description: body.description,
        category: body.category,
        currency: body.currency,
        amount_original_minor: body.amount_original,
        fx_rate_micros: rate,
        amount_inr_paise: toInrPaise(body.amount_original, rate),
        payment_mode: body.payment_mode,
        invoice_number: body.invoice_number,
        gstin: body.gstin,
        cgst_paise: body.cgst,
        sgst_paise: body.sgst,
        igst_paise: body.igst,
        bill_available: expense.receipt_id === null ? 0 : expense.bill_available,
        updated_at: nextVersion(expense.updated_at),
    })
        .where("id", "=", expense.id)
        // Still editable and unchanged since it was read (another tab may have submitted it).
        .where("status", "in", EDITABLE)
        .where("updated_at", "=", expense.updated_at)
        .executeTakeFirst()
        .then(async (result) => {
        if (Number(result.numUpdatedRows) !== 1)
            throw await staleError(expense.id, expense.status);
    });
    const warnings = taxWarnings(body.gstin, body.cgst, body.sgst, body.igst);
    const siblings = expense.split_group
        ? (await db().selectFrom("expenses").select("id").where("split_group", "=", expense.split_group).execute()).map((r) => r.id)
        : [];
    const updated = await getExpense(expense.id, user);
    if (await flagDuplicate(updated, new Set([...siblings, expense.id])))
        warnings.push(DUPLICATE_NOTE);
    res.json({ expenses: [await one(expense.id)], warnings });
    tell("updated", [expense.id], user);
});
expensesRouter.post("/expenses/:id/submit", async (req, res) => {
    const user = me(res);
    const expense = await getExpense(idParam.parse(req.params.id), user);
    if (expense.user_id !== user.id || !EDITABLE.includes(expense.status))
        throw conflict("This bill cannot be submitted now.");
    await submit(expense, user, versionOf(req));
    const warning = await monthRowWarning(user.id, expense.bill_date);
    res.json({ expenses: [await one(expense.id)], warnings: warning ? [warning] : [] });
    tell("submitted", [expense.id], user);
});
expensesRouter.delete("/expenses/:id", async (req, res) => {
    const user = me(res);
    const expense = await getExpense(idParam.parse(req.params.id), user);
    if (expense.user_id !== user.id || expense.status !== "draft")
        throw conflict("Only drafts can be deleted.");
    await ensureVersion(expense, versionOf(req));
    await db().transaction().execute(async (trx) => {
        // Bills that resembled this one are no longer duplicates of anything.
        await trx.updateTable("expenses").set({ possible_duplicate_of: null }).where("possible_duplicate_of", "=", expense.id).execute();
        await trx.deleteFrom("status_events").where("expense_id", "=", expense.id).execute();
        const result = await trx.deleteFrom("expenses").where("id", "=", expense.id).where("status", "=", "draft").executeTakeFirst();
        // Submitted from another tab meanwhile: keep it, and its history.
        if (Number(result.numDeletedRows) !== 1)
            throw conflict("This bill was submitted meanwhile, so it was not deleted. Your screen now shows the latest.");
    });
    if (expense.receipt_id !== null) {
        const stillUsed = await db().selectFrom("expenses").select("id").where("receipt_id", "=", expense.receipt_id).executeTakeFirst();
        if (!stillUsed) {
            const receipt = await db().selectFrom("receipts").selectAll().where("id", "=", expense.receipt_id).executeTakeFirst();
            if (receipt) {
                await db().deleteFrom("receipts").where("id", "=", receipt.id).execute();
                await storage.remove(receipt.storage_key);
            }
        }
    }
    res.status(204).end();
    tell("deleted", [expense.id], user, [{ ...expense, full_name: user.full_name }]);
});
expensesRouter.post("/expenses/:id/review", requireAdmin, async (req, res) => {
    const admin = me(res);
    const expense = await getExpense(idParam.parse(req.params.id), admin);
    if (expense.status !== "submitted")
        throw conflict("Only submitted bills can be reviewed.");
    const { action, note } = reviewSchema.parse(req.body);
    const to = action === "approve" ? "approved" : action === "reject" ? "rejected" : "sent_back";
    await transition(expense, admin, to, { note, extra: { review_note: note, reviewed_at: nowISO() }, version: versionOf(req) });
    res.json(await one(expense.id));
    tell(to, [expense.id], admin);
});
/**
 * Reopens an approved bill that is not paid yet, so a mistake can be fixed. The reason is recorded
 * first (the database refuses to unlock the bill otherwise) and the bill goes back to "waiting".
 */
expensesRouter.post("/expenses/:id/reopen", requireAdmin, async (req, res) => {
    const admin = me(res);
    const expense = await getExpense(idParam.parse(req.params.id), admin);
    if (expense.status === "paid")
        throw conflict("This bill is already paid, so it stays locked.");
    if (expense.status !== "approved")
        throw conflict("Only approved bills can be reopened.");
    const { reason } = reopenSchema.parse(req.body);
    await transition(expense, admin, "submitted", { event: "reopened", note: reason, extra: { reviewed_at: null, review_note: "" }, version: versionOf(req) });
    res.json(await one(expense.id));
    tell("reopened", [expense.id], admin);
});
expensesRouter.post("/expenses/:id/paid", requireAdmin, async (req, res) => {
    const admin = me(res);
    const expense = await getExpense(idParam.parse(req.params.id), admin);
    if (expense.status !== "approved")
        throw conflict("Only approved bills can be marked paid.");
    const body = paidSchema.parse(req.body);
    await transition(expense, admin, "paid", { note: body.payment_reference, extra: { paid_at: body.paid_at, payment_reference: body.payment_reference }, version: versionOf(req) });
    res.json(await one(expense.id));
    tell("paid", [expense.id], admin);
});
expensesRouter.get("/expenses/:id/history", async (req, res) => {
    const expense = await getExpense(idParam.parse(req.params.id), me(res));
    const events = await db()
        .selectFrom("status_events")
        .innerJoin("users", "users.id", "status_events.actor_id")
        .select(["status_events.from_status", "status_events.to_status", "status_events.note", "status_events.created_at", "users.full_name"])
        .where("expense_id", "=", expense.id)
        .orderBy("status_events.id")
        .execute();
    res.json(events.map((e) => ({ from: e.from_status, to: e.to_status, note: e.note, by: e.full_name, at: e.created_at })));
});
