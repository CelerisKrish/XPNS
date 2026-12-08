import { useState } from "react";

import { AdminOnly } from "@/components/admin-only";
import { DownloadPanel } from "@/components/download-panel";
import { ExpenseTable } from "@/components/expense/expense-table";
import { Button } from "@/components/ui/button";
import { Card, Empty, PageHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { ApiError, api, download, query } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { STATUS_LABEL, formatINR } from "@/lib/format";
import type { Expense, ExpenseStatus, User } from "@/lib/types";

const STATUSES: ExpenseStatus[] = ["submitted", "sent_back", "approved", "paid", "rejected"];

export default function ApprovalsPage() {
  return (
    <AdminOnly>
      <Approvals />
    </AdminOnly>
  );
}

function Approvals() {
  const [filters, setFilters] = useState({ user_id: "", status: "submitted", date_from: "", date_to: "" });
  const [error, setError] = useState<string | null>(null);
  const people = useApi<User[]>("/users").data ?? [];
  const params = () => ({
    user_id: filters.user_id || undefined,
    status: filters.status || undefined,
    date_from: filters.date_from || undefined,
    date_to: filters.date_to || undefined,
  });
  const list = useApi<Expense[]>(`/expenses${query(params())}`);
  const expenses = list.data ?? null;
  const load = async () => {
    await list.mutate();
  };

  async function approve(expense: Expense) {
    setError(null);
    try {
      await api.post(`/expenses/${expense.id}/review`, { action: "approve", note: "" });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not approve.");
    }
  }

  const set = (patch: Partial<typeof filters>) => { setFilters((f) => ({ ...f, ...patch })); };
  const total = expenses?.reduce((sum, e) => sum + Number(e.amount_inr), 0) ?? 0;

  return (
    <div>
      <PageHeader title="Approvals" description="Every submitted bill from every person. Open a bill to see its photo before approving." />

      <Card className="mb-4 grid gap-4 p-4 sm:grid-cols-4">
        <Field label="Person">
          <Select value={filters.user_id} onChange={(e) => { set({ user_id: e.target.value }); }}>
            <option value="">Everyone</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Status">
          <Select value={filters.status} onChange={(e) => { set({ status: e.target.value }); }}>
            <option value="">Any status</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Bill date from">
          <Input type="date" value={filters.date_from} onChange={(e) => { set({ date_from: e.target.value }); }} />
        </Field>
        <Field label="Bill date to">
          <Input type="date" value={filters.date_to} min={filters.date_from} onChange={(e) => { set({ date_to: e.target.value }); }} />
        </Field>
      </Card>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-muted">
          {expenses ? `${expenses.length} bills · ${formatINR(total)}` : "Loading…"}
        </span>
        <Button
          type="button"
          variant="secondary"
          disabled={!expenses?.length}
          onClick={() => void download(`/exports/json${query(params())}`, "XPNS-expenses.json").catch(() => { setError("Download failed."); })}
        >
          Download these as JSON
        </Button>
      </div>

      {error ? (
        <div className="mb-4">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}

      <Card className="mb-10">
        {expenses === null ? (
          <Empty title="Loading…" />
        ) : expenses.length === 0 ? (
          <Empty title="Nothing here">{filters.status === "submitted" ? "No bills are waiting for approval." : "No bills match these filters."}</Empty>
        ) : (
          <ExpenseTable
            expenses={expenses}
            showOwner
            actions={(e) =>
              e.status === "submitted" && !e.possible_duplicate_of ? (
                <Button type="button" variant="secondary" onClick={() => void approve(e)}>
                  Approve
                </Button>
              ) : null
            }
          />
        )}
      </Card>

      <h2 className="mb-3 text-base font-semibold">Reimbursement forms</h2>
      <DownloadPanel people={people} />
    </div>
  );
}
