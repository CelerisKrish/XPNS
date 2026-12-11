/**
 * One place every bill change goes through, so each feature hears about every change:
 *   1. live sync: every open screen allowed to see the bill reloads it (services/live.js);
 *   2. notifications: the person who should act is told, in the bell, at once (kept in the database);
 *   3. push: the same note reaches their phone or desktop while XPNS is closed (services/push.js).
 * The founder's note carries the bill's own checks (does it match the bill, its fake-bill risk,
 * a possible duplicate) so the decision can start from the note.
 */
import { db } from "../db/database.js";
import { toOut } from "./expense-view.js";
import { announce, sendTo } from "./live.js";
import { pushTo } from "./push.js";

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const formatInr = (paise) => inr.format(paise / 100);
const DECISION = {
    approved: { title: "Bill approved", tone: "success", verb: "approved" },
    rejected: { title: "Bill rejected", tone: "error", verb: "rejected" },
    sent_back: { title: "Bill sent back to you", tone: "warning", verb: "sent back" },
    reopened: { title: "Approved bill reopened", tone: "warning", verb: "reopened" },
    paid: { title: "Bill paid", tone: "success", verb: "marked as paid" },
};

/** What each person should be told about this change, if anything. */
async function notesFor(kind, rows, actor) {
    const first = rows[0];
    const total = rows.reduce((sum, r) => sum + r.amount_inr_paise, 0);
    const bill = `${first.paid_to} · ${formatInr(total)}`;
    if (kind === "submitted") {
        const founders = await db().selectFrom("users").select("id").where("role", "=", "admin").where("is_active", "=", 1).where("id", "!=", actor.id).execute();
        if (!founders.length)
            return [];
        // The bill's checks make the note more useful, but a check that fails must never cost the
        // founder the note itself: without them it still says who sent what.
        const [view] = await toOut([first]).catch((error) => {
            console.error("Bill checks for the founder's note failed:", error instanceof Error ? error.message : error);
            return [null];
        });
        const parts = [bill];
        if (view?.bill_check)
            parts.push({ match: "matches the bill", mismatch: "differs from the bill", unchecked: "not checked against the bill" }[view.bill_check.state] ?? "");
        const risk = view?.bill_authenticity;
        // The file itself says AI made (or changed) it: the note says so first, in its title.
        const ai = risk?.ai ?? null;
        if (ai)
            parts.push(`${ai.verdict === "generated" ? "AI-generated" : "edited with AI"}${ai.tool ? ` (${ai.tool})` : ""}: ${ai.evidence}`);
        else if (risk && risk.level !== "low")
            parts.push(`fake-bill risk ${String(risk.percent)}%`);
        if (view?.possible_duplicate_of)
            parts.push("possible duplicate");
        const tone = ai ? "error" : risk?.level === "high" || view?.bill_check?.state === "mismatch" || view?.possible_duplicate_of ? "warning" : "info";
        const title = ai
            ? `${ai.verdict === "generated" ? "AI-generated bill" : "AI-edited bill"} from ${first.full_name}`
            : `New bill from ${first.full_name}`;
        return founders.map((f) => ({ user_id: f.id, title, body: parts.filter(Boolean).join(" · "), tone }));
    }
    const decision = DECISION[kind];
    if (!decision || first.user_id === actor.id)
        return [];
    const note = (kind === "rejected" || kind === "sent_back" || kind === "reopened") && first.note ? ` “${first.note}”` : "";
    return [{ user_id: first.user_id, title: decision.title, body: `${bill} · ${decision.verb} by ${actor.full_name}.${note}`, tone: decision.tone }];
}

export async function publishChange(kind, ids, actor, known = null) {
    const rows = known ?? await db()
        .selectFrom("expenses")
        .innerJoin("users", "users.id", "expenses.user_id")
        .selectAll("expenses")
        .select("users.full_name")
        .where("expenses.id", "in", ids)
        .orderBy("expenses.id")
        .execute();
    if (!rows.length)
        return;
    await announce(kind, ids, actor, rows);
    // The reason the founder gave, for a bill sent back, rejected or reopened.
    if (kind === "rejected" || kind === "sent_back" || kind === "reopened") {
        const last = await db().selectFrom("status_events").select("note").where("expense_id", "=", rows[0].id).orderBy("id", "desc").executeTakeFirst();
        rows[0] = { ...rows[0], note: last?.note ?? "" };
    }
    const notes = await notesFor(kind, rows, actor);
    if (!notes.length)
        return;
    const created_at = new Date().toISOString();
    const saved = await db()
        .insertInto("notifications")
        .values(notes.map((n) => ({ ...n, kind, expense_id: rows[0].id, created_at })))
        .returningAll()
        .execute();
    for (const n of saved)
        sendTo([n.user_id], "notification", n);
    await pushTo([...new Set(saved.map((n) => n.user_id))], {
        title: saved[0].title,
        body: saved[0].body,
        url: `/expenses/${String(rows[0].id)}`,
        tag: `bill-${String(rows[0].id)}`,
    }).catch(() => undefined);
}
