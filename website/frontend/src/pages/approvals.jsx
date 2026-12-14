import { useState } from "react";
import { AdminOnly } from "@/components/admin-only";
import { BillCheckLine } from "@/components/expense/bill-check";
import { RiskLine } from "@/components/expense/bill-risk";
import { ExpenseTable } from "@/components/expense/expense-table";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, Empty, PageHeader, Stat, StatRow, Tabs } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/field";
import { AlertIcon, CheckCircleIcon, CheckIcon, ClockIcon, DownloadIcon, EyeIcon, SendIcon, WalletIcon } from "@/components/ui/icons";
import { Money } from "@/components/ui/money";
import { Notice } from "@/components/ui/notice";
import { Skeleton, TableSkeleton } from "@/components/ui/skeleton";
import { ApiError, api, download, query } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { weeklyTrend } from "@/lib/trend";
import { useApi } from "@/lib/use-api";
const TABS = [
    { value: "submitted", label: "Waiting" },
    { value: "sent_back", label: "Sent back" },
    { value: "approved", label: "To pay" },
    { value: "paid", label: "Paid" },
    { value: "rejected", label: "Rejected" },
    { value: "all", label: "All" },
];
const STAT_VIEWS = [
    { value: "submitted", label: "Waiting", sub: "To review", icon: ClockIcon, tone: "cyan" },
    { value: "sent_back", label: "Sent back", sub: "To the employee", icon: AlertIcon, tone: "amber" },
    { value: "approved", label: "To pay", sub: "Approved", icon: WalletIcon, tone: "blue" },
    { value: "paid", label: "Paid", sub: "Reimbursed", icon: CheckCircleIcon, tone: "green" },
    { value: "rejected", label: "Rejected", sub: "Not reimbursed", icon: SendIcon, tone: "red" },
];
export default function ApprovalsPage() {
    return (<AdminOnly>
      <Approvals />
    </AdminOnly>);
}
function Approvals() {
    const [tab, setTab] = useState("submitted");
    const [filters, setFilters] = useState({ user_id: "", date_from: "", date_to: "" });
    const [error, setError] = useState(null);
    const [approving, setApproving] = useState(null);
    const [confirming, setConfirming] = useState(null);
    const people = useApi("/users").data ?? [];
    const scope = {
        user_id: filters.user_id || undefined,
        date_from: filters.date_from || undefined,
        date_to: filters.date_to || undefined,
    };
    // Drafts are private to the employee until submitted, so the founder's view starts at "submitted".
    const list = useApi(`/expenses${query(scope)}`);
    const everything = list.data?.filter((e) => e.status !== "draft") ?? null;
    const shown = everything?.filter((e) => tab === "all" || e.status === tab) ?? null;
    const countOf = (value) => {
        const rows = everything?.filter((e) => value === "all" || e.status === value) ?? [];
        return { count: rows.length, total: rows.reduce((sum, e) => sum + Number(e.amount_inr), 0), rows };
    };
    async function approve(expense) {
        setError(null);
        setApproving(expense.id);
        try {
            await api.post(`/expenses/${expense.id}/review`, { action: "approve", note: "", version: expense.updated_at });
            await list.mutate();
            setConfirming(null);
        }
        catch (err) {
            setConfirming(null);
            setError(err instanceof ApiError ? err.message : "Could not approve.");
            // Someone else acted on it, or it changed: show the list as it is now.
            if (err instanceof ApiError && err.status === 409)
                await list.mutate();
        }
        finally {
            setApproving(null);
        }
    }
    const set = (patch) => { setFilters((f) => ({ ...f, ...patch })); };
    const filtered = Boolean(filters.user_id || filters.date_from || filters.date_to);
    const exportParams = { ...scope, status: tab === "all" ? undefined : tab };
    return (<div>
      <PageHeader title="Approvals" description="Every submitted bill from every person. Bills that match their photo can be approved here; the rest open for a look first."/>

      {/* On a phone the tabs below carry the same counts, so the queue comes first. */}
      <StatRow className="max-sm:hidden">
        {STAT_VIEWS.map((v) => {
            const { count, total, rows } = countOf(v.value);
            return (<Stat key={v.value} icon={v.icon} tone={v.tone} label={v.label} sub={v.sub} value={everything ? <Money value={total}/> : <Skeleton className="mt-1 h-6 w-28"/>} foot={everything ? `${String(count)} ${count === 1 ? "bill" : "bills"}` : "Loading"} trend={weeklyTrend(rows)} active={tab === v.value} onClick={() => { setTab(v.value); }}/>);
        })}
      </StatRow>

      <Card className="overflow-hidden">
        <Tabs label="Status" value={tab} onChange={setTab} items={TABS.map((t) => ({ ...t, count: everything ? countOf(t.value).count : null }))}/>
        <div className="grid grid-cols-2 items-end gap-2 border-b border-line bg-sunken/30 px-4 py-3 sm:flex sm:flex-wrap sm:items-center">
          <div className="col-span-2 sm:w-48">
            <Select aria-label="Person" value={filters.user_id} onChange={(e) => { set({ user_id: e.target.value }); }} className="h-9">
              <option value="">Everyone</option>
              {people.map((p) => (<option key={p.id} value={p.id}>
                  {p.full_name}
                </option>))}
            </Select>
          </div>
          <div className="sm:w-40">
            {/* Phones show an empty date field as a blank box, and the "to" between the two is
                hidden there, so each gets a small label of its own. */}
            <span className="mb-1 block text-xs text-subtle sm:hidden">From</span>
            <Input aria-label="Bill date from" type="date" value={filters.date_from} onChange={(e) => { set({ date_from: e.target.value }); }} className="h-9"/>
          </div>
          <span className="hidden text-xs text-subtle sm:inline">to</span>
          <div className="sm:w-40">
            {/* Phones show an empty date field as a blank box, and the "to" between the two is
                hidden there, so each gets a small label of its own. */}
            <span className="mb-1 block text-xs text-subtle sm:hidden">To</span>
            <Input aria-label="Bill date to" type="date" value={filters.date_to} min={filters.date_from} onChange={(e) => { set({ date_to: e.target.value }); }} className="h-9"/>
          </div>
            {filtered ? (<Button type="button" variant="ghost" className="h-9" onClick={() => { setFilters({ user_id: "", date_from: "", date_to: "" }); }}>
                Clear
              </Button>) : null}
        </div>

        {error ? (<div className="border-b border-line p-4">
            <Notice tone="error">{error}</Notice>
          </div>) : null}

        {list.error ? (<div className="p-4">
            <Notice tone="error">Could not load the bills.</Notice>
          </div>) : shown === null ? (<TableSkeleton />) : shown.length === 0 ? (<Empty title={tab === "submitted" ? "Nothing waiting" : "No bills here"}>
            {tab === "submitted" ? "Every submitted bill has been reviewed." : "No bills match this view."}
          </Empty>) : (<ExpenseTable expenses={shown} showOwner showCheck actions={(e) => {
                if (e.status !== "submitted")
                    return null;
                // Approval locks the bill, so only a claim that matches its own bill, with no sign of
                // a fake, is approved from the list; anything else is opened and looked at first.
                if (!e.possible_duplicate_of && e.bill_check?.state === "match" && (e.bill_authenticity?.level ?? "low") === "low") {
                    return (<Button type="button" variant="secondary" className="h-9" busy={approving === e.id} onClick={() => { setConfirming(e); }}>
                      <CheckIcon /> Approve
                    </Button>);
                }
                return (<ButtonLink to={`/expenses/${String(e.id)}`} variant="ghost" className="h-9">
                    <EyeIcon /> Review
                  </ButtonLink>);
            }}/>)}

        {shown?.length ? (<div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-sunken/30 px-4 py-3 text-sm">
            <span className="text-muted tabular">
              {shown.length} {shown.length === 1 ? "bill" : "bills"} · <Money value={shown.reduce((sum, e) => sum + Number(e.amount_inr), 0)}/>
            </span>
            <Button type="button" variant="ghost" className="h-9" onClick={() => void download(`/exports/json${query(exportParams)}`, "XPNS-expenses.json").catch(() => {
                setError("Download failed.");
            })}>
              <DownloadIcon /> Download as JSON
            </Button>
          </div>) : null}
      </Card>

      {confirming ? (<Dialog title={`Approve ${confirming.owner_name}'s bill from ${confirming.paid_to}?`} description={<>
              <Money value={confirming.amount_inr}/> · {formatDate(confirming.bill_date)}. Approving locks this bill and its file. You can reopen it with a reason until it is paid.
            </>} confirm="Approve" busy={approving === confirming.id} onConfirm={() => approve(confirming)} onClose={() => { setConfirming(null); }}>
          <BillCheckLine check={confirming.bill_check}/>
          <RiskLine risk={confirming.bill_authenticity}/>
        </Dialog>) : null}
    </div>);
}
