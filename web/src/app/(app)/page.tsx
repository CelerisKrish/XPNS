"use client";

import Link from "next/link";
import { useState } from "react";

import { useUser } from "@/components/auth";
import { ExpenseTable } from "@/components/expense/expense-table";
import { MonthPicker } from "@/components/month-picker";
import { Button } from "@/components/ui/button";
import { Card, Empty, PageHeader } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { ApiError, api, query } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { currentMonth, formatINR } from "@/lib/format";
import type { Expense, ExpenseResult, MonthSummary } from "@/lib/types";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-5 py-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular">{value}</p>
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
        title="My expenses"
        description="Only you and the founder can see these."
        actions={
          <>
            <MonthPicker value={month} onChange={setMonth} />
            <Link href="/expenses/new">
              <Button type="button">Add a bill</Button>
            </Link>
          </>
        }
      />

      <Card className="mb-6 grid grid-cols-2 divide-line sm:grid-cols-4 sm:divide-x">
        <Stat label="Claimed this month" value={formatINR(summary?.total_inr ?? 0)} />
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
          <Empty title="No bills this month">Add a bill with a photo, a PDF, or by hand.</Empty>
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
