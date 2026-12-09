import { useState } from "react";
import { AdminOnly } from "@/components/admin-only";
import { DownloadPanel } from "@/components/download-panel";
import { ExpenseTable } from "@/components/expense/expense-table";
import { Button } from "@/components/ui/button";
import { Card, Empty, PageHeader, SectionHeading, Stat, StatRow, Tabs } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/field";
import { AlertIcon, CheckCircleIcon, CheckIcon, ClockIcon, DownloadIcon, SendIcon, WalletIcon } from "@/components/ui/icons";
import { Money } from "@/components/ui/money";
import { Notice } from "@/components/ui/notice";
import { ListSkeleton } from "@/components/ui/skeleton";
import { ApiError, api, download, query } from "@/lib/api";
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
            await api.post(`/expenses/${expense.id}/review`, { action: "approve", note: "" });
            await list.mutate();
        }
        catch (err) {
            setError(err instanceof ApiError ? err.message : "Could not approve.");
        }
        finally {
            setApproving(null);
        }
    }
    const set = (patch) => { setFilters((f) => ({ ...f, ...patch })); };
    const filtered = Boolean(filters.user_id || filters.date_from || filters.date_to);
    const exportParams = { ...scope, status: tab === "all" ? undefined : tab };
    return (<div>
      <PageHeader title="Approvals" description="Every submitted bill from every person. Open a bill to see its photo before approving."/>

      <StatRow>
        {STAT_VIEWS.map((v) => {
            const { count, total, rows } = countOf(v.value);
            return (<Stat key={v.value} icon={v.icon} tone={v.tone} label={v.label} sub={v.sub} value={<Money value={total} animate/>} foot={everything ? `${String(count)} ${count === 1 ? "bill" : "bills"}` : "Loading"} trend={weeklyTrend(rows)} active={tab === v.value} onClick={() => { setTab(v.value); }}/>);
        })}
      </StatRow>

      <Card className="overflow-hidden">
        <Tabs label="Status" value={tab} onChange={setTab} items={TABS.map((t) => ({ ...t, count: everything ? countOf(t.value).count : null }))}/>
        <div className="grid grid-cols-2 items-center gap-2 border-b border-line bg-sunken/30 px-4 py-3 sm:flex sm:flex-wrap">
          <div className="col-span-2 sm:w-48">
            <Select aria-label="Person" value={filters.user_id} onChange={(e) => { set({ user_id: e.target.value }); }} className="h-9">
              <option value="">Everyone</option>
              {people.map((p) => (<option key={p.id} value={p.id}>
                  {p.full_name}
                </option>))}
            </Select>
          </div>
          <div className="sm:w-40">
            <Input aria-label="Bill date from" type="date" value={filters.date_from} onChange={(e) => { set({ date_from: e.target.value }); }} className="h-9"/>
          </div>
          <span className="hidden text-xs text-subtle sm:inline">to</span>
          <div className="sm:w-40">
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
          </div>) : shown === null ? (<ListSkeleton />) : shown.length === 0 ? (<Empty title={tab === "submitted" ? "Nothing waiting" : "No bills here"}>
            {tab === "submitted" ? "Every submitted bill has been reviewed." : "No bills match this view."}
          </Empty>) : (<ExpenseTable expenses={shown} showOwner actions={(e) => e.status === "submitted" && !e.possible_duplicate_of ? (<Button type="button" variant="secondary" className="h-9" busy={approving === e.id} onClick={() => void approve(e)}>
                  <CheckIcon /> Approve
                </Button>) : null}/>)}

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

      <SectionHeading title="Reimbursement forms" description="Each person's Excel for the year, filled from their approved and paid bills."/>
      <DownloadPanel people={people}/>
    </div>);
}
