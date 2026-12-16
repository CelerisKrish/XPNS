import NotFoundPage from "@/pages/not-found";
import { Link, useNavigate, useParams } from "react-router";
import { useState } from "react";
import { useUser } from "@/components/auth";
import { BillCheckLine } from "@/components/expense/bill-check";
import { RiskPanel } from "@/components/expense/bill-risk";
import { CategorySelect } from "@/components/expense/category-select";
import { ReceiptPreview } from "@/components/expense/receipt-preview";
import { TripInput } from "@/components/expense/trip-input";
import { StatusLabel } from "@/components/status-label";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, Detail, Details, FormFooter, PageHeader } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";
import { Money } from "@/components/ui/money";
import { Notice } from "@/components/ui/notice";
import { useToast } from "@/components/ui/toast";
import { ListSkeleton } from "@/components/ui/skeleton";
import { ApiError, api } from "@/lib/api";
import { CATEGORY_LABEL, CURRENCIES, formatDate, formatINR, formatMoney, todayISO } from "@/lib/format";
import { useApi } from "@/lib/use-api";
const STEP_LABEL = { submitted: "Submitted", approved: "Approved", paid: "Paid", sent_back: "Sent back", rejected: "Rejected", reopened: "Reopened", draft: "Draft" };
const STEP_DOT = { approved: "border-[#15161b] bg-[#15161b]", paid: "border-[#1e6b45] bg-[#1e6b45]", rejected: "border-danger bg-danger", sent_back: "border-[#9a5b00] bg-[#9a5b00]", reopened: "border-[#9a5b00] bg-surface" };
const PAYMENT_LABEL = { upi: "UPI", cash: "Cash", card: "Card", bank_transfer: "Bank transfer", other: "Other" };
export default function ExpensePage() {
    const { id } = useParams();
    const user = useUser();
    const navigate = useNavigate();
    const expenseQuery = useApi(`/expenses/${id}`);
    const historyQuery = useApi(`/expenses/${id}/history`);
    const expense = expenseQuery.data ?? null;
    const history = historyQuery.data ?? [];
    const [error, setError] = useState(null);
    const [notice, setNotice] = useState([]);
    const [editing, setEditing] = useState(false);
    const load = async () => {
        await Promise.all([expenseQuery.mutate(), historyQuery.mutate()]);
    };
    if (expenseQuery.error && !expense) {
        // A bill that was deleted, or is someone else's, gets the same screen as any missing page.
        if (expenseQuery.error instanceof ApiError && expenseQuery.error.status === 404)
            return <NotFoundPage what="bill"/>;
        return <Notice tone="error">{expenseQuery.error instanceof ApiError ? expenseQuery.error.message : "Could not load this bill. Check your connection and try again."}</Notice>;
    }
    if (!expense)
        return <Card><ListSkeleton rows={5}/></Card>;
    const mine = expense.user_id === user.id;
    const editable = mine && (expense.status === "draft" || expense.status === "sent_back");
    const isAdmin = user.role === "admin";
    async function act(run) {
        setError(null);
        setNotice([]);
        try {
            const result = await run();
            if (result && typeof result === "object" && "warnings" in result)
                setNotice(result.warnings);
            await load();
        }
        catch (err) {
            setError(err instanceof ApiError ? err.message : "That did not work.");
            // Refused because the bill changed meanwhile: show what it is now.
            if (err instanceof ApiError && err.status === 409)
                await load();
        }
    }
    return (<div>
      <BillSteps id={expense.id}/>
      <PageHeader eyebrow={<span>{isAdmin && !mine ? `Sent by ${expense.owner_name}` : "Your bill"}</span>} title={expense.paid_to} description={`${formatDate(expense.bill_date)} · ${CATEGORY_LABEL[expense.category]}${isAdmin && !mine ? ` · ${expense.owner_name}` : ""}`} actions={<div className="flex flex-col items-start gap-1.5 sm:items-end">
            <span className="text-[28px] font-semibold leading-none tracking-[-0.03em]">
              <Money value={expense.amount_inr}/>
            </span>
            <StatusLabel status={expense.status}/>
          </div>}/>

      <div className="mb-4 space-y-2">
        {error ? <Notice tone="error">{error}</Notice> : null}
        {notice.map((n) => (<Notice key={n} tone="warning">
            {n}
          </Notice>))}
        {expense.review_note && (expense.status === "sent_back" || expense.status === "rejected") ? (<Notice tone="warning">Founder&apos;s note: {expense.review_note}</Notice>) : null}
        {expense.possible_duplicate_of ? (<Notice tone="error">
            This looks like a bill that was already claimed
            {isAdmin ? (<>
                {" "}
                (<Link className="underline" to={`/expenses/${expense.possible_duplicate_of}`}>see the other one</Link>)
              </>) : null}
            .
          </Notice>) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div>
          {isAdmin ? <BillCheckLine check={expense.bill_check}/> : null}
          {isAdmin ? <RiskPanel risk={expense.bill_authenticity}/> : null}
          {expense.receipt_id ? (<ReceiptPreview src={`/api/receipts/${expense.receipt_id}/file`} mime={expense.receipt_mime ?? "image/jpeg"}/>) : (<Card className="p-6 text-sm text-muted">No bill attached.</Card>)}
          {expense.receipt_fingerprint ? <Fingerprint code={expense.receipt_fingerprint} locked={expense.status === "approved" || expense.status === "paid"}/> : null}
        </div>

        <div className="space-y-6">
          {editing ? (<EditForm expense={expense} onDone={async (warnings) => {
                setEditing(false);
                setNotice(warnings);
                await load();
            }} onCancel={() => { setEditing(false); }}/>) : (<Card>
              <CardHeader title="Bill details"/>
              <Details>
                <Detail label="Amount">
                  <span className="font-medium"><Money value={expense.amount_inr}/></span>
                  {expense.currency !== "INR" ? (<span className="ml-2 text-muted">
                      {formatMoney(expense.amount_original, expense.currency)} at {Number(expense.fx_rate)}
                    </span>) : null}
                </Detail>
                <Detail label="Trip">
                  {expense.trip_name || null}
                </Detail>
                <Detail label="Project / client">{expense.project_client}</Detail>
                <Detail label="Description">{expense.description}</Detail>
                <Detail label="Bill available">{expense.bill_available ? "Yes" : "No"}</Detail>
                <Detail label="Paid by">{PAYMENT_LABEL[expense.payment_mode] ?? expense.payment_mode}</Detail>
                <Detail label="Invoice number">{expense.invoice_number}</Detail>
                <Detail label="GSTIN">{expense.gstin}</Detail>
                <Detail label="CGST / SGST / IGST">
                  {[expense.cgst, expense.sgst, expense.igst].some(Boolean)
                ? [expense.cgst, expense.sgst, expense.igst].map((t) => (t ? formatINR(t) : "—")).join(" / ")
                : null}
                </Detail>
                <Detail label="Read by">
                  {{ local: "This device", cloud: "Cloud reader", manual: "Entered by hand" }[expense.extraction_source]}
                </Detail>
                {expense.split_group ? <Detail label="Split bill">This bill was split into several rows.</Detail> : null}
                {expense.paid_at ? (<Detail label="Paid">
                    {formatDate(expense.paid_at)} {expense.payment_reference ? `· ${expense.payment_reference}` : ""}
                  </Detail>) : null}
              </Details>
            </Card>)}

          {editable && !editing ? (<div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => void act(() => api.post(`/expenses/${expense.id}/submit`, { version: expense.updated_at }))}>
                Submit for approval
              </Button>
              <Button type="button" variant="secondary" onClick={() => { setEditing(true); }}>
                Edit
              </Button>
              {expense.status === "draft" ? (<Button type="button" variant="danger" onClick={async () => {
                    if (!window.confirm("Delete this draft? This cannot be undone."))
                        return;
                    await act(() => api.del(`/expenses/${expense.id}`));
                    void navigate("/bills");
                }}>
                  Delete draft
                </Button>) : null}
            </div>) : null}

          {isAdmin && expense.status === "submitted" && expense.bill_authenticity?.level === "high" ? (<Notice tone="error">
              Fake-bill risk {expense.bill_authenticity.percent}%: this file shows strong signs of being AI-made, generated or edited. Ask for the original bill before approving.
            </Notice>) : null}
          {isAdmin && expense.status === "submitted" ? <ReviewPanel expense={expense} act={act}/> : null}
          {isAdmin && expense.status === "approved" ? <PaidPanel expense={expense} act={act}/> : null}
          {isAdmin && expense.status === "approved" ? <ReopenPanel expense={expense} act={act}/> : null}

          <Card>
            <CardHeader title="History"/>
            {history.length === 0 ? (<p className="px-5 py-4 text-sm text-muted">Not submitted yet.</p>) : (<ol className="space-y-4 px-5 py-5 text-sm">
                {history.map((h, i) => (<li key={i} className="relative pl-6">
                    <span aria-hidden="true" className={`absolute left-0 top-[5px] size-2.5 rounded-full border-2 ${STEP_DOT[h.to] ?? "border-line-strong bg-surface"}`}/>
                    {i < history.length - 1 ? <span aria-hidden="true" className="absolute left-[4.5px] top-4 h-[calc(100%+4px)] w-px bg-line"/> : null}
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span>
                        <span className="font-medium">{STEP_LABEL[h.to] ?? h.to}</span>
                        <span className="text-muted"> by {h.by}</span>
                      </span>
                      <time dateTime={h.at} className="text-xs text-muted tabular">
                        {new Date(h.at).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })} IST
                      </time>
                    </span>
                    {h.note ? <span className="mt-0.5 block text-muted">“{h.note}”</span> : null}
                  </li>))}
              </ol>)}
          </Card>
        </div>
      </div>
    </div>);
}
function ReviewPanel({ expense, act }) {
    const [note, setNote] = useState("");
    // The version the founder has looked at. If the bill changes while this page is open, the
    // decision waits until they confirm they checked the new details, and the server refuses a
    // decision made on an older version.
    const [seen, setSeen] = useState(expense.updated_at);
    const changed = seen !== expense.updated_at;
    const review = (action) => act(() => api.post(`/expenses/${expense.id}/review`, { action, note, version: seen }));
    return (<Card className="overflow-hidden">
      <CardHeader title="Review" description={expense.receipt_id
            ? "Check the photo against the details before deciding. Approving locks the bill and its file."
            : "There is no bill to compare, so check that the details make sense. Approving locks the entry."}/>
      <div className="grid gap-3 p-5">
        {changed ? (<Notice tone="warning">
            This bill changed while you had it open. Check the details again before deciding.{" "}
            <button type="button" className="font-medium underline underline-offset-2" onClick={() => { setSeen(expense.updated_at); }}>
              I have checked it
            </button>
          </Notice>) : null}
        <Field label="Note to the employee" hint="Needed when rejecting or sending back.">
          <Textarea rows={2} maxLength={500} value={note} onChange={(e) => { setNote(e.target.value); }}/>
        </Field>
      </div>
      <FormFooter>
        <Button type="button" variant="danger" disabled={changed || !note.trim()} onClick={() => void review("reject")}>
          Reject
        </Button>
        <Button type="button" variant="secondary" disabled={changed || !note.trim()} onClick={() => void review("send_back")}>
          Send back for changes
        </Button>
        <Button type="button" disabled={changed} onClick={() => void review("approve")}>
          Approve
        </Button>
      </FormFooter>
    </Card>);
}
/** The file's code, printed on the same bill in the Excel and the PDF, with a copy button. */

