import { useState } from "react";

import { useUser } from "@/components/auth";
import { ExpenseTable } from "@/components/expense/expense-table";
import { MonthPicker } from "@/components/month-picker";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardHeader, Empty, PageHeader } from "@/components/ui/card";
import { Money } from "@/components/ui/money";
import { Notice } from "@/components/ui/notice";
import { ListSkeleton, Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { ApiError, api, query } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { currentMonth, formatINR, monthLabel, todayISO } from "@/lib/format";
import type { Expense, ExpenseResult, ExpenseStatus, MonthSummary } from "@/lib/types";

function greeting(): string {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

/** Where this month's money is, as one ruled bar split by stage. */
const STAGES: { status: ExpenseStatus; label: string; tone: string }[] = [
  { status: "draft", label: "Not sent", tone: "bg-line-strong" },
  { status: "sent_back", label: "Sent back", tone: "bg-warning/70" },
  { status: "submitted", label: "Waiting", tone: "bg-accent/40" },
  { status: "approved", label: "Approved", tone: "bg-accent" },
  { status: "paid", label: "Paid", tone: "bg-success" },
];

function StageBar({ summary }: { summary: MonthSummary | null }) {
  const values = STAGES.map((s) => ({ ...s, amount: Number(summary?.by_status[s.status] ?? 0) })).filter((s) => s.amount > 0);
  const total = values.reduce((sum, s) => sum + s.amount, 0);
  return (
    <div>
      <div className="flex h-2 gap-[3px] overflow-hidden rounded-full bg-sunken">
        {values.map((s) => (
          <span key={s.status} className={`grow-x h-full ${s.tone}`} style={{ width: `${String((s.amount / total) * 100)}%` }} />
        ))}
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:flex-wrap">
        {(values.length ? values : STAGES.slice(2, 5).map((s) => ({ ...s, amount: 0 }))).map((s) => (
          <div key={s.status} className="min-w-0">
            <dt className="flex items-center gap-2 text-xs text-muted">
              <span className={`size-2 rounded-full ${s.tone}`} aria-hidden="true" />
              {s.label}
            </dt>
            <dd className="mt-0.5 text-sm font-medium">
              <Money value={s.amount} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** One bar per day of the month, so a heavy trip week is visible at a glance. */
function DailyBars({ month, expenses }: { month: string; expenses: Expense[] }) {
  const [y = 1970, m = 1] = month.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  const perDay = Array.from({ length: days }, () => 0);
  for (const e of expenses) {
    const day = Number(e.bill_date.slice(8, 10)) - 1;
    if (e.bill_date.startsWith(month)) perDay[day] = (perDay[day] ?? 0) + Number(e.amount_inr);
  }
  const max = Math.max(...perDay, 1);
  const today = todayISO().startsWith(month) ? Number(todayISO().slice(8, 10)) : 0;
  return (
    <div>
      <div className="flex h-24 items-end gap-[3px]" role="img" aria-label="Amount spent on each day of the month">
        {perDay.map((amount, i) => (
          <span
            key={i}
            title={amount ? `${String(i + 1)}: ${formatINR(amount)}` : undefined}
            className={`rise-y flex-1 rounded-t-[2px] ${amount ? "bg-accent" : i + 1 === today ? "bg-line-strong" : "bg-line"}`}
            style={{ height: amount ? `${String(Math.max(8, (amount / max) * 100))}%` : "3px", animationDelay: `${String(i * 12)}ms` }}
          />
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-subtle tabular">
        <span>1</span>
        <span>{Math.round(days / 2)}</span>
        <span>{days}</span>
      </div>
    </div>
  );
}

/** The 16 lines of the month's reimbursement sheet, filled as bills are approved. */
function SheetRows({ used, limit }: { used: number; limit: number }) {
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs">
        <span className="text-muted">Excel rows this month</span>
        <span className={`font-medium tabular ${used > limit ? "text-warning" : ""}`}>
          {used} / {limit}
        </span>
      </div>
      <div className="mt-2 grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${String(limit)}, minmax(0, 1fr))` }} aria-hidden="true">
        {Array.from({ length: limit }, (_, i) => (
          <span key={i} className={`h-3 rounded-[2px] ${i < used ? "bg-ink" : "border border-line-strong/70"}`} />
        ))}
      </div>
    </div>
  );
}

export default function MyExpensesPage() {
  const user = useUser();
  const toast = useToast();
  const [month, setMonth] = useState(currentMonth());
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const list = useApi<Expense[]>(`/expenses${query({ user_id: user.id, month })}`);
  const months = useApi<MonthSummary[]>(`/expenses/summary${query({ year: month.slice(0, 4) })}`);
  const expenses = list.data ?? null;
  const summary = months.data?.find((m) => m.month === month) ?? null;
  const loading = expenses === null || months.data === undefined;

  async function submit(expense: Expense) {
    setError(null);
    setWarning(null);
    try {
      const result = await api.post<ExpenseResult>(`/expenses/${String(expense.id)}/submit`);
      if (result.warnings.length) setWarning(result.warnings.join(" "));
      else toast(`${expense.paid_to} sent for approval.`);
      await Promise.all([list.mutate(), months.mutate()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not submit.");
    }
  }

  const waiting = expenses?.filter((e) => e.status === "draft" || e.status === "sent_back") ?? [];
  const sentBack = waiting.filter((e) => e.status === "sent_back").length;

  return (
    <div>
      <PageHeader
        eyebrow={`${greeting()}, ${user.full_name.split(" ")[0] ?? ""}`}
        title="My expenses"
        description="Only you and the founder can see these."
        actions={<MonthPicker value={month} onChange={setMonth} />}
      />

      <Card className="mb-6 grid overflow-hidden lg:grid-cols-[1.1fr_1fr]">
        <div className="p-6 sm:p-7">
          <p className="text-[13px] text-muted">Claimed in {monthLabel(month)}</p>
          {loading ? (
            <Skeleton className="mt-3 h-11 w-48" />
          ) : (
            <p className="mt-2 text-[40px] font-semibold leading-none tracking-[-0.035em] sm:text-[46px]">
              <Money value={summary?.total_inr ?? 0} />
            </p>
          )}
          <p className="mt-2 text-sm text-muted">
            {summary?.count ? `${String(summary.count)} ${summary.count === 1 ? "bill" : "bills"}` : "No bills yet"}
          </p>
          <div className="mt-7">
            <StageBar summary={summary} />
          </div>
        </div>
        <div className="flex flex-col justify-between gap-7 border-t border-line bg-sunken/35 p-6 sm:p-7 lg:border-l lg:border-t-0">
          <div>
            <p className="mb-3 text-[13px] text-muted">Day by day</p>
            <DailyBars month={month} expenses={expenses ?? []} />
          </div>
          <SheetRows used={summary?.excel_rows ?? 0} limit={summary?.row_limit ?? 16} />
        </div>
      </Card>

      <div className="mb-6 space-y-3 empty:hidden">
        {list.error ? <Notice tone="error">Could not load your expenses.</Notice> : null}
        {error ? <Notice tone="error">{error}</Notice> : null}
        {warning ? <Notice tone="warning">{warning}</Notice> : null}
        {summary && summary.excel_rows > summary.row_limit ? (
          <Notice tone="warning">
            This month needs {summary.excel_rows} rows but the reimbursement form has {summary.row_limit}. XPNS will combine
            bills further in the Excel; every bill stays in the JSON.
          </Notice>
        ) : null}
      </div>

      <Card>
        <CardHeader
          title="Bills"
          description={
            waiting.length
              ? `${String(waiting.length)} not sent yet${sentBack ? `, ${String(sentBack)} sent back to you` : ""}`
              : expenses?.length
                ? "Everything is sent."
                : undefined
          }
          action={
            <ButtonLink to="/expenses/new" variant="secondary" size="sm" className="hidden md:inline-flex">
              Add a bill
            </ButtonLink>
          }
        />
        {expenses === null ? (
          <ListSkeleton />
        ) : expenses.length === 0 ? (
          <Empty title={`No bills in ${monthLabel(month)}`} action={<ButtonLink to="/expenses/new">Add a bill</ButtonLink>}>
            Photograph a bill or upload a PDF. XPNS reads it and fills in the details.
          </Empty>
        ) : (
          <ExpenseTable
            expenses={expenses}
            actions={(e) =>
              e.status === "draft" || e.status === "sent_back" ? (
                <Button type="button" variant="secondary" size="sm" onClick={() => void submit(e)}>
                  Submit
                </Button>
              ) : null
            }
          />
        )}
      </Card>
    </div>
  );
}
