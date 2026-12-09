import { useState } from "react";

import { AdminOnly } from "@/components/admin-only";
import { DownloadPanel } from "@/components/download-panel";
import { ExpenseTable } from "@/components/expense/expense-table";
import { Button } from "@/components/ui/button";
import { Card, Empty, PageHeader, SectionHeading, Stat, StatRow, Tabs } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/field";
import { CheckIcon, DownloadIcon } from "@/components/ui/icons";
import { Money } from "@/components/ui/money";
import { Notice } from "@/components/ui/notice";
import { ListSkeleton } from "@/components/ui/skeleton";
import { ApiError, api, download, query } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import type { Expense, ExpenseStatus, User } from "@/lib/types";

type Tab = ExpenseStatus | "all";

const TABS: { value: Tab; label: string }[] = [
  { value: "submitted", label: "Waiting" },
  { value: "sent_back", label: "Sent back" },
  { value: "approved", label: "To pay" },
  { value: "paid", label: "Paid" },
  { value: "rejected", label: "Rejected" },
  { value: "all", label: "All" },
];

export default function ApprovalsPage() {
  return (
    <AdminOnly>
      <Approvals />
    </AdminOnly>
  );
}

function Approvals() {
  const [tab, setTab] = useState<Tab>("submitted");
  const [filters, setFilters] = useState({ user_id: "", date_from: "", date_to: "" });
  const [error, setError] = useState<string | null>(null);
  const [approving, setApproving] = useState<number | null>(null);
  const people = useApi<User[]>("/users").data ?? [];
  const scope = {
    user_id: filters.user_id || undefined,
    date_from: filters.date_from || undefined,
    date_to: filters.date_to || undefined,
  };
  // Drafts are private to the employee until submitted, so the founder's view starts at "submitted".
  const list = useApi<Expense[]>(`/expenses${query(scope)}`);
  const everything = list.data?.filter((e) => e.status !== "draft") ?? null;
  const shown = everything?.filter((e) => tab === "all" || e.status === tab) ?? null;

  const countOf = (value: Tab) => {
    const rows = everything?.filter((e) => value === "all" || e.status === value) ?? [];
    return { count: rows.length, total: rows.reduce((sum, e) => sum + Number(e.amount_inr), 0) };
  };
  const waiting = countOf("submitted");
  const toPay = countOf("approved");
  const paid = countOf("paid");

  async function approve(expense: Expense) {
    setError(null);
    setApproving(expense.id);
    try {
      await api.post(`/expenses/${expense.id}/review`, { action: "approve", note: "" });
      await list.mutate();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not approve.");
    } finally {
      setApproving(null);
    }
  }

  const set = (patch: Partial<typeof filters>) => { setFilters((f) => ({ ...f, ...patch })); };
  const filtered = Boolean(filters.user_id || filters.date_from || filters.date_to);
  const exportParams = { ...scope, status: tab === "all" ? undefined : tab };

  return (
    <div>
      <PageHeader
        eyebrow="Founder"
        title="Approvals"
        description="Every submitted bill from every person. Open a bill to see its photo before approving."
      />

      <StatRow>
        <Stat
          label="Waiting for approval"
          value={<Money value={waiting.total} />}
          detail={`${String(waiting.count)} ${waiting.count === 1 ? "bill" : "bills"}`}
          active={tab === "submitted"}
          onClick={() => { setTab("submitted"); }}
        />
        <Stat
          label="Approved, to pay"
          value={<Money value={toPay.total} />}
          detail={`${String(toPay.count)} ${toPay.count === 1 ? "bill" : "bills"}`}
          active={tab === "approved"}
          onClick={() => { setTab("approved"); }}
        />
        <Stat
          label="Paid"
          value={<Money value={paid.total} />}
          detail={`${String(paid.count)} ${paid.count === 1 ? "bill" : "bills"}`}
          active={tab === "paid"}
          onClick={() => { setTab("paid"); }}
        />
      </StatRow>

      <Card className="overflow-hidden">
        <Tabs
          label="Status"
          value={tab}
          onChange={setTab}
          items={TABS.map((t) => ({ ...t, count: everything ? countOf(t.value).count : null }))}
        />
        <div className="grid grid-cols-2 items-center gap-2 border-b border-line bg-sunken/30 px-4 py-3 sm:flex sm:flex-wrap">
          <div className="col-span-2 sm:w-48">
            <Select
              aria-label="Person"
              value={filters.user_id}
              onChange={(e) => { set({ user_id: e.target.value }); }}
              className="h-9"
            >
              <option value="">Everyone</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name}
                </option>
              ))}
            </Select>
          </div>
          <div className="sm:w-40">
            <Input
              aria-label="Bill date from"
              type="date"
              value={filters.date_from}
              onChange={(e) => { set({ date_from: e.target.value }); }}
              className="h-9"
            />
          </div>
          <span className="hidden text-xs text-subtle sm:inline">to</span>
          <div className="sm:w-40">
            <Input
              aria-label="Bill date to"
              type="date"
              value={filters.date_to}
              min={filters.date_from}
              onChange={(e) => { set({ date_to: e.target.value }); }}
              className="h-9"
            />
          </div>
            {filtered ? (
              <Button type="button" variant="ghost" className="h-9" onClick={() => { setFilters({ user_id: "", date_from: "", date_to: "" }); }}>
                Clear
              </Button>
            ) : null}
        </div>

        {error ? (
          <div className="border-b border-line p-4">
            <Notice tone="error">{error}</Notice>
          </div>
        ) : null}

        {list.error ? (
          <div className="p-4">
            <Notice tone="error">Could not load the bills.</Notice>
          </div>
        ) : shown === null ? (
          <ListSkeleton />
        ) : shown.length === 0 ? (
          <Empty title={tab === "submitted" ? "Nothing waiting" : "No bills here"}>
            {tab === "submitted" ? "Every submitted bill has been reviewed." : "No bills match this view."}
          </Empty>
        ) : (
          <ExpenseTable
            expenses={shown}
            showOwner
            actions={(e) =>
              e.status === "submitted" && !e.possible_duplicate_of ? (
                <Button type="button" variant="secondary" className="h-9" busy={approving === e.id} onClick={() => void approve(e)}>
                  <CheckIcon /> Approve
                </Button>
              ) : null
            }
          />
        )}

        {shown?.length ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-sunken/30 px-4 py-3 text-sm">
            <span className="text-muted tabular">
              {shown.length} {shown.length === 1 ? "bill" : "bills"} · <Money value={shown.reduce((sum, e) => sum + Number(e.amount_inr), 0)} />
            </span>
            <Button
              type="button"
              variant="ghost"
              className="h-9"
              onClick={() =>
                void download(`/exports/json${query(exportParams)}`, "XPNS-expenses.json").catch(() => {
                  setError("Download failed.");
                })
              }
            >
              <DownloadIcon /> Download as JSON
            </Button>
          </div>
        ) : null}
      </Card>

      <SectionHeading title="Reimbursement forms" description="Each person's Excel for the year, filled from their approved and paid bills." />
      <DownloadPanel people={people} />
    </div>
  );
}