/**
 * Copies text. The Clipboard API exists only on https (or localhost), so on a plain http address
 * (the Android app on office Wi-Fi) the older copy command is used instead.
 */
function copyText(text) {
    if (navigator.clipboard?.writeText)
        return navigator.clipboard.writeText(text);
    return new Promise((resolve, reject) => {
        const field = document.createElement("textarea");
        field.value = text;
        field.setAttribute("readonly", "");
        field.style.position = "fixed";
        field.style.opacity = "0";
        document.body.appendChild(field);
        field.select();
        const copied = document.execCommand("copy");
        field.remove();
        if (copied)
            resolve();
        else
            reject(new Error("Copy failed."));
    });
}
function Fingerprint({ code, locked }) {
    const toast = useToast();
    return (<div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-xs text-muted">
      <span>
        File <span className="font-mono text-foreground">{code}</span>
      </span>
      <button type="button" className="rounded px-1.5 py-0.5 font-medium text-accent hover:bg-sunken" onClick={() => {
            void copyText(code).then(() => { toast("File code copied."); }, () => { toast("Could not copy. Select the code instead."); });
        }}>
        Copy
      </button>
      <span className="basis-full">
        {locked ? "Locked since approval: neither this bill nor the claim can change." : "The same code is printed on this bill in the Excel and the PDF."}
      </span>
    </div>);
}
/** A wrong approval can be undone until the bill is paid, with a reason kept in the history. */
function ReopenPanel({ expense, act }) {
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState("");
    if (!open) {
        return (<p className="px-1 text-sm text-muted">
          Approved by mistake?{" "}
          <button type="button" className="font-medium text-accent underline-offset-2 hover:underline" onClick={() => { setOpen(true); }}>
            Reopen this bill
          </button>
        </p>);
    }
    return (<Card className="overflow-hidden">
      <CardHeader title="Reopen this bill" description="It goes back to Waiting so it can be sent back or fixed. Your reason is kept in the history and in the Excel."/>
      <form onSubmit={(e) => {
            e.preventDefault();
            void act(() => api.post(`/expenses/${expense.id}/reopen`, { reason, version: expense.updated_at }));
        }}>
        <div className="p-5">
          <Field label="Reason" hint="At least 5 characters, e.g. “Amount typed wrong”.">
            <Textarea rows={2} required minLength={5} maxLength={500} value={reason} onChange={(e) => { setReason(e.target.value); }}/>
          </Field>
        </div>
        <FormFooter>
          <Button type="button" variant="ghost" onClick={() => { setOpen(false); setReason(""); }}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" disabled={reason.trim().length < 5}>
            Reopen
          </Button>
        </FormFooter>
      </form>
    </Card>);
}
function PaidPanel({ expense, act }) {
    const [paidAt, setPaidAt] = useState(todayISO());
    const [reference, setReference] = useState("");
    return (<Card className="overflow-hidden">
      <CardHeader title="Mark as paid" description="Record when the money reached them, and the bank reference."/>
      <form className="grid gap-3 p-5 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end" onSubmit={(e) => {
            e.preventDefault();
            void act(() => api.post(`/expenses/${expense.id}/paid`, { paid_at: paidAt, payment_reference: reference, version: expense.updated_at }));
        }}>
        <Field label="Paid on">
          <Input type="date" required value={paidAt} max={todayISO()} onChange={(e) => { setPaidAt(e.target.value); }}/>
        </Field>
        <Field label="UTR / reference">
          <Input maxLength={100} value={reference} onChange={(e) => { setReference(e.target.value); }}/>
        </Field>
        <Button type="submit">Mark as paid</Button>
      </form>
    </Card>);
}
function EditForm({ expense, onDone, onCancel, }) {
    const [form, setForm] = useState({
        trip_name: expense.trip_name ?? "",
        bill_date: expense.bill_date,
        paid_to: expense.paid_to,
        project_client: expense.project_client,
        description: expense.description,
        category: expense.category,
        currency: expense.currency,
        amount_original: expense.amount_original,
        fx_rate: expense.fx_rate,
        payment_mode: expense.payment_mode,
        invoice_number: expense.invoice_number,
        gstin: expense.gstin,
        cgst: expense.cgst ?? "",
        sgst: expense.sgst ?? "",
        igst: expense.igst ?? "",
    });
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    // The version the form was filled from; saving is refused if the bill changed since.
    const [version] = useState(expense.updated_at);
    const set = (patch) => { setForm((f) => ({ ...f, ...patch })); };
    async function save(event) {
        event.preventDefault();
        setBusy(true);
        setError(null);
        try {
            const result = await api.put(`/expenses/${expense.id}`, {
                ...form,
                version,
                trip_name: form.trip_name.trim(),
                project_client: form.project_client.trim(),
                cgst: form.cgst || null,
                sgst: form.sgst || null,
                igst: form.igst || null,
            });
            await onDone(result.warnings);
        }
        catch (err) {
            setError(err instanceof ApiError ? err.message : "Could not save.");
            setBusy(false);
        }
    }
    return (<Card className="p-5">
      <form onSubmit={(e) => void save(e)} className="grid gap-4 sm:grid-cols-2">
        <Field label="Trip *">
          <TripInput userId={expense.user_id} value={form.trip_name} onChange={(v) => { set({ trip_name: v }); }}/>
        </Field>
        <Field label="Bill date">
          <Input type="date" required max={todayISO()} value={form.bill_date} onChange={(e) => { set({ bill_date: e.target.value }); }}/>
        </Field>
        <Field label="Paid to">
          <Input required value={form.paid_to} onChange={(e) => { set({ paid_to: e.target.value }); }}/>
        </Field>
        <Field label="Category">
          <CategorySelect value={form.category} onChange={(category) => { set({ category }); }}/>
        </Field>
        <Field label="Currency">
          <Select value={form.currency} onChange={(e) => { set({ currency: e.target.value }); }}>
            {CURRENCIES.map((c) => (<option key={c}>{c}</option>))}
          </Select>
        </Field>
        <Field label={`Amount (${form.currency})`}>
          <Input type="number" step="0.01" min="0.01" required value={form.amount_original} onChange={(e) => { set({ amount_original: e.target.value }); }}/>
        </Field>
        {form.currency !== "INR" ? (<Field label={`1 ${form.currency} in ₹`}>
            <Input type="number" step="0.000001" min="0.000001" required value={form.fx_rate} onChange={(e) => { set({ fx_rate: e.target.value }); }}/>
          </Field>) : null}
        <Field label="Project / client *">
          <Input required maxLength={160} value={form.project_client} onChange={(e) => { set({ project_client: e.target.value }); }}/>
        </Field>
        <Field label="Description" className="sm:col-span-2">
          <Input value={form.description} onChange={(e) => { set({ description: e.target.value }); }}/>
        </Field>
        <Field label="Invoice number">
          <Input value={form.invoice_number} onChange={(e) => { set({ invoice_number: e.target.value }); }}/>
        </Field>
        <Field label="Vendor GSTIN">
          <Input maxLength={15} value={form.gstin} onChange={(e) => { set({ gstin: e.target.value.toUpperCase() }); }}/>
        </Field>
        <Field label="CGST">
          <Input type="number" step="0.01" min="0" value={form.cgst} onChange={(e) => { set({ cgst: e.target.value }); }}/>
        </Field>
        <Field label="SGST / UTGST">
          <Input type="number" step="0.01" min="0" value={form.sgst} onChange={(e) => { set({ sgst: e.target.value }); }}/>
        </Field>
        <Field label="IGST">
          <Input type="number" step="0.01" min="0" value={form.igst} onChange={(e) => { set({ igst: e.target.value }); }}/>
        </Field>
        {error ? (<div className="sm:col-span-2">
            <Notice tone="error">{error}</Notice>
          </div>) : null}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" busy={busy}>
            Save changes
          </Button>
        </div>
      </form>
    </Card>);
}

