import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useSWRConfig } from "swr";
import { useUser } from "@/components/auth";
import { MonthPicker } from "@/components/month-picker";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { Money } from "@/components/ui/money";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusLabel } from "@/components/status-label";
import { ChevronRightIcon, ReceiptIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { query } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { listOfflineBills, syncOfflineBills } from "@/lib/offline-queue";
import { CATEGORY_LABEL, currentMonth, formatINR, monthLabel, todayISO } from "@/lib/format";
function perDay(month, expenses) {
    const [y = 1970, m = 1] = month.split("-").map(Number);
    const out = Array.from({ length: new Date(y, m, 0).getDate() }, () => 0);
    for (const e of expenses) {
        if (!e.bill_date.startsWith(month))
            continue;
        const day = Number(e.bill_date.slice(8, 10)) - 1;
        out[day] = (out[day] ?? 0) + Number(e.amount_inr);
    }
    return out;
}
/** Chart colours: navy, blue, teal, ink grey, light blue. */
const SLICE_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
/** The same colours for the daily bars when one category is picked. */
const BAR_COLORS = ["bg-[var(--chart-1)]", "bg-[var(--chart-2)]", "bg-[var(--chart-3)]", "bg-[var(--chart-4)]", "bg-[var(--chart-5)]"];
/** The ring's slices: the four largest categories, then everything else together. */
function categorySlices(expenses) {
    const totals = new Map();
    for (const e of expenses)
        totals.set(e.category, (totals.get(e.category) ?? 0) + Number(e.amount_inr));
    const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1]);
    const rows = sorted.slice(0, 4).map(([category, amount]) => ({ key: category, label: CATEGORY_LABEL[category] ?? category, amount, categories: [category] }));
    const rest = sorted.slice(4);
    if (rest.length)
        rows.push({ key: "other", label: "Everything else", amount: rest.reduce((sum, [, v]) => sum + v, 0), categories: rest.map(([c]) => c) });
    return rows;
}
/**
 * Where the month's money went: a ring with the total in the middle and a legend below. Clicking a
 * slice or its row picks that category: the rest fades, the middle shows its share, its bills are
 * listed, and the daily chart shows only it. Clicking it again shows everything.
 */
