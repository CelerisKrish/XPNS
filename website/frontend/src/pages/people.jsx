import { useState } from "react";
import { AdminOnly } from "@/components/admin-only";
import { useUser } from "@/components/auth";
import { BudgetLine } from "@/components/budget-meter";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, PageHeader, Stat, StatRow } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { Menu } from "@/components/ui/menu";
import { CheckCircleIcon, DownloadIcon, LockIcon, PlusIcon, UsersIcon } from "@/components/ui/icons";
import { Count, Money } from "@/components/ui/money";
import { Notice } from "@/components/ui/notice";
import { PasswordStrength } from "@/components/ui/password";
import { ListSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { ApiError, api, download, query } from "@/lib/api";
import { currentMonth, formatDate, monthLabel, todayISO } from "@/lib/format";
import { useApi } from "@/lib/use-api";
export default function PeoplePage() {
    return (<AdminOnly>
      <People />
    </AdminOnly>);
}
function PersonRow({ person, isMe, budget, downloading, onDownload, onAdvance, onBudget, onReset, onToggle, }) {
    const role = person.role === "admin" ? "Founder · sees everyone" : "Employee · own bills only";
    const work = [person.designation, person.reporting_manager ? `reports to ${person.reporting_manager}` : ""].filter(Boolean).join(", ");
    return (<li className={`flex flex-col gap-3 px-5 py-4 md:flex-row md:items-center md:gap-4 ${person.is_active ? "" : "bg-sunken/40"}`}>
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        <Avatar name={person.full_name} size={38} muted={!person.is_active}/>
        <div className="min-w-0">
          <p className={`truncate font-medium ${person.is_active ? "" : "text-muted"}`}>
            {person.full_name}
            {isMe ? <span className="ml-2 text-xs font-normal text-subtle">you</span> : null}
          </p>
          <p className="truncate text-sm text-muted">{person.email}</p>
        </div>
      </div>
      <div className="min-w-0 text-sm md:w-56 lg:w-64">
        <p className="truncate">{work || <span className="text-subtle">No designation</span>}</p>
        <p className={`truncate text-xs ${person.is_active ? "text-muted" : "text-danger"}`}>{person.is_active ? role : "Deactivated · cannot sign in"}</p>
      </div>
      <div className="min-w-0 md:w-44">
        {budget ? <BudgetLine row={budget}/> : person.is_active ? <span className="block h-[26px]"/> : null}
      </div>
      <div className="flex shrink-0 flex-wrap gap-1.5 md:justify-end">
        <Button type="button" variant="secondary" size="sm" className="h-9" disabled={downloading !== null} title="The company form, every bill attached" onClick={() => onDownload("excel")}>
          <DownloadIcon width={14} height={14}/>
          {downloading === "excel" ? "…" : "Excel"}
        </Button>
        <Button type="button" variant="secondary" size="sm" className="h-9" disabled={downloading !== null} title="Claim PDF: statement with totals, then every bill" onClick={() => onDownload("pdf")}>
          <DownloadIcon width={14} height={14}/>
          {downloading === "pdf" ? "…" : "PDF"}
        </Button>
        <Menu label="More" items={[
            { label: "Monthly budget", hint: `Now ₹${Number(person.monthly_budget_inr).toLocaleString("en-IN")} a month`, onSelect: onBudget },
            { label: "Cash advance", hint: "Subtracted in their Excel", onSelect: onAdvance },
            { label: "Download JSON", hint: "Raw data for accounting software", disabled: downloading !== null, onSelect: () => onDownload("json") },
            { label: "Reset password", hint: "Signs them out everywhere", onSelect: onReset },
            ...(isMe ? [] : [{ label: person.is_active ? "Deactivate" : "Reactivate", hint: person.is_active ? "They can no longer sign in" : "They can sign in again", danger: person.is_active, onSelect: onToggle }]),
        ]}/>
      </div>
    </li>);
}
function People() {
    const me = useUser();
    const toast = useToast();
    const [adding, setAdding] = useState(false);
    const [message, setMessage] = useState(null);
    const { data, mutate } = useApi("/users");
    const people = data ?? null;
    const month = currentMonth();
    const budgets = useApi(`/budgets${query({ month })}`);
    const budgetOf = new Map((budgets.data ?? []).map((b) => [b.user_id, b]));
    const overBudget = (budgets.data ?? []).filter((b) => b.level === "red").length;
    const active = people?.filter((p) => p.is_active).length ?? 0;
    const founders = people?.filter((p) => p.is_active && p.role === "admin").length ?? 0;
    const sorted = people ? [...people].sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.full_name.localeCompare(b.full_name)) : null;
    const [pending, setPending] = useState(null);
    const [downloading, setDownloading] = useState(null);
    async function downloadFor(person, kind) {
        const year = new Date().getFullYear();
        const slug = person.full_name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "employee";
        setDownloading({ userId: person.id, kind });
        try {
            const warnings = kind === "excel"
                ? await download(`/exports/excel${query({ year, user_id: person.id })}`, `Reimbursement-${slug}-${year}.xlsx`)
                : kind === "pdf"
                    ? await download(`/exports/pdf${query({ year, user_id: person.id })}`, `Expense-Claim-${slug}-${year}.pdf`)
                    : await download(`/exports/json${query({ user_id: person.id })}`, `XPNS-expenses-${slug}.json`);
            if (warnings.length)
                setMessage({ tone: "warning", text: warnings.join(" ") });
            else
                toast(kind === "excel"
                    ? `Excel downloaded for ${person.full_name}, with every bill attached.`
                    : kind === "pdf"
                        ? `Claim PDF downloaded for ${person.full_name}: the statement, then every bill.`
                        : `JSON downloaded for ${person.full_name}.`);
        }
        catch (err) {
            setMessage({ tone: "error", text: err instanceof ApiError ? err.message : "Download failed." });
        }
        finally {
            setDownloading(null);
        }
    }
    async function done(text) {
        setPending(null);
        setMessage(null);
        toast(text);
        await Promise.all([mutate(), budgets.mutate()]);
    }
    return (<div>
      <PageHeader title="People" description="Only people listed here can sign in. Each person gets their own password." actions={adding ? null : (<Button type="button" onClick={() => { setAdding(true); }}>
              <PlusIcon /> Add a person
            </Button>)}/>
      {adding ? (<AddPerson onCancel={() => { setAdding(false); }} onAdded={async (name) => {
                setAdding(false);
                setMessage({ tone: "success", text: `${name} can now sign in. Share their password privately.` });
                await mutate();
            }}/>) : null}
      {message ? (<div className="mb-4">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>) : null}

      <StatRow>
        <Stat icon={UsersIcon} tone="blue" label="Can sign in" sub="Active accounts" value={people ? <Count value={active}/> : "–"} foot={active === 1 ? "1 person" : `${String(active)} people`}/>
        <Stat icon={CheckCircleIcon} tone="green" label="Founders" sub="Approve bills" value={people ? <Count value={founders}/> : "–"} foot="See every bill"/>
        <Stat icon={LockIcon} tone="red" label="Deactivated" sub="Cannot sign in" value={people ? <Count value={people.length - active}/> : "–"} foot="Bills kept on record"/>
      </StatRow>
      <Card className="overflow-hidden">
        <CardHeader title="Everyone" description={`Sorted by name. The bar is each person's budget for ${monthLabel(month)}: green up to 90%, yellow above 90%, red above 100%.${overBudget ? ` ${String(overBudget)} over budget.` : ""}`}/>
        {sorted === null ? (<ListSkeleton />) : (<ul className="divide-y divide-line">
            {sorted.map((p) => (<PersonRow key={p.id} person={p} isMe={p.id === me.id} budget={budgetOf.get(p.id) ?? null} onBudget={() => { setPending({ kind: "budget", person: p }); }} downloading={downloading?.userId === p.id ? downloading.kind : null} onDownload={(kind) => { void downloadFor(p, kind); }} onAdvance={() => { setPending({ kind: "advance", person: p }); }} onReset={() => { setPending({ kind: "reset", person: p }); }} onToggle={() => { setPending({ kind: "toggle", person: p }); }}/>))}
          </ul>)}
      </Card>

      {pending?.kind === "reset" ? (<ResetPassword person={pending.person} onClose={() => { setPending(null); }} onDone={() => done(`Password reset for ${pending.person.full_name}. They have been signed out everywhere.`)}/>) : null}
      {pending?.kind === "budget" ? (<SetBudget person={pending.person} onClose={() => { setPending(null); }} onDone={(amount) => done(`${pending.person.full_name}'s budget is now ₹${amount} a month.`)}/>) : null}
      {pending?.kind === "advance" ? (<CashAdvances person={pending.person} onClose={() => { setPending(null); }} onDone={() => done(`Cash advance recorded for ${pending.person.full_name}.`)}/>) : null}
      {pending?.kind === "toggle" ? (<ToggleAccess person={pending.person} onClose={() => { setPending(null); }} onDone={() => done(`${pending.person.full_name} ${pending.person.is_active ? "deactivated" : "reactivated"}.`)}/>) : null}
    </div>);
}
function ToggleAccess({ person, onClose, onDone }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const first = person.full_name.split(" ")[0] ?? person.full_name;
    const deactivating = person.is_active;
    async function confirm() {
        setBusy(true);
        setError(null);
        try {
            await api.patch(`/users/${person.id}`, { is_active: !deactivating });
            await onDone();
        }
        catch (err) {
            setError(err instanceof ApiError ? err.message : "That did not work.");
            setBusy(false);
        }
    }
    return (<Dialog title={deactivating ? `Deactivate ${person.full_name}?` : `Reactivate ${person.full_name}?`} description={deactivating
            ? `${first} is signed out straight away and can no longer sign in. Their bills, trips and Excel rows stay as they are, and you can reactivate them any time.`
            : `${first} can sign in again with their existing password.`} confirm={deactivating ? "Deactivate" : "Reactivate"} tone={deactivating ? "danger" : "primary"} busy={busy} onConfirm={confirm} onClose={onClose}>
      {error ? <Notice tone="error">{error}</Notice> : null}
    </Dialog>);
}
/** Change one person's monthly budget. It applies to every month, including this one. */
function SetBudget({ person, onClose, onDone }) {
    const [amount, setAmount] = useState(String(Number(person.monthly_budget_inr)));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    async function confirm() {
        if (!(Number(amount) > 0)) {
            setError("Enter a monthly budget above zero.");
            return;
        }
        setBusy(true);
        setError(null);
        try {
            const value = Number(amount).toFixed(2);
            await api.patch(`/users/${person.id}`, { monthly_budget_inr: value });
            await onDone(Number(value).toLocaleString("en-IN"));
        }
        catch (err) {
            setError(err instanceof ApiError ? err.message : "That did not work.");
            setBusy(false);
        }
    }
    return (<Dialog title={`Monthly budget for ${person.full_name}`} description="Bills dated in a month count against that month's budget, except drafts and rejected bills. Green up to 90%, yellow above 90%, red above 100%." confirm="Save budget" busy={busy} onConfirm={confirm} onClose={onClose}>
      <Field label="Budget per month (₹)">
        <Input type="number" inputMode="decimal" step="0.01" min="1" required autoFocus value={amount} onChange={(e) => { setAmount(e.target.value); }}/>
      </Field>
      {error ? (<div className="mt-4">
          <Notice tone="error">{error}</Notice>
        </div>) : null}
    </Dialog>);
}
/**
 * Money given to someone before they spend it. The Excel subtracts it as "Less Cash Advance"
 * in the month it was given, so the form shows what the company still owes.
 */