/**
 * Previous and next bill, in the same order as the Bills list (newest first), so a founder can
 * go through bills one after another. Moving between bills replaces the step in the history, so
 * Back still returns to the list.
 */
function BillSteps({ id }) {
    const list = useApi("/expenses").data;
    const i = list?.findIndex((e) => e.id === id) ?? -1;
    if (!list || i < 0 || list.length < 2)
        return null;
    const prev = list[i - 1];
    const next = list[i + 1];
    const step = "flex h-10 min-w-0 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-sm font-medium text-foreground shadow-card transition-colors hover:bg-sunken active:bg-sunken";
    const off = "pointer-events-none opacity-40";
    return (<nav aria-label="Bills" className="mb-2 flex items-center justify-between gap-2">
      {prev ? (<Link to={`/expenses/${String(prev.id)}`} replace className={step} title={prev.paid_to}>
          <ChevronLeftIcon width={17} height={17} className="shrink-0"/>
          Previous
        </Link>) : (<span className={`${step} ${off}`} aria-hidden="true">
          <ChevronLeftIcon width={17} height={17} className="shrink-0"/>
          Previous
        </span>)}
      <span className="text-[13px] text-muted tabular">
        {i + 1} of {list.length}
      </span>
      {next ? (<Link to={`/expenses/${String(next.id)}`} replace className={step} title={next.paid_to}>
          Next
          <ChevronRightIcon width={17} height={17} className="shrink-0"/>
        </Link>) : (<span className={`${step} ${off}`} aria-hidden="true">
          Next
          <ChevronRightIcon width={17} height={17} className="shrink-0"/>
        </span>)}
    </nav>);
}
