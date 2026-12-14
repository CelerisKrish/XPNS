import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useSWRConfig } from "swr";
import { useUser } from "@/components/auth";
import { BudgetMeter } from "@/components/budget-meter";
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
/** Where the month's money went: a ring that draws itself, with the total in the middle and a legend below. */
function ByCategory({ expenses }) {
    const totals = new Map();
    for (const e of expenses)
        totals.set(e.category, (totals.get(e.category) ?? 0) + Number(e.amount_inr));
    const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1]);
    const rows = sorted.slice(0, 4);
    const rest = sorted.slice(4).reduce((sum, [, v]) => sum + v, 0);
    if (rest > 0)
        rows.push(["other", rest]);
    const all = sorted.reduce((sum, [, v]) => sum + v, 0);
    const r = 54;
    const c = 2 * Math.PI * r;
    const starts = rows.map((_, i) => rows.slice(0, i).reduce((sum, [, v]) => sum + (all ? v / all : 0), 0) * c);
    return (<div className="flex flex-col items-center gap-6">
      <div className="relative size-[168px]">
        <svg viewBox="0 0 140 140" className="size-full -rotate-90" aria-hidden="true">
          <circle cx="70" cy="70" r={r} fill="none" stroke="var(--surface-sunken)" strokeWidth="16"/>
          {rows.map(([category, amount], i) => {
            const share = all ? amount / all : 0;
            const dash = Math.max(0, share * c - (rows.length > 1 ? 2 : 0));
            return (<circle key={category} cx="70" cy="70" r={r} fill="none" stroke={SLICE_COLORS[i % SLICE_COLORS.length]} strokeWidth="16" strokeDasharray={`${String(dash)} ${String(c)}`} strokeDashoffset={-(starts[i] ?? 0)} style={{ animationDelay: `${String(i * 120)}ms` }}/>);
        })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[12px] font-semibold text-muted">Total</span>
          <span className="text-[17px] font-medium">
            <Money value={all}/>
          </span>
        </div>
      </div>
      {rows.length ? (<ul className="w-full space-y-2.5">
          {rows.map(([category, amount], i) => (<li key={category} className="flex items-center gap-3 text-sm">
              <span className="size-2.5 shrink-0" style={{ background: SLICE_COLORS[i % SLICE_COLORS.length] }} aria-hidden="true"/>
              <span className="min-w-0 flex-1 truncate">{category === "other" ? "Everything else" : CATEGORY_LABEL[category]}</span>
              <span className="text-xs text-subtle tabular">{all ? Math.round((amount / all) * 100) : 0}%</span>
              <span className="w-24 shrink-0 text-right font-medium">
                <Money value={amount}/>
              </span>
            </li>))}
        </ul>) : (<p className="text-sm text-muted">Nothing claimed this month yet.</p>)}
    </div>);
}
/** One bar per day of the month on a ruled grid, so a heavy trip week stands out. Hover a bar for its amount. */
function DailyBars({ month, expenses }) {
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
                <span className={`w-full max-w-[18px] ${amount ? "bg-accent" : i + 1 === today ? "bg-line-strong" : "bg-transparent"}`} style={{ height: amount ? `${String(Math.max(6, (amount / top) * 100))}%` : "3px", animationDelay: `${String(i * 14)}ms` }}/>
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
    const left = budget ? Number(budget.left_inr) : null;
    return (<div>
      <PageHeader title={`Your ${monthLabel(month)} claim`} actions={<MonthPicker value={month} onChange={changeMonth}/>}/>

      <section aria-label={`What you claimed in ${monthLabel(month)}`} className="mb-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-end">
        <div>
          <p className="text-[12px] font-semibold text-muted">Claimed in {monthLabel(month)}</p>
          <p className="mt-3 text-[44px] font-medium leading-none text-foreground">
            {loading ? <Skeleton className="h-11 w-56"/> : (<span className="ledger-total inline-block tabular">
                <Money value={claimedAmount}/>
              </span>)}
          </p>
          <p className="mt-4 text-[14px] text-foreground">
            {loading ? "…" : `${String(claimed.length)} ${claimed.length === 1 ? "bill" : "bills"}`}
            {budget && left !== null ? (<span className={left < 0 ? "text-danger" : "text-muted"}>
                {" · "}
                {left < 0 ? <><Money value={-left}/> over</> : <><Money value={left}/> left of</>} your <Money value={budget.budget_inr}/> budget
              </span>) : null}
          </p>
          <p className="mt-1 text-[13px] text-muted">
            Approved bills go into the Excel form. The founder marks each one paid once the money reaches you.
          </p>
        </div>
        <div className="lg:border-l lg:border-line lg:pl-8">
          {budget ? (<BudgetMeter row={budget} title={`Budget for ${monthLabel(month)}`}/>) : budgets.error ? (<p className="text-sm text-muted">Could not load your budget.</p>) : (<Skeleton className="h-[74px] w-full"/>)}
          <p className="mt-3 text-[12px] text-muted">
            Counts every bill dated in the month except drafts and rejected bills. Green up to 90%, amber above 90%, red above 100%.
          </p>
        </div>
      </section>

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

      <div className="mb-6 grid gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Spending by day" description={`Bill dates in ${monthLabel(month)}`}/>
          <div className="p-5">
            <DailyBars month={month} expenses={expenses ?? []}/>
          </div>
        </Card>
        <Card>
          <CardHeader title="By category" description={`${monthLabel(month)}, largest first, without rejected bills`}/>
          <div className="p-5">
            <ByCategory expenses={claimed}/>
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
