import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { useSWRConfig } from "swr";
import { useUser } from "@/components/auth";
import { ExpenseTable } from "@/components/expense/expense-table";
import { MonthPicker } from "@/components/month-picker";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardHeader, Empty, PageHeader, Stat, StatRow } from "@/components/ui/card";
import { CheckCircleIcon, ClockIcon, DownloadIcon, DraftIcon, ReceiptIcon, SheetIcon, WalletIcon } from "@/components/ui/icons";
import { Money } from "@/components/ui/money";
import { Notice } from "@/components/ui/notice";
import { ListSkeleton, Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { ApiError, api, download, query } from "@/lib/api";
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
const SLICE_COLORS = ["#2f6bff", "#00bfff", "#7c5cff", "#12b076", "#ef8f1f"];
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
            return (<circle key={category} cx="70" cy="70" r={r} fill="none" stroke={SLICE_COLORS[i % SLICE_COLORS.length]} strokeWidth="16" strokeDasharray={`${String(dash)} ${String(c)}`} strokeDashoffset={-(starts[i] ?? 0)} className="ring-slice" style={{ animationDelay: `${String(i * 120)}ms` }}/>);
        })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-subtle">Total</span>
          <span className="font-display text-[19px] font-bold tracking-[-0.02em]">
            <Money value={all} animate/>
          </span>
        </div>
      </div>
      {rows.length ? (<ul className="w-full space-y-2.5">
          {rows.map(([category, amount], i) => (<li key={category} className="flex items-center gap-3 text-sm">
              <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: SLICE_COLORS[i % SLICE_COLORS.length] }} aria-hidden="true"/>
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
                <span className={`rise-y w-full max-w-[18px] rounded-t-[4px] transition-[filter] duration-200 group-hover:brightness-110 ${amount ? "bg-gradient-to-t from-[#2f6bff] to-[#00bfff] shadow-[0_6px_14px_-6px_rgb(47_107_255/0.6)]" : i + 1 === today ? "bg-line-strong" : "bg-transparent"}`} style={{ height: amount ? `${String(Math.max(6, (amount / top) * 100))}%` : "3px", animationDelay: `${String(i * 14)}ms` }}/>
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
const FIGURES = [
    { label: "Claimed", sub: "This month", statuses: ["draft", "sent_back", "submitted", "approved", "paid"], icon: ReceiptIcon, tone: "slate" },
    { label: "Not sent", sub: "Drafts", statuses: ["draft", "sent_back"], icon: DraftIcon, tone: "amber" },
    { label: "Waiting", sub: "For approval", statuses: ["submitted"], icon: ClockIcon, tone: "cyan" },
    { label: "Approved", sub: "To be paid", statuses: ["approved"], icon: CheckCircleIcon, tone: "blue" },
    { label: "Paid", sub: "Reimbursed", statuses: ["paid"], icon: WalletIcon, tone: "green" },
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
    const [error, setError] = useState(null);
    const [warning, setWarning] = useState(null);
    const [downloadOpen, setDownloadOpen] = useState(false);
    const [downloading, setDownloading] = useState(null);
    const downloadBox = useRef(null);
    useEffect(() => {
        if (!downloadOpen)
            return;
        const close = (e) => {
            if (e instanceof KeyboardEvent ? e.key === "Escape" : !downloadBox.current?.contains(e.target))
                setDownloadOpen(false);
        };
        document.addEventListener("mousedown", close);
        document.addEventListener("keydown", close);
        return () => {
            document.removeEventListener("mousedown", close);
            document.removeEventListener("keydown", close);
        };
    }, [downloadOpen]);
    async function runDownload(kind) {
        setDownloadOpen(false);
        setDownloading(kind);
        setError(null);
        setWarning(null);
        const year = month.slice(0, 4);
        try {
            const warnings = kind === "excel"
                ? await download(`/exports/excel${query({ year })}`, `Reimbursement-${year}.xlsx`)
                : kind === "pdf"
                    ? await download(`/exports/pdf${query({ year })}`, `Reimbursement-bills-${year}.pdf`)
                    : await download(`/exports/json${query({ month })}`, `XPNS-expenses-${month}.json`);
            if (warnings.length)
                setWarning(warnings.join(" "));
            else
                toast(kind === "excel"
                    ? "Excel downloaded, with every bill attached beside its month."
                    : kind === "pdf"
                        ? "PDF downloaded, with a page for every bill."
                        : "JSON downloaded.");
        }
        catch (err) {
            setError(err instanceof ApiError ? err.message : "Download failed.");
        }
        finally {
            setDownloading(null);
        }
    }
    const list = useApi(`/expenses${query({ user_id: user.id })}`);
    const months = useApi(`/expenses/summary${query({ year: month.slice(0, 4) })}`);
    const allExpenses = list.data ?? null;
    const expenses = allExpenses ? allExpenses.filter((e) => e.bill_date.startsWith(month)) : null;
    const summary = months.data?.find((m) => m.month === month) ?? null;
    const loading = allExpenses === null || months.data === undefined;
    async function submit(expense) {
        setError(null);
        setWarning(null);
        try {
            const result = await api.post(`/expenses/${String(expense.id)}/submit`);
            if (result.warnings.length)
                setWarning(result.warnings.join(" "));
            else
                toast(`${expense.paid_to} sent for approval.`);
            await Promise.all([list.mutate(), months.mutate()]);
        }
        catch (err) {
            setError(err instanceof ApiError ? err.message : "Could not submit.");
        }
    }
    const waiting = allExpenses?.filter((e) => e.status === "draft" || e.status === "sent_back") ?? [];
    // Unsent bills in other months stay one click away, so the month picker never hides a draft.
    const monthWaiting = waiting.filter((e) => e.bill_date.startsWith(month));
    const monthSentBack = monthWaiting.filter((e) => e.status === "sent_back").length;
    const otherMonths = [...new Set(waiting.map((e) => e.bill_date.slice(0, 7)).filter((m) => m !== month))].sort().reverse();
    return (<div>
      <PageHeader title={<>
            Welcome back, {user.full_name.split(" ")[0] ?? ""}
          </>} description="Here's where your bills stand. Only you and the founder can see them."/>

      <section className="mb-6 rounded-2xl border border-white bg-white/55 p-3 shadow-[0_1px_0_rgb(255_255_255),0_20px_50px_-30px_rgb(20_48_94/0.35)] backdrop-blur-sm sm:p-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-[21px] font-bold">Overview</h2>
            <p className="mt-1 text-sm text-muted">What you claimed in {monthLabel(month)}, and where each rupee is.</p>
          </div>
          <MonthPicker value={month} onChange={changeMonth}/>
        </div>

        <StatRow className="!mb-0">
          {FIGURES.map((f) => {
            const rows = (expenses ?? []).filter((e) => f.statuses.includes(e.status));
            const amount = rows.reduce((sum, e) => sum + Number(e.amount_inr), 0);
            return (<Stat key={f.label} icon={f.icon} tone={f.tone} label={f.label} sub={f.sub} value={loading ? <Skeleton className="h-7 w-24"/> : <Money value={amount} animate/>} foot={`${String(rows.length)} ${rows.length === 1 ? "bill" : "bills"}`}/>);
        })}
          <Stat icon={SheetIcon} tone="violet" label="Excel rows" sub="This month" value={loading ? <Skeleton className="h-7 w-16"/> : `${String(summary?.excel_rows ?? 0)} / ${String(summary?.row_limit ?? 16)}`} foot={summary && summary.excel_rows > summary.row_limit
            ? "Over; bills combined"
            : `${String(Math.max(0, (summary?.row_limit ?? 16) - (summary?.excel_rows ?? 0)))} left`}/>
        </StatRow>
      </section>

      <div className="stagger mb-6 grid gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Spending by day" description={`Bill dates in ${monthLabel(month)}`}/>
          <div className="p-5">
            <DailyBars month={month} expenses={expenses ?? []}/>
          </div>
        </Card>
        <Card>
          <CardHeader title="By category" description={`${monthLabel(month)}, largest first`}/>
          <div className="p-5">
            <ByCategory expenses={expenses ?? []}/>
          </div>
        </Card>
      </div>

      <div className="mb-6 space-y-3 empty:hidden">
        {offlineCount > 0 ? (<div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm shadow-card">
            <span>
              <strong>{offlineCount}</strong> offline {offlineCount === 1 ? "bill" : "bills"} saved on this device.
            </span>
            <Button type="button" size="sm" variant="secondary" busy={syncingOffline} onClick={() => void syncQueue()}>
              Sync now
            </Button>
          </div>) : null}
        {list.error ? <Notice tone="error">Could not load your expenses.</Notice> : null}
        {error ? <Notice tone="error">{error}</Notice> : null}
        {warning ? <Notice tone="warning">{warning}</Notice> : null}
        {otherMonths.length ? (<Notice tone="info">
            You have bills not sent yet in{" "}
            {otherMonths.map((m, i) => (<span key={m}>
                {i > 0 ? (i === otherMonths.length - 1 ? " and " : ", ") : null}
                <button type="button" onClick={() => { changeMonth(m); }} className="font-semibold text-brand-blue underline-offset-4 hover:underline">
                  {monthLabel(m)}
                </button>
              </span>))}
            .
          </Notice>) : null}
        {summary && summary.excel_rows > summary.row_limit ? (<Notice tone="warning">
            This month needs {summary.excel_rows} rows but the reimbursement form has {summary.row_limit}. XPNS will combine
            bills further in the Excel; every bill stays in the JSON.
          </Notice>) : null}
      </div>

      <Card>
        <CardHeader title="Bills" description={monthWaiting.length
            ? `${monthLabel(month)}: ${String(monthWaiting.length)} not sent yet${monthSentBack ? `, ${String(monthSentBack)} sent back to you` : ""}`
            : expenses?.length
                ? `${monthLabel(month)}: everything is sent.`
                : monthLabel(month)} action={<div className="flex flex-wrap items-center gap-2">
              <div ref={downloadBox} className="relative">
                <Button type="button" variant="secondary" size="sm" disabled={downloading !== null} aria-haspopup="menu" aria-expanded={downloadOpen} onClick={() => { setDownloadOpen((v) => !v); }}>
                  <DownloadIcon width={14} height={14}/>
                  {downloading ? "Preparing…" : "Download"}
                </Button>
                {downloadOpen ? (<div role="menu" className="pop-in absolute right-0 top-full z-30 mt-1.5 w-64 rounded-xl border border-line bg-surface p-1.5 shadow-overlay">
                    <button role="menuitem" type="button" onClick={() => void runDownload("excel")} className="flex w-full items-start justify-between gap-3 rounded-md px-3 py-2 text-left text-sm text-foreground hover:bg-sunken">
                      <span>
                        Excel file
                        <span className="block text-xs text-muted">The company form, every bill attached</span>
                      </span>
                      <span className="font-mono text-xs leading-5 text-subtle">.xlsx</span>
                    </button>
                    <button role="menuitem" type="button" onClick={() => void runDownload("pdf")} className="flex w-full items-start justify-between gap-3 rounded-md px-3 py-2 text-left text-sm text-foreground hover:bg-sunken">
                      <span>
                        PDF with every bill
                        <span className="block text-xs text-muted">To share or print: a page per bill</span>
                      </span>
                      <span className="font-mono text-xs leading-5 text-subtle">.pdf</span>
                    </button>
                    <button role="menuitem" type="button" onClick={() => void runDownload("json")} className="flex w-full items-start justify-between gap-3 rounded-md px-3 py-2 text-left text-sm text-foreground hover:bg-sunken">
                      <span>
                        JSON file
                        <span className="block text-xs text-muted">Raw data for accounting software</span>
                      </span>
                      <span className="font-mono text-xs leading-5 text-subtle">.json</span>
                    </button>
                  </div>) : null}
              </div>
              <ButtonLink to="/expenses/new" variant="secondary" size="sm" className="hidden md:inline-flex">
                Add a bill
              </ButtonLink>
            </div>}/>
        {expenses === null ? (<ListSkeleton />) : expenses.length === 0 ? (<Empty title={allExpenses?.length ? `No bills in ${monthLabel(month)}` : "No bills yet"} action={<ButtonLink to="/expenses/new">Add a bill</ButtonLink>}>
            {allExpenses?.length ? "Pick another month above, or add a bill dated in this one." : "Photograph a bill or upload a PDF. XPNS reads it and fills in the details."}
          </Empty>) : (<ExpenseTable expenses={expenses} actions={(e) => e.status === "draft" || e.status === "sent_back" ? (<Button type="button" variant="secondary" size="sm" onClick={() => void submit(e)}>
                  Submit
                </Button>) : null}/>)}
      </Card>
    </div>);
}
