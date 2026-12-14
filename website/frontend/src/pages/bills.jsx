import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { useUser } from "@/components/auth";
import { ExpenseTable } from "@/components/expense/expense-table";
import { MonthPicker } from "@/components/month-picker";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, Empty, PageHeader } from "@/components/ui/card";
import { Select } from "@/components/ui/field";
import { DownloadIcon } from "@/components/ui/icons";
import { Money } from "@/components/ui/money";
import { Notice } from "@/components/ui/notice";
import { ListSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { ApiError, api, download, query } from "@/lib/api";
import { currentMonth, monthLabel } from "@/lib/format";
import { useApi } from "@/lib/use-api";

const STATUSES = [
    { value: "", label: "Every status" },
    { value: "draft", label: "Drafts" },
    { value: "submitted", label: "Waiting for approval" },
    { value: "sent_back", label: "Sent back" },
    { value: "approved", label: "Approved" },
    { value: "paid", label: "Paid" },
    { value: "rejected", label: "Rejected" },
];

/**
 * Every bill in one place: the employee's own, or (for a founder) everyone's. Filter by month,
 * person and status. JSON covers exactly the bills shown; the Excel form and the claim PDF are the
 * claim itself, so they hold the person's approved and paid bills for the month or year.
 */
export default function BillsPage() {
    const user = useUser();
    const isAdmin = user.role === "admin";
    const toast = useToast();
    const [params, setParams] = useSearchParams();
    // The filters live in the address, so a filtered view can be bookmarked or shared.
    const month = /^\d{4}-\d{2}$/.test(params.get("month") ?? "") ? params.get("month") : currentMonth();
    const allMonths = params.get("month") === "all";
    const person = isAdmin ? (params.get("person") ?? "") : String(user.id);
    const status = params.get("status") ?? "";
    const setFilter = (patch) => {
        const next = new URLSearchParams(params);
        for (const [key, value] of Object.entries(patch)) {
            if (value)
                next.set(key, value);
            else
                next.delete(key);
        }
        setParams(next, { replace: true });
    };
    const filters = {
        month: allMonths ? undefined : month,
        user_id: person || undefined,
        status: status || undefined,
    };
    const list = useApi(`/expenses${query(filters)}`);
    // A founder's list holds other people's submitted bills and only their own drafts.
    const bills = list.data ?? null;
    const people = useApi(isAdmin ? "/users" : null).data ?? [];
    const personName = isAdmin ? people.find((p) => String(p.id) === person)?.full_name : user.full_name;
    const period = allMonths ? "All months" : monthLabel(month);
    const [error, setError] = useState(null);
    const [warning, setWarning] = useState(null);

    async function submit(expense) {
        setError(null);
        setWarning(null);
        try {
            const result = await api.post(`/expenses/${String(expense.id)}/submit`, { version: expense.updated_at });
            if (result.warnings.length)
                setWarning(result.warnings.join(" "));
            else
                toast(`${expense.paid_to} sent for approval.`);
            await list.mutate();
        }
        catch (err) {
            setError(err instanceof ApiError ? err.message : "Could not submit.");
            if (err instanceof ApiError && err.status === 409)
                await list.mutate();
        }
    }

    return (<div>
      <PageHeader title="Bills" description={isAdmin ? "Every bill from every person. Pick a month, a person or a status. JSON downloads exactly what is shown; the Excel form and claim PDF hold one person's approved and paid bills." : "All your bills. Pick a month or a status. JSON downloads exactly what is shown; the Excel form and claim PDF hold your approved and paid bills."} actions={<ButtonLink to="/expenses/new" variant="secondary" className="hidden md:inline-flex">
            Add a bill
          </ButtonLink>}/>

      <Card className="overflow-visible">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          {allMonths ? (<Button type="button" variant="secondary" className="h-9" onClick={() => { setFilter({ month: currentMonth() }); }}>
              Pick a month
            </Button>) : (<MonthPicker value={month} onChange={(m) => { setFilter({ month: m }); }}/>)}
          <label className="flex h-9 items-center gap-2 rounded-lg border border-line-strong/70 px-3 text-sm">
            <input type="checkbox" checked={allMonths} onChange={(e) => { setFilter({ month: e.target.checked ? "all" : currentMonth() }); }}/>
            All months
          </label>
          {isAdmin ? (<div className="w-full sm:w-48">
              <Select aria-label="Person" value={person} onChange={(e) => { setFilter({ person: e.target.value }); }} className="h-9">
                <option value="">Everyone</option>
                {people.map((p) => (<option key={p.id} value={p.id}>
                    {p.full_name}
                  </option>))}
              </Select>
            </div>) : null}
          <div className="w-full sm:w-52">
            <Select aria-label="Status" value={status} onChange={(e) => { setFilter({ status: e.target.value }); }} className="h-9">
              {STATUSES.map((s) => (<option key={s.value} value={s.value}>
                  {s.label}
                </option>))}
            </Select>
          </div>
          <div className="sm:ml-auto">
            <DownloadMenu filters={filters} month={allMonths ? null : month} person={person} personName={personName} isAdmin={isAdmin} onError={setError} onWarning={setWarning}/>
          </div>
        </div>

        {error || warning || list.error ? (<div className="space-y-2 border-b border-line p-4">
            {list.error ? <Notice tone="error">Could not load the bills.</Notice> : null}
            {error ? <Notice tone="error">{error}</Notice> : null}
            {warning ? <Notice tone="warning">{warning}</Notice> : null}
          </div>) : null}

        {bills === null ? (<ListSkeleton />) : bills.length === 0 ? (<Empty title="No bills here" action={<ButtonLink to="/expenses/new">Add a bill</ButtonLink>}>
            {`Nothing matches ${period}${status ? `, ${STATUSES.find((s) => s.value === status)?.label.toLowerCase() ?? ""}` : ""}. Try another month or status.`}
          </Empty>) : (<ExpenseTable expenses={bills} showOwner={isAdmin} showCheck={isAdmin} actions={(e) => e.user_id === user.id && (e.status === "draft" || e.status === "sent_back") ? (<Button type="button" variant="secondary" size="sm" onClick={() => void submit(e)}>
                  Submit
                </Button>) : null}/>)}

        {bills?.length ? (<div className="flex items-baseline justify-between gap-4 border-t border-line px-4 py-3 text-sm">
            <span className="text-muted">
              {period} · {bills.length} {bills.length === 1 ? "bill" : "bills"}
            </span>
            <span className="ledger-total tabular font-medium text-foreground">
              <Money value={bills.reduce((sum, e) => sum + Number(e.amount_inr), 0)}/>
            </span>
          </div>) : null}
      </Card>
    </div>);
}

/** Downloads of the bills shown. The company form (Excel, PDF) is one person's claim. */
function DownloadMenu({ filters, month, person, personName, isAdmin, onError, onWarning }) {
    const toast = useToast();
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(null);
    const box = useRef(null);
    useEffect(() => {
        if (!open)
            return;
        const close = (e) => {
            if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target))
                setOpen(false);
        };
        document.addEventListener("mousedown", close);
        document.addEventListener("keydown", close);
        return () => {
            document.removeEventListener("mousedown", close);
            document.removeEventListener("keydown", close);
        };
    }, [open]);
    const year = (month ?? currentMonth()).slice(0, 4);
    // The form covers a month when one is picked, else the year of the month picker.
    const claim = { ...(month ? { month } : { year }), user_id: person || undefined };
    const needsPerson = isAdmin && !person;
    const options = [
        { kind: "excel", label: "Company Excel form", hint: needsPerson ? "Pick a person first" : `${personName ?? "Their"} approved and paid bills, ${month ? "this month" : year}`, ext: ".xlsx", path: `/exports/excel${query(claim)}`, name: "Reimbursement.xlsx", disabled: needsPerson },
        { kind: "pdf", label: "Claim PDF", hint: needsPerson ? "Pick a person first" : `Approved and paid bills, ${month ? "this month" : year}: statement, then every bill`, ext: ".pdf", path: `/exports/pdf${query(claim)}`, name: "Expense-Claim.pdf", disabled: needsPerson },
        { kind: "json", label: "JSON", hint: "Exactly the bills shown, for accounting software", ext: ".json", path: `/exports/json${query(filters)}`, name: "XPNS-expenses.json" },
    ];
    async function run(option) {
        setOpen(false);
        setBusy(option.kind);
        onError(null);
        onWarning(null);
        try {
            const warnings = await download(option.path, option.name);
            if (warnings.length)
                onWarning(warnings.join(" "));
            else
                toast(`${option.label} downloaded.`);
        }
        catch (err) {
            onError(err instanceof ApiError ? err.message : "Download failed.");
        }
        finally {
            setBusy(null);
        }
    }
    return (<div ref={box} className="relative">
      <Button type="button" variant="secondary" className="h-9" disabled={busy !== null} aria-haspopup="menu" aria-expanded={open} onClick={() => { setOpen((v) => !v); }}>
        <DownloadIcon width={14} height={14}/>
        {busy ? "Preparing…" : "Download"}
      </Button>
      {open ? (<div role="menu" className="absolute left-0 top-full z-30 mt-1.5 w-72 max-w-[calc(100vw-2rem)] sm:left-auto sm:right-0 rounded-xl border border-line bg-surface p-1.5 shadow-overlay">
          {options.map((o) => (<button key={o.kind} role="menuitem" type="button" disabled={o.disabled} onClick={() => void run(o)} className="flex w-full items-start justify-between gap-3 rounded-md px-3 py-2 text-left text-sm text-foreground hover:bg-sunken disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent">
              <span>
                {o.label}
                <span className="block text-xs text-muted">{o.hint}</span>
              </span>
              <span className="font-mono text-xs leading-5 text-subtle">{o.ext}</span>
            </button>))}
        </div>) : null}
    </div>);
}
