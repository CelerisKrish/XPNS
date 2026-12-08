import { useState } from "react";

import { useUser } from "@/components/auth";
import { ExpenseTable } from "@/components/expense/expense-table";
import { MonthPicker } from "@/components/month-picker";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, Empty, PageHeader } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { ApiError, api, query } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { currentMonth, formatINR } from "@/lib/format";
import type { Expense, ExpenseResult, MonthSummary } from "@/lib/types";

function Stat({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="px-5 py-5">
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-2 font-semibold tracking-[-0.02em] tabular ${strong ? "text-[26px] text-accent" : "text-xl"}`}>{value}</p>
    </div>
  );
}

export default function MyExpensesPage() {
  const user = useUser();
  const [month, setMonth] = useState(currentMonth());
  const [message, setMessage] = useState<{ tone: "error" | "warning" | "success"; text: string } | null>(null);
  const list = useApi<Expense[]>(`/expenses${query({ user_id: user.id, month })}`);
  const months = useApi<MonthSummary[]>(`/expenses/summary${query({ year: month.slice(0, 4) })}`);
  const expenses = list.data ?? null;
  const summary = months.data?.find((m) => m.month === month) ?? null;
  const load = async () => {
    await Promise.all([list.mutate(), months.mutate()]);
  };

  async function submit(expense: Expense) {
    setMessage(null);
    try {
      const result = await api.post<ExpenseResult>(`/expenses/${expense.id}/submit`);
      setMessage(
        result.warnings.length ? { tone: "warning", text: result.warnings.join(" ") } : { tone: "success", text: "Submitted for approval." },
      );
      await load();
    } catch (err) {
      setMessage({ tone: "error", text: err instanceof ApiError ? err.message : "Could not submit." });
    }
  }

  const amount = (status: string) => formatINR(summary?.by_status[status as keyof MonthSummary["by_status"]] ?? 0);
  const waiting = expenses?.filter((e) => e.status === "draft" || e.status === "sent_back") ?? [];

  return (
    <div>
      <PageHeader
        eyebrow={`Hello, ${user.full_name.split(" ")[0] ?? ""}`}
        title="My expenses"
        description="Only you and the founder can see these."
        actions={
          <>
            <MonthPicker value={month} onChange={setMonth} />
            <ButtonLink to="/expenses/new" className="hidden md:inline-flex">
              Add a bill
            </ButtonLink>
          </>
        }
      />

      <Card className="mb-8 grid grid-cols-2 divide-line sm:grid-cols-4 sm:divide-x">
        <Stat label="Claimed this month" value={formatINR(summary?.total_inr ?? 0)} strong />
        <Stat label="Waiting for approval" value={amount("submitted")} />
        <Stat label="Approved, not yet paid" value={amount("approved")} />
        <Stat label="Paid to you" value={amount("paid")} />
      </Card>

      {list.error ? (
        <div className="mb-4">
          <Notice tone="error">Could not load your expenses.</Notice>
        </div>
      ) : null}
      {message ? (
        <div className="mb-4">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      ) : null}
      {summary && summary.excel_rows > summary.row_limit ? (
        <div className="mb-4">
          <Notice tone="warning">
            This month needs {summary.excel_rows} rows but the reimbursement form has {summary.row_limit}. XPNS will combine
            bills further in the Excel; every bill stays in the JSON.
          </Notice>
        </div>
      ) : null}
      {waiting.length ? (
        <div className="mb-4">
          <Notice tone="info">
            {waiting.length} {waiting.length === 1 ? "bill is" : "bills are"} not submitted yet.
          </Notice>
        </div>
      ) : null}

      <Card>
        {expenses === null ? (
          <Empty title="Loading…" />
        ) : expenses.length === 0 ? (
          <Empty title="No bills this month" action={<ButtonLink to="/expenses/new">Add a bill</ButtonLink>}>
            Photograph a bill or upload a PDF. XPNS reads it and fills in the details.
          </Empty>
        ) : (
          <ExpenseTable
            expenses={expenses}
            actions={(e) =>
              e.status === "draft" || e.status === "sent_back" ? (
                <Button type="button" variant="secondary" onClick={() => void submit(e)}>
                  Submit
                </Button>
              ) : null
            }
          />
        )}
      </Card>
      {summary ? (
        <p className="mt-3 text-xs text-muted">
          Excel rows used this month: {Math.min(summary.excel_rows, summary.row_limit)} of {summary.row_limit}.
        </p>
      ) : null}
    </div>
  );
}
