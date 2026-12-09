import { useState } from "react";

import { AdminOnly } from "@/components/admin-only";
import { DownloadPanel } from "@/components/download-panel";
import { ExpenseTable } from "@/components/expense/expense-table";
import { Button } from "@/components/ui/button";
import { Card, Empty, PageHeader } from "@/components/ui/card";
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

      <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => { setTab("submitted"); }}
          aria-pressed={tab === "submitted"}
          className={`rounded-xl border p-4 text-left shadow-card transition-colors sm:p-6 ${tab === "submitted" ? "brand-panel border-transparent text-white" : "border-line bg-surface hover:border-line-strong"}`}
        >
          <p className={`text-xs ${tab === "submitted" ? "text-white/60" : "text-muted"}`}>Waiting for approval</p>
          <p className="mt-2 flex flex-wrap items-baseline gap-x-3">
            <span className="text-[22px] font-semibold tracking-[-0.03em] sm:text-[30px]"><Money value={waiting.total} /></span>
            <span className={`text-sm tabular ${tab === "submitted" ? "text-white/55" : "text-muted"}`}>
              {waiting.count} {waiting.count === 1 ? "bill" : "bills"}
            </span>
          </p>
        </button>
        <button
          type="button"
          onClick={() => { setTab("approved"); }}
          aria-pressed={tab === "approved"}
          className={`rounded-xl border p-4 text-left shadow-card transition-colors sm:p-6 ${tab === "approved" ? "brand-panel border-transparent text-white" : "border-line bg-surface hover:border-line-strong"}`}
        >
          <p className={`text-xs ${tab === "approved" ? "text-white/60" : "text-muted"}`}>Approved, to pay</p>
          <p className="mt-2 flex flex-wrap items-baseline gap-x-3">
            <span className="text-[22px] font-semibold tracking-[-0.03em] sm:text-[30px]"><Money value={toPay.total} /></span>
            <span className={`text-sm tabular ${tab === "approved" ? "text-white/55" : "text-muted"}`}>
              {toPay.count} {toPay.count === 1 ? "bill" : "bills"}
            </span>
          </p>
        </button>
      </div>

      <Card className="mb-10 overflow-hidden">
        <div className="border-b border-line px-4 pt-3">
          <nav className="-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none]" aria-label="Status">
            {TABS.map((t) => {
              const active = tab === t.value;
              const { count } = countOf(t.value);
              return (
                <button
                  key={t.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => { setTab(t.value); }}
                  className={`flex shrink-0 items-center gap-2 border-b-2 px-3 pb-3 pt-1.5 text-sm transition-colors ${
                    active ? "border-accent font-medium text-foreground" : "border-transparent text-muted hover:text-foreground"
                  }`}
                >
                  {t.label}
                  <span className={`text-xs tabular ${active ? "text-accent" : "text-subtle"}`}>{everything ? count : "–"}</span>
                </button>
              );
            })}
          </nav>
        </div>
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

      <div className="mb-4 border-b border-line pb-3">
        <h2 className="text-base font-semibold tracking-[-0.01em]">Reimbursement forms</h2>
        <p className="mt-0.5 text-sm text-muted">Each person&apos;s Excel for the year, filled from their approved and paid bills.</p>
      </div>
      <DownloadPanel people={people} />
    </div>
  );
}
