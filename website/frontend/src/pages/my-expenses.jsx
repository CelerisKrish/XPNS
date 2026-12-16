import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useSWRConfig } from "swr";
import { useUser } from "@/components/auth";
import { MonthPicker } from "@/components/month-picker";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardHeader, PageHeader, Stat, StatRow } from "@/components/ui/card";
import { Money } from "@/components/ui/money";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/skeleton";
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
const SLICE_COLORS = ["#14305e", "#1f6feb", "#0e9384", "#5b6170", "#9fb3cf"];
/** The same colours for the daily bars when one category is picked. */
const BAR_COLORS = ["bg-[#14305e]", "bg-[#1f6feb]", "bg-[#0e9384]", "bg-[#5b6170]", "bg-[#9fb3cf]"];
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
/** The budget bar on the navy card: lighter colours, so they read on dark. */
const ON_DARK = {
    green: { bar: "#5fd49a", text: "text-[#7fe0ad]", word: "Within budget" },
    yellow: { bar: "#ffc45c", text: "text-[#ffd27f]", word: "Close to the limit" },
    red: { bar: "#ff8a80", text: "text-[#ffa39b]", word: "Over budget" },
};
/** The month at a glance: what you claimed, how many bills, and how much of your budget it used. */
function ClaimCard({ month, loading, amount, bills, budget, budgetError }) {
    const look = budget ? ON_DARK[budget.level] ?? ON_DARK.green : null;
    const left = budget ? Number(budget.left_inr) : 0;
    const used = budget ? Math.min(100, Math.max(0, budget.percent ?? 0)) : 0;
    return (<section aria-label={`What you claimed in ${monthLabel(month)}`} className="claim-card mb-8 overflow-hidden rounded-2xl px-5 py-6 text-white md:px-8 md:py-7">
      <div className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-12">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-white/70">Claimed in {monthLabel(month)}</p>
          <p className="mt-2.5 text-[38px] font-medium leading-none tracking-[-0.02em] md:text-[46px]">
            {loading ? <Skeleton className="h-10 w-52 bg-white/15"/> : <Money value={amount}/>}
          </p>
          <p className="mt-3 text-[13.5px] text-white/70">
            {loading ? "\u00a0" : `${String(bills)} ${bills === 1 ? "bill" : "bills"} this month`}
          </p>
        </div>
        <div className="min-w-0">
          {budget && look ? (<>
              <div className="flex items-baseline justify-between gap-4 text-[13px]">
                <span className="font-medium text-white/80">Monthly budget</span>
                <span className={`font-semibold ${look.text}`}>{look.word} · {budget.percent === null ? "–" : `${String(Math.round(budget.percent))}%`}</span>
              </div>
              <span className="mt-2.5 block h-2 overflow-hidden rounded-full bg-white/15" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(used)} aria-label="Budget used">
                <span className="bar-fill block h-full rounded-full" style={{ width: `${String(used)}%`, background: look.bar }}/>
              </span>
              <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[13px] text-white/70">
                <span><span className="font-semibold text-white"><Money value={budget.spent_inr}/></span> of <Money value={budget.budget_inr}/></span>
                <span className={left < 0 ? `font-semibold ${look.text}` : ""}>
                  {left < 0 ? <><Money value={-left}/> over</> : <><Money value={left}/> left</>}
                </span>
              </div>
              <p className="mt-2 text-[12px] text-white/50">Drafts and rejected bills don't count.</p>
            </>) : budgetError ? (<p className="text-[13px] text-white/70">Could not load your budget.</p>) : (<Skeleton className="h-[74px] w-full bg-white/10"/>)}
        </div>
      </div>
    </section>);
}
/** Everything claimed in the month: every bill except rejected ones. */
const CLAIMED = ["draft", "sent_back", "submitted", "approved", "paid"];
/** The ledger strip under the month's total: where the claimed money stands. */
const FIGURES = [
    { label: "Not sent", sub: "drafts", statuses: ["draft", "sent_back"] },
    { label: "Waiting", sub: "for approval", statuses: ["submitted"] },
    { label: "Approved", sub: "to be paid", statuses: ["approved"] },
    { label: "Paid", sub: "reimbursed", statuses: ["paid"] },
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
    const slices = categorySlices(claimed);
    const picked = slices.find((sl) => sl.key === category) ?? null;
    const pickedIndex = picked ? slices.indexOf(picked) : -1;
    return (<div>
      <PageHeader title={`Your ${monthLabel(month)} claim`} actions={<MonthPicker value={month} onChange={changeMonth}/>}/>

      <ClaimCard month={month} loading={loading} amount={claimedAmount} bills={claimed.length} budget={budget} budgetError={Boolean(budgets.error)}/>

      {/* The ledger strip runs the full width of the page, edge to edge. */}
      <StatRow className="-mx-4 mb-10 md:-mx-8 lg:-mx-10">
        {FIGURES.map((f) => {
            const rows = (expenses ?? []).filter((e) => f.statuses.includes(e.status));
            const amount = rows.reduce((sum, e) => sum + Number(e.amount_inr), 0);
            return (<Stat key={f.label} label={f.label} sub={f.sub} value={loading ? <Skeleton className="h-7 w-24"/> : <Money value={amount}/>} foot={`${String(rows.length)} ${rows.length === 1 ? "bill" : "bills"}`}/>);
        })}
        <Stat label="Excel rows" sub="this month" value={loading ? <Skeleton className="h-7 w-16"/> : `${String(summary?.excel_rows ?? 0)} / ${String(summary?.row_limit ?? 16)}`} foot={summary && summary.excel_rows > summary.row_limit
            ? "Over; bills combined"
            : `${String(Math.max(0, (summary?.row_limit ?? 16) - (summary?.excel_rows ?? 0)))} left`}/>
      </StatRow>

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

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-sm">
        <span className="text-muted">
          {expenses?.length ? `${String(expenses.length)} ${expenses.length === 1 ? "bill" : "bills"} in ${monthLabel(month)}.` : `No bills in ${monthLabel(month)}.`} Every bill, with filters and downloads, is in Bills.
        </span>
        <ButtonLink to={`/bills?month=${month}`} variant="secondary" size="sm">
          Open Bills
        </ButtonLink>
      </div>
    </div>);
}