function ByCategory({ expenses, slices, selected, onSelect }) {
    const all = slices.reduce((sum, s) => sum + s.amount, 0);
    const r = 54;
    const c = 2 * Math.PI * r;
    const starts = slices.map((_, i) => slices.slice(0, i).reduce((sum, s) => sum + (all ? s.amount / all : 0), 0) * c);
    const pick = slices.find((s) => s.key === selected) ?? null;
    const pickedBills = pick ? expenses.filter((e) => pick.categories.includes(e.category)).sort((a, b) => b.bill_date.localeCompare(a.bill_date)) : [];
    const toggle = (key) => { onSelect(selected === key ? null : key); };
    return (<div className="flex flex-col items-center gap-6">
      <div className="relative size-[168px]">
        <svg viewBox="0 0 140 140" className="size-full -rotate-90" role="group" aria-label="Spending by category">
          <circle cx="70" cy="70" r={r} fill="none" stroke="var(--surface-sunken)" strokeWidth="16"/>
          {slices.map((slice, i) => {
            const share = all ? slice.amount / all : 0;
            const dash = Math.max(0, share * c - (slices.length > 1 ? 2 : 0));
            const faded = pick !== null && pick.key !== slice.key;
            return (<circle key={slice.key} cx="70" cy="70" r={r} fill="none" stroke={SLICE_COLORS[i % SLICE_COLORS.length]} strokeWidth={pick?.key === slice.key ? 20 : 16} strokeDasharray={`${String(dash)} ${String(c)}`} strokeDashoffset={-(starts[i] ?? 0)} className="cursor-pointer transition-[opacity,stroke-width] duration-200" opacity={faded ? 0.18 : 1} style={{ animationDelay: `${String(i * 120)}ms` }} onClick={() => { toggle(slice.key); }}>
                <title>{`${slice.label}: ${formatINR(slice.amount)}`}</title>
              </circle>);
        })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
          <span className="max-w-full truncate text-[12px] font-semibold text-muted">{pick ? pick.label : "Total"}</span>
          <span className="text-[17px] font-medium">
            <Money value={pick ? pick.amount : all}/>
          </span>
          {pick ? (<span className="text-[11px] text-subtle tabular">
              {all ? Math.round((pick.amount / all) * 100) : 0}% · {pickedBills.length} {pickedBills.length === 1 ? "bill" : "bills"}
            </span>) : null}
        </div>
      </div>
      {slices.length ? (<ul className="w-full space-y-1">
          {slices.map((slice, i) => {
            const active = pick?.key === slice.key;
            return (<li key={slice.key}>
                <button type="button" aria-pressed={active} onClick={() => { toggle(slice.key); }} className={`flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-sunken ${active ? "bg-sunken" : ""} ${pick && !active ? "opacity-50" : ""}`}>
                  <span className="size-2.5 shrink-0" style={{ background: SLICE_COLORS[i % SLICE_COLORS.length] }} aria-hidden="true"/>
                  <span className={`min-w-0 flex-1 truncate ${active ? "font-semibold" : ""}`}>{slice.label}</span>
                  <span className="text-xs text-subtle tabular">{all ? Math.round((slice.amount / all) * 100) : 0}%</span>
                  <span className="w-24 shrink-0 text-right font-medium">
                    <Money value={slice.amount}/>
                  </span>
                </button>
              </li>);
        })}
        </ul>) : (<p className="text-sm text-muted">Nothing claimed this month yet.</p>)}
      {pick ? (<div className="w-full border-t border-line pt-4">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-[12px] font-semibold text-muted">{pick.label} bills</p>
            <button type="button" onClick={() => { onSelect(null); }} className="text-[13px] font-medium text-accent underline-offset-4 hover:underline">
              Show all
            </button>
          </div>
          <ul className="divide-y divide-line">
            {pickedBills.map((e) => (<li key={e.id}>
                <Link to={`/expenses/${String(e.id)}`} className="flex items-center gap-3 py-2 text-sm hover:text-accent">
                  <span className="w-12 shrink-0 text-[12px] text-subtle tabular">{e.bill_date.slice(8, 10)} {monthLabel(e.bill_date.slice(0, 7)).slice(0, 3)}</span>
                  <span className="min-w-0 flex-1 truncate">{e.paid_to || "Bill"}</span>
                  <span className="shrink-0 font-medium"><Money value={e.amount_inr}/></span>
                </Link>
              </li>))}
          </ul>
        </div>) : null}
    </div>);
}
/** One bar per day of the month on a ruled grid, so a heavy trip week stands out. Hover a bar for its amount. */
function DailyBars({ month, expenses, colour = "bg-accent" }) {
    const days = perDay(month, expenses);
    // An empty month still gets a sensible scale (₹1K, ₹500, 0) rather than "₹1, ₹1, 0".
    const max = Math.max(...days) || 1000;
    const top = niceCeil(max);
    const today = todayISO().startsWith(month) ? Number(todayISO().slice(8, 10)) : 0;
    return (<div className="flex gap-3">
      <div className="flex h-52 flex-col justify-between pb-6 text-right text-[11px] text-subtle tabular">
        <span>{compactINR(top)}</span>
        <span>{compactINR(top / 2)}</span>
        <span>0</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="relative h-[184px]" role="img" aria-label="Amount spent on each day of the month">
          {[0, 50, 100].map((p) => (<span key={p} className="absolute inset-x-0 border-t border-dashed border-line" style={{ bottom: `${String(p)}%` }} aria-hidden="true"/>))}
          <div className="absolute inset-0 flex items-end gap-[3px]">
            {days.map((amount, i) => (<span key={i} className="group relative flex h-full flex-1 items-end justify-center">
                <span className={`w-full max-w-[18px] ${amount ? colour : i + 1 === today ? "bg-line-strong" : "bg-transparent"}`} style={{ height: amount ? `${String(Math.max(6, (amount / top) * 100))}%` : "3px", animationDelay: `${String(i * 14)}ms` }}/>
                {amount ? (<span className="pointer-events-none absolute bottom-full z-10 mb-2 hidden whitespace-nowrap rounded-md bg-nav px-2 py-1 text-[11px] font-medium text-white shadow-overlay group-hover:block">
                    {String(i + 1)} · {formatINR(amount)}
                  </span>) : null}
              </span>))}
          </div>
        </div>
        <div className="mt-2 flex justify-between text-[11px] text-subtle tabular">
          <span>1</span>
          <span>{Math.round(days.length / 2)}</span>
          <span>{days.length}</span>
        </div>
      </div>
    </div>);
}
/** A round number just above `n`, for the top line of a chart. */
function niceCeil(n) {
    const step = Math.pow(10, Math.floor(Math.log10(n)));
    for (const m of [1, 2, 2.5, 5, 10])
        if (m * step >= n)
            return m * step;
    return 10 * step;
}
function compactINR(n) {
    if (n >= 100000)
        return `₹${String(Math.round(n / 1000) / 100)}L`;
    if (n >= 1000)
        return `₹${String(Math.round(n / 100) / 10)}k`;
    return `₹${String(Math.round(n))}`;
}
/** Category colours on the ink card: the Celeris magenta, cyan and violet, lifted to read on dark. */
const ON_INK = ["#f4f4f6", "#ff5fae", "#3cc8f5", "#b38be3", "#8b8e98"];
/**
 * The month at a glance, on a card that turns over. Front: what you claimed and the budget.
 * Back: where it went, as one split bar and a ruled list, like the ledger the claim becomes.
 * Tap, Enter or Space turns it; with reduced motion it swaps sides without the turn.
 */
/** The month before "YYYY-MM", in the same form. */
function previousMonth(month) {
    const [y = 1970, m = 1] = month.split("-").map(Number);
    const d = new Date(y, m - 2, 1);
    return `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
/** "15 Dec" from "2026-12-15". */
function dayMonth(iso) {
    const [y = 1970, m = 1, d = 1] = iso.slice(0, 10).split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}
function ClaimCard({ month, loading, amount, expenses, previous, slices, budget, budgetError }) {
    const [flipped, setFlipped] = useState(false);
    const used = budget?.percent ?? null;
    const over = used !== null && used > 100;
    const left = budget ? Number(budget.left_inr) : 0;
    const waiting = expenses.filter((e) => e.status === "submitted").length;
    const total = slices.reduce((sum, sl) => sum + sl.amount, 0);
    const flip = () => { setFlipped((f) => !f); };
    // The month in four facts, from the bills already on screen: no extra requests.
    const biggest = expenses.reduce((top, e) => (top && Number(top.amount_inr) >= Number(e.amount_inr) ? top : e), null);
    const latest = expenses.reduce((last, e) => (last && last.bill_date >= e.bill_date ? last : e), null);
    const average = expenses.length ? Math.round(amount / expenses.length) : 0;
    const lastName = monthLabel(previousMonth(month)).split(" ")[0]?.slice(0, 3) ?? "";
    const change = previous > 0 ? Math.round(((amount - previous) / previous) * 100) : null;
    const facts = [
        { label: `vs ${lastName}`, value: change === null ? (amount > 0 ? "First month" : "–") : <><span className={change > 0 ? "text-[#ff5fae]" : change < 0 ? "text-[#3cc8f5]" : ""}>{change > 0 ? "▲" : change < 0 ? "▼" : "="}</span> {String(Math.abs(change))}%</>, note: previous > 0 ? <><Money value={previous}/> in {lastName}</> : `no bills in ${lastName}` },
        { label: "Biggest bill", value: biggest ? <Money value={biggest.amount_inr}/> : "–", note: biggest?.paid_to ?? "" },
        { label: "Per bill", value: expenses.length ? <Money value={average}/> : "–", note: "on average" },
        { label: "Latest", value: latest ? dayMonth(latest.bill_date) : "–", note: latest?.paid_to ?? "" },
    ];
    const shops = new Set(expenses.map((e) => (e.paid_to ?? "").trim().toLowerCase()).filter(Boolean)).size;
    const days = new Set(expenses.map((e) => e.bill_date.slice(0, 10))).size;
    const backFacts = [
        { label: slices.length === 1 ? "category" : "categories", value: slices.length },
        { label: shops === 1 ? "shop" : "shops", value: shops },
        { label: days === 1 ? "day with bills" : "days with bills", value: days },
    ];
    const face = "flip-face claim-card relative flex flex-col overflow-hidden rounded-2xl px-5 pb-5 pt-6 text-white md:px-7 md:pb-6 md:pt-7";
    return (<section aria-label={`What you claimed in ${monthLabel(month)}`} className="flip mb-6">
      <div role="button" tabIndex={0} aria-pressed={flipped} aria-label={flipped ? "Show the total" : "Show spending by category"} onClick={flip} onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                flip();
            }
        }} className={`flip-inner cursor-pointer rounded-2xl outline-offset-4 ${flipped ? "is-flipped" : ""}`}>
        {/* Front */}
        <div className={face} aria-hidden={flipped}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-white/60">Claimed in {monthLabel(month)}</p>
          <p className="mt-3 text-[40px] font-medium leading-none tracking-[-0.03em] md:text-[48px]">
            {loading ? <Skeleton className="h-10 w-52 bg-white/10"/> : <Money value={amount}/>}
          </p>
          <p className="mt-3 text-[14px] text-white/60">
            {loading ? "…" : `${String(expenses.length)} ${expenses.length === 1 ? "bill" : "bills"}`}
            {waiting ? <> · <span className="text-white">{waiting} waiting for approval</span></> : null}
          </p>
          {/* Four facts in a ruled row, two by two on phones. */}
          <dl className="mt-6 grid grid-cols-2 border-t border-white/[0.12] sm:grid-cols-4">
            {facts.map((f, i) => (<div key={f.label} className={`min-w-0 py-3.5 ${i % 2 ? "border-l border-white/[0.12] pl-4" : "pr-4"} ${i > 1 ? "border-t border-white/[0.12] sm:border-t-0" : ""} sm:border-l sm:pl-4 sm:first:border-l-0 sm:first:pl-0`}>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-white/55">{f.label}</dt>
                <dd className="mt-1.5 truncate text-[17px] font-semibold leading-tight text-white">{loading ? "…" : f.value}</dd>
                <dd className="mt-1 truncate text-[12px] text-white/65">{loading ? "" : f.note}</dd>
              </div>))}
          </dl>
          <div className="mt-auto border-t border-white/[0.12] pt-4">
            {budget ? (<div title="Drafts and rejected bills don't count towards the budget.">
                <div className="flex items-baseline justify-between gap-4 text-[13px]">
                  <span className="text-white/60">Budget <span className="font-medium text-white"><Money value={budget.budget_inr}/></span></span>
                  <span className={`font-semibold ${over ? "text-[#ff5fae]" : "text-white"}`}>{used === null ? "–" : `${String(Math.round(used))}% used`}</span>
                </div>
                <span className="mt-2.5 block h-1 overflow-hidden rounded-full bg-white/15" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(100, used ?? 0))} aria-label="Budget used">
                  <span className="bar-fill block h-full rounded-full" style={{ width: `${String(Math.min(100, Math.max(0, used ?? 0)))}%`, background: over ? "#ff5fae" : "#ffffff" }}/>
                </span>
                <p className="mt-2 flex items-baseline justify-between gap-3 text-[13px]">
                  <span className={over ? "text-[#ff5fae]" : "text-white/60"}>{left < 0 ? <><Money value={-left}/> over budget</> : <><Money value={left}/> left this month</>}</span>
                  <span className="shrink-0 text-white/35">Tap for breakdown</span>
                </p>
              </div>) : budgetError ? (<p className="text-[13px] text-white/60">Could not load your budget.</p>) : (<Skeleton className="h-[52px] w-full bg-white/10"/>)}
          </div>
        </div>
        {/* Back */}
        <div className={`${face} flip-back`} aria-hidden={!flipped}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-white/60">Where it went</p>
          {slices.length ? (<>
              <span className="mt-4 flex h-2 gap-[2px] overflow-hidden rounded-full" aria-hidden="true">
                {slices.map((sl, i) => (<span key={sl.key} className="h-full" style={{ width: `${String((sl.amount / total) * 100)}%`, background: ON_INK[i % ON_INK.length] }}/>))}
              </span>
              <ul className="mt-3 divide-y divide-white/10">
                {slices.map((sl, i) => {
                    const count = expenses.filter((e) => sl.categories.includes(e.category)).length;
                    return (<li key={sl.key} className="flex items-center gap-3 py-2.5 text-[14px]">
                        <span className="size-2 shrink-0 rounded-[2px]" style={{ background: ON_INK[i % ON_INK.length] }}/>
                        <span className="min-w-0 flex-1 truncate">{sl.label}<span className="text-white/45"> · {count}</span></span>
                        <span className="w-9 shrink-0 text-right text-[12px] text-white/50 tabular">{Math.round((sl.amount / total) * 100)}%</span>
                        <span className="w-[92px] shrink-0 text-right font-medium"><Money value={sl.amount}/></span>
                      </li>);
                })}
              </ul>
              <dl className="mt-auto grid grid-cols-3 border-t border-white/[0.12]">
                {backFacts.map((f, i) => (<div key={f.label} className={`py-3 ${i ? "border-l border-white/[0.12] pl-4" : ""}`}>
                    <dd className="text-[20px] font-semibold leading-none text-white">{f.value}</dd>
                    <dt className="mt-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-white/55">{f.label}</dt>
                  </div>))}
              </dl>
              <div className="flex items-baseline justify-between border-t border-white/[0.12] pt-3 text-[14px]">
                <span className="text-white/60">Total <span className="text-[12px] text-white/35">· tap to go back</span></span>
                <span className="font-semibold"><Money value={total}/></span>
              </div>
            </>) : (<p className="mt-6 text-[14px] text-white/60">Nothing claimed in {monthLabel(month)} yet.</p>)}
        </div>
      </div>
    </section>);
}
/** Everything claimed in the month: every bill except rejected ones. */
const CLAIMED = ["draft", "sent_back", "submitted", "approved", "paid"];
/** The ledger strip under the month's total: where the claimed money stands. */
const FIGURES = [
    { label: "Not sent", sub: "drafts", statuses: ["draft", "sent_back"], glyph: "draft", filter: "draft" },
    { label: "Waiting", sub: "with the founder", statuses: ["submitted"], glyph: "submitted", filter: "submitted" },
    { label: "Approved", sub: "to be paid", statuses: ["approved"], glyph: "approved", filter: "approved" },
    { label: "Paid", sub: "reimbursed", statuses: ["paid"], glyph: "paid", filter: "paid" },
];
export default function MyExpensesPage() {
    const user = useUser();
    const [category, setCategory] = useState(null);
    const toast = useToast();
    const { mutate } = useSWRConfig();
    const [searchParams, setSearchParams] = useSearchParams();
    const paramMonth = searchParams.get("month");
    const [month, setMonth] = useState(paramMonth && /^\d{4}-\d{2}$/.test(paramMonth) ? paramMonth : currentMonth());
    const [offlineCount, setOfflineCount] = useState(0);
    const [syncingOffline, setSyncingOffline] = useState(false);
    const syncQueue = useCallback(async () => {
        setSyncingOffline(true);
        try {
            const res = await syncOfflineBills();
            const remaining = await listOfflineBills();
            setOfflineCount(remaining.length);
            if (res.synced > 0) {
                await mutate(() => true);
                toast(`Synced ${res.synced} offline ${res.synced === 1 ? "bill" : "bills"}.`);
            }
        }
        finally {
            setSyncingOffline(false);
        }
    }, [mutate, toast]);
    useEffect(() => {
        void listOfflineBills().then((items) => { setOfflineCount(items.length); });
        const onOnline = () => { void syncQueue(); };
        window.addEventListener("online", onOnline);
        return () => { window.removeEventListener("online", onOnline); };
    }, [syncQueue]);
    const changeMonth = (next) => {
        setMonth(next);
        setCategory(null);
        setSearchParams({ month: next }, { replace: true });
    };
    const list = useApi(`/expenses${query({ user_id: user.id })}`);
    const months = useApi(`/expenses/summary${query({ year: month.slice(0, 4) })}`);
    // Only your own row: the founder's list of everyone is on the People page.
    const budgets = useApi(`/budgets${query({ month })}`);
    const budget = budgets.data?.find((b) => b.user_id === user.id) ?? null;
    const allExpenses = list.data ?? null;
    const expenses = allExpenses ? allExpenses.filter((e) => e.bill_date.startsWith(month)) : null;
    const summary = months.data?.find((m) => m.month === month) ?? null;
    const loading = allExpenses === null || months.data === undefined;
    const waiting = allExpenses?.filter((e) => e.status === "draft" || e.status === "sent_back") ?? [];
    // Unsent bills in other months stay one click away, so the month picker never hides a draft.
    const monthWaiting = waiting.filter((e) => e.bill_date.startsWith(month));
    const monthSentBack = monthWaiting.filter((e) => e.status === "sent_back").length;
    const claimed = (expenses ?? []).filter((e) => CLAIMED.includes(e.status));
    const claimedAmount = claimed.reduce((sum, e) => sum + Number(e.amount_inr), 0);
    const before = previousMonth(month);
    const previousClaimed = (allExpenses ?? []).filter((e) => e.bill_date.startsWith(before) && CLAIMED.includes(e.status)).reduce((sum, e) => sum + Number(e.amount_inr), 0);
    const slices = categorySlices(claimed);
    const picked = slices.find((sl) => sl.key === category) ?? null;
    const pickedIndex = picked ? slices.indexOf(picked) : -1;
    return (<div>
      <PageHeader title={`${monthLabel(month)} claim`} actions={<MonthPicker value={month} onChange={changeMonth}/>}/>

      <ClaimCard month={month} loading={loading} amount={claimedAmount} expenses={claimed} previous={previousClaimed} slices={slices} budget={budget} budgetError={Boolean(budgets.error)}/>

      {/* The ledger strip runs the full width of the page, edge to edge. */}
      {/* Where the month's bills stand: one tile per stage, then the form's row count. */}
      <div className="stagger mb-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {FIGURES.map((f) => {
            const rows = (expenses ?? []).filter((e) => f.statuses.includes(e.status));
            const amount = rows.reduce((sum, e) => sum + Number(e.amount_inr), 0);
            return (<Link key={f.label} to={`/bills?month=${month}${f.filter ? `&status=${f.filter}` : ""}`} className="press min-w-0 rounded-xl border border-line bg-surface p-4 shadow-card transition-shadow hover:shadow-raised">
                <StatusLabel status={f.glyph}/>
                <span className="mt-2.5 block truncate text-[20px] font-medium leading-none">{loading ? <Skeleton className="h-5 w-20"/> : <Money value={amount}/>}</span>
                <span className="mt-2 block text-[12px] text-muted">{rows.length} {rows.length === 1 ? "bill" : "bills"} · {f.sub}</span>
              </Link>);
        })}
        <div className="col-span-2 min-w-0 rounded-xl border border-line bg-surface p-4 shadow-card sm:col-span-1">
          <span className="text-[13px] font-semibold text-muted">Excel rows</span>
          <span className="mt-2.5 block text-[20px] font-medium leading-none tabular">{loading ? <Skeleton className="h-5 w-16"/> : `${String(summary?.excel_rows ?? 0)} / ${String(summary?.row_limit ?? 16)}`}</span>
          <span className="mt-2 block text-[12px] text-muted">{summary && summary.excel_rows > summary.row_limit ? "Over the form; bills combined" : `${String(Math.max(0, (summary?.row_limit ?? 16) - (summary?.excel_rows ?? 0)))} rows left this month`}</span>
        </div>
      </div>

      <div className="stagger mb-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title={picked ? `Spending by day · ${picked.label}` : "Spending by day"} description={picked ? `Only ${picked.label.toLowerCase()} bills in ${monthLabel(month)}. Pick it again in By category to see everything.` : `Bill dates in ${monthLabel(month)}`}/>
          <div className="p-5">
            <DailyBars month={month} expenses={picked ? claimed.filter((e) => picked.categories.includes(e.category)) : expenses ?? []} colour={picked ? BAR_COLORS[pickedIndex % BAR_COLORS.length] : undefined}/>
          </div>
        </Card>
        <Card>
          <CardHeader title="By category" description={`${monthLabel(month)}, largest first, without rejected bills`}/>
          <div className="p-5">
            <ByCategory expenses={claimed} slices={slices} selected={picked?.key ?? null} onSelect={setCategory}/>
          </div>
        </Card>
      </div>

      <div className="mb-6 space-y-3 empty:hidden">
        {offlineCount > 0 ? (<div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-3 text-sm">
            <span>
              <strong>{offlineCount}</strong> offline {offlineCount === 1 ? "bill" : "bills"} saved on this device.
            </span>
            <Button type="button" size="sm" variant="secondary" busy={syncingOffline} onClick={() => void syncQueue()}>
              Sync now
            </Button>
          </div>) : null}
        {list.error ? <Notice tone="error">Could not load your expenses.</Notice> : null}
        {waiting.length ? (<Notice tone="info">
            {waiting.length === 1 ? "1 bill is" : `${String(waiting.length)} bills are`} not sent for approval yet
            {monthSentBack ? `, ${String(monthSentBack)} sent back to you this month` : ""}.{" "}
            <Link to="/bills?month=all" className="font-semibold text-accent underline-offset-4 hover:underline">
              Open Bills
            </Link>
          </Notice>) : null}
        {summary && summary.excel_rows > summary.row_limit ? (<Notice tone="warning">
            This month needs {summary.excel_rows} rows but the reimbursement form has {summary.row_limit}. XPNS will combine
            bills further in the Excel; every bill stays in the JSON.
          </Notice>) : null}
      </div>

      <Link to={`/bills?month=${month}`} className="press group flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 shadow-card transition-shadow hover:shadow-raised">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-brand-blue"><ReceiptIcon width={21} height={21}/></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold">{expenses?.length ? `${String(expenses.length)} ${expenses.length === 1 ? "bill" : "bills"} in ${monthLabel(month)}` : `No bills in ${monthLabel(month)}`}</span>
          <span className="mt-0.5 block text-[13px] text-muted">See each bill, filter them or download your claim</span>
        </span>
        <ChevronRightIcon width={20} height={20} className="shrink-0 text-subtle transition-transform group-hover:translate-x-0.5"/>
      </Link>
    </div>);
}