function CashAdvances({ person, onClose, onDone }) {
    const { data, mutate } = useApi(`/advances${query({ user_id: person.id })}`);
    const [form, setForm] = useState({ amount_inr: "", given_on: todayISO(), note: "" });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const first = person.full_name.split(" ")[0] ?? person.full_name;
    async function confirm() {
        if (!(Number(form.amount_inr) > 0)) {
            setError("Enter the amount given.");
            return;
        }
        setBusy(true);
        setError(null);
        try {
            await api.post("/advances", { user_id: person.id, amount_inr: Number(form.amount_inr).toFixed(2), given_on: form.given_on, note: form.note.trim() });
            await onDone();
        }
        catch (err) {
            setError(err instanceof ApiError ? err.message : "That did not work.");
            setBusy(false);
        }
    }
    async function remove(id) {
        setError(null);
        try {
            await api.del(`/advances/${String(id)}`);
            await mutate();
        }
        catch (err) {
            setError(err instanceof ApiError ? err.message : "That did not work.");
        }
    }
    return (<Dialog title={`Cash advance for ${person.full_name}`} description={`Money given to ${first} before the spend. Their Excel subtracts it as "Less Cash Advance" in the month it was given.`} confirm="Record advance" busy={busy} onConfirm={confirm} onClose={onClose}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount (₹)">
          <Input type="number" inputMode="decimal" step="0.01" min="0.01" required autoFocus value={form.amount_inr} onChange={(e) => { setForm((f) => ({ ...f, amount_inr: e.target.value })); }}/>
        </Field>
        <Field label="Given on">
          <Input type="date" required max={todayISO()} value={form.given_on} onChange={(e) => { setForm((f) => ({ ...f, given_on: e.target.value })); }}/>
        </Field>
        <Field label="Note" className="sm:col-span-2">
          <Input maxLength={200} placeholder="e.g. Pune site visit, fuel and food" value={form.note} onChange={(e) => { setForm((f) => ({ ...f, note: e.target.value })); }}/>
        </Field>
      </div>
      {data?.length ? (<div className="mt-5">
          <p className="mb-2 text-[13px] font-semibold">Given so far</p>
          <ul className="divide-y divide-line rounded-lg border border-line">
            {data.map((a) => (<li key={a.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className="min-w-0">
                  <span className="font-medium"><Money value={a.amount_inr}/></span>
                  <span className="ml-2 text-muted">{formatDate(a.given_on)}</span>
                  {a.note ? <span className="block truncate text-xs text-muted">{a.note}</span> : null}
                </span>
                <Button type="button" variant="ghost" size="sm" onClick={() => void remove(a.id)}>
                  Remove
                </Button>
              </li>))}
          </ul>
        </div>) : null}
      {error ? (<div className="mt-4">
          <Notice tone="error">{error}</Notice>
        </div>) : null}
    </Dialog>);
}
/** A readable password: no look-alike characters, grouped so it can be read out over the phone. */
function suggestPassword() {
    const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
    const bytes = crypto.getRandomValues(new Uint32Array(12));
    const chars = Array.from(bytes, (n) => alphabet[n % alphabet.length] ?? "x").join("");
    return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8)}`;
}
function ResetPassword({ person, onClose, onDone }) {
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const first = person.full_name.split(" ")[0] ?? person.full_name;
    async function confirm() {
        if (password.length < 10) {
            setError("Use at least 10 characters.");
            return;
        }
        setBusy(true);
        setError(null);
        try {
            await api.post(`/users/${person.id}/password`, { password });
            await onDone();
        }
        catch (err) {
            setError(err instanceof ApiError ? err.message : "That did not work.");
            setBusy(false);
        }
    }
    return (<Dialog title={`New password for ${person.full_name}`} description={`${first} is signed out on every device. Tell them the new password in person or by phone, not by email.`} confirm="Reset password" busy={busy} onConfirm={confirm} onClose={onClose}>
      <Field label="New password">
        <span className="flex gap-2">
          <Input type="text" autoComplete="off" spellCheck={false} minLength={10} required autoFocus value={password} onChange={(e) => { setPassword(e.target.value); }} className="font-mono tracking-[0.02em]"/>
          <Button type="button" variant="secondary" className="shrink-0" onClick={() => { setPassword(suggestPassword()); }}>
            Suggest one
          </Button>
        </span>
        <PasswordStrength value={password}/>
      </Field>
      {error ? (<div className="mt-4">
          <Notice tone="error">{error}</Notice>
        </div>) : null}
    </Dialog>);
}
function AddPerson({ onAdded, onCancel }) {
    const [form, setForm] = useState({
        email: "",
        full_name: "",
        designation: "",
        reporting_manager: "",
        role: "employee",
        password: "",
        monthly_budget_inr: "",
    });
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const set = (patch) => { setForm((f) => ({ ...f, ...patch })); };
    async function submit(event) {
        event.preventDefault();
        setError(null);
        setBusy(true);
        try {
            await api.post("/users", form);
            await onAdded(form.full_name);
        }
        catch (err) {
            setError(err instanceof ApiError ? err.message : "Could not add this person.");
        }
        finally {
            setBusy(false);
        }
    }
    return (<Card className="mb-8">
      <CardHeader title="Add a person" description="Designation and reporting manager are printed on their reimbursement form."/>
      <form onSubmit={(e) => void submit(e)} className="grid gap-5 p-5 sm:grid-cols-2">
        <Field label="Full name">
          <Input required maxLength={120} value={form.full_name} onChange={(e) => { set({ full_name: e.target.value }); }} autoFocus/>
        </Field>
        <Field label="Company email">
          <Input type="email" required value={form.email} onChange={(e) => { set({ email: e.target.value }); }}/>
        </Field>
        <Field label="Designation">
          <Input maxLength={120} value={form.designation} onChange={(e) => { set({ designation: e.target.value }); }}/>
        </Field>
        <Field label="Reporting manager">
          <Input maxLength={120} value={form.reporting_manager} onChange={(e) => { set({ reporting_manager: e.target.value }); }}/>
        </Field>
        <Field label="Access">
          <Select value={form.role} onChange={(e) => { set({ role: e.target.value }); }}>
            <option value="employee">Employee: sees only their own expenses</option>
            <option value="admin">Founder: sees and approves everyone&apos;s</option>
          </Select>
        </Field>
        <Field label="Password" hint="At least 10 characters. Share it privately.">
          <Input type="text" autoComplete="off" minLength={10} required value={form.password} onChange={(e) => { set({ password: e.target.value }); }}/>
        </Field>
        <Field label="Monthly budget (₹)" hint={`Leave empty for the usual ₹${form.role === "admin" ? "5,000" : "4,000"}.`}>
          <Input type="number" inputMode="decimal" step="0.01" min="1" placeholder={form.role === "admin" ? "5000" : "4000"} value={form.monthly_budget_inr} onChange={(e) => { set({ monthly_budget_inr: e.target.value }); }}/>
        </Field>
        {error ? (<div className="sm:col-span-2">
            <Notice tone="error">{error}</Notice>
          </div>) : null}
        <div className="-mx-5 -mb-5 flex justify-end gap-2 border-t border-line bg-sunken/40 px-5 py-3.5 sm:col-span-2">
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" busy={busy}>
            Add person
          </Button>
        </div>
      </form>
    </Card>);
}
