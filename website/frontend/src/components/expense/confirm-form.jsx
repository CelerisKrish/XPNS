import { useNavigate } from "react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSWRConfig } from "swr";
import { useUser } from "@/components/auth";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, FormSection } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { ApiError, api, query } from "@/lib/api";
import { CURRENCIES, formatDate, formatINR, formatMoney, todayISO } from "@/lib/format";
import { gstinIsValid, toCents } from "@/lib/ocr/checks";
import { CategorySelect } from "./category-select";
import { ReceiptPreview } from "./receipt-preview";
import { TripInput } from "./trip-input";
import { useFxRate } from "./use-fx-rate";
const PAYMENT_MODES = [
    { value: "", label: "Not stated" },
    { value: "upi", label: "UPI" },
    { value: "cash", label: "Cash" },
    { value: "card", label: "Card" },
    { value: "bank_transfer", label: "Bank transfer" },
    { value: "other", label: "Other" },
];
const ITEMS_PAGE_ONE = 4;
const ITEMS_PER_EXTRA_PAGE = 6;
export function ConfirmForm({ prefill, onCancel, onNext = null, waiting = 0, }) {
    const navigate = useNavigate();
    const { mutate } = useSWRConfig();
    const x = prefill.extraction;
    const user = useUser();
    const [tripName, setTripName] = useState("");
    const [billDate, setBillDate] = useState(x.bill_date && x.bill_date <= todayISO() ? x.bill_date : todayISO());
    const [paidTo, setPaidTo] = useState(x.vendor ?? "");
    const [projectClient, setProjectClient] = useState("");
    const [currency, setCurrency] = useState((x.currency ?? "INR").toUpperCase());
    const [fxRate, setFxRate] = useState("1");
    const [paymentMode, setPaymentMode] = useState(x.payment_mode ?? "");
    const [invoiceNumber, setInvoiceNumber] = useState(x.invoice_number ?? "");
    const [gstin, setGstin] = useState(x.gstin ?? "");
    const [cgst, setCgst] = useState(x.cgst ?? "");
    const [sgst, setSgst] = useState(x.sgst ?? "");
    const [igst, setIgst] = useState(x.igst ?? "");
    const [lines, setLines] = useState([
        { category: x.suggested_category ?? "", amount: x.total ?? "" },
    ]);
    const [items, setItems] = useState(() => x.line_items.length
        ? x.line_items.map((i) => ({ description: i.description ?? "", amount: i.amount ?? "" }))
        : [{ description: "", amount: x.total ?? "" }]);
    // Same vendor as an earlier bill of this employee: reuse their spelling, category and project.
    const [memoryNote, setMemoryNote] = useState(null);
    useEffect(() => {
        const vendor = x.vendor;
        if (!vendor || !prefill.receipt)
            return;
        let cancelled = false;
        api
            .get(`/expenses/vendor-memory${query({ name: vendor })}`)
            .then((memory) => {
            if (cancelled || !memory)
                return;
            setPaidTo((current) => (current === vendor ? memory.paid_to : current));
            setProjectClient((current) => current || memory.project_client);
            setLines((current) => (current.length === 1 && current[0] ? [{ ...current[0], category: memory.category }] : current));
            setMemoryNote(`Category and project filled from your last bill at ${memory.paid_to}.`);
        })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [x.vendor, prefill.receipt]);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(null);
    const [saved, setSaved] = useState(null);
    const [page, setPage] = useState(1);
    const extraItemPages = Math.max(0, Math.ceil(Math.max(0, items.length - ITEMS_PAGE_ONE) / ITEMS_PER_EXTRA_PAGE));
    const totalPages = 3 + extraItemPages;
    const currentPage = Math.min(page, totalPages);
    const isLastPage = currentPage === totalPages;
    const gstPage = totalPages;
    const stableSetRate = useCallback((rate) => { setFxRate(rate); }, []);
    const fxNote = useFxRate(currency, billDate, stableSetRate);
    const totalCents = lines.reduce((sum, l) => sum + (toCents(l.amount) ?? 0), 0);
    const readTotal = toCents(x.total);
    const totalDiffers = readTotal !== null && totalCents !== readTotal && lines.length > 1;
    // What the bill itself says, shown under a field the person changed, so a slip is caught here.
    const billSaysAmount = readTotal !== null && lines.length === 1 && toCents(lines[0]?.amount) !== readTotal
        ? <span className="font-medium text-[#9a5b00]">Bill says {formatMoney(readTotal / 100, currency)}</span>
        : undefined;
    const billSaysDate = x.bill_date && billDate !== x.bill_date
        ? <span className="font-medium text-[#9a5b00]">Bill says {formatDate(x.bill_date)}</span>
        : undefined;
    const inrTotal = currency === "INR" ? totalCents / 100 : (totalCents / 100) * Number(fxRate || 0);
    const gstinProblem = gstin && !gstinIsValid(gstin) ? "This GSTIN does not pass its check digit. Compare it with the bill." : null;
    const sourceNote = useMemo(() => {
        if (!prefill.receipt)
            return "No bill: fill in the details by hand. This row will show 'Bills Available: No'.";
        if (prefill.source === "local")
            return "Read on this device. All checks passed. Please confirm the details.";
        if (prefill.source === "cloud")
            return prefill.gate?.passed
                ? "Read by the AI reader. The amounts add up. Please confirm the details."
                : "Read by the AI reader, but some checks did not pass (see below). Please check every field against the bill.";
        if (prefill.gate && toCents(x.total) !== null)
            return "XPNS filled in what it could read, but some checks did not pass (see below). Please check every field against the bill.";
        return "The bill could not be read automatically. Please fill in the details.";
    }, [prefill, x.total]);
    function updateLine(index, patch) {
        setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)));
    }
    const isDuplicateReceipt = Boolean(prefill.receipt?.duplicate_warning);
    async function save(event, submit) {
        event.preventDefault();
        setError(null);
        if (isDuplicateReceipt) {
            setError(prefill.receipt?.duplicate_warning ?? "This exact file was already submitted. It cannot be claimed twice.");
            return;
        }
        if (!tripName.trim() || !paidTo.trim() || !projectClient.trim()) {
            setPage(1);
            setError("Fill in Trip, Paid to, and Project / client.");
            return;
        }
        if (lines.some((l) => !l.category)) {
            setPage(2);
            setError("Choose a category for every row.");
            return;
        }
        const cleanedItems = items
            .map((i) => ({ description: i.description.trim(), amount: i.amount.trim() }))
            .filter((i) => i.description || i.amount);
        const itemsSummary = cleanedItems.map((i) => i.description).filter(Boolean).join(", ").slice(0, 200);
        setBusy(submit ? "submit" : "draft");
        try {
            const result = await api.post("/expenses", {
                trip_name: tripName.trim(),
                receipt_id: prefill.receipt?.id ?? null,
                bill_date: billDate,
                paid_to: paidTo,
                project_client: projectClient.trim(),
                bill_available: prefill.receipt !== null,
                currency,
                fx_rate: currency === "INR" ? "1" : fxRate,
                payment_mode: paymentMode,
                invoice_number: invoiceNumber,
                gstin,
                cgst: cgst || null,
                sgst: sgst || null,
                igst: igst || null,
                extraction: { ...x, line_items: cleanedItems, source: prefill.source, checks: prefill.gate?.checks ?? [] },
                extraction_source: prefill.source,
                lines: lines.map((l) => ({ category: l.category, amount_original: l.amount, description: itemsSummary })),
                submit,
            });
            setSaved(result);
            await mutate(() => true);
        }
        catch (err) {
            setError(err instanceof ApiError ? err.message : "Could not save. Check your connection and try again.");
        }
        finally {
            setBusy(null);
        }
    }
    if (saved) {
        const submitted = saved.expenses[0]?.status === "submitted";
        return (<Card className="mx-auto max-w-xl space-y-4 p-6">
        <Notice tone="success">
          {submitted ? "Submitted for approval." : "Saved as a draft. Submit it from My expenses when ready."}
        </Notice>
        {saved.warnings.map((w) => (<Notice key={w} tone="warning">
            {w}
          </Notice>))}
        <div className="flex flex-wrap gap-2">
          {onNext ? (<Button type="button" onClick={onNext}>
              Next bill ({waiting} left)
            </Button>) : (<Button type="button" onClick={onCancel}>
              Add another bill
            </Button>)}
          <Button type="button" variant="secondary" onClick={() => void navigate(`/expenses/${saved.expenses[0]?.id ?? ""}`)}>
            View this expense
          </Button>
          <Button type="button" variant="ghost" onClick={() => void navigate(`/bills?month=${billDate.slice(0, 7)}`)}>
            View in Bills
          </Button>
        </div>
      </Card>);
    }
    function nextPage(event) {
        setError(null);
        const form = event.currentTarget.form;
        if (form && !form.reportValidity())
            return;
        setPage((p) => Math.min(totalPages, p + 1));
    }
    const itemsSliceStart = currentPage === 2 ? 0 : ITEMS_PAGE_ONE + (currentPage - 3) * ITEMS_PER_EXTRA_PAGE;
    const itemsSliceEnd = currentPage === 2 ? ITEMS_PAGE_ONE : itemsSliceStart + ITEMS_PER_EXTRA_PAGE;
    const visibleItems = items
        .map((item, idx) => ({ item, idx }))
        .slice(itemsSliceStart, itemsSliceEnd);
    return (<form onSubmit={(e) => void save(e, true)} onKeyDown={(e) => {
            if (e.key === "Enter" && e.target instanceof HTMLElement && e.target.tagName === "INPUT")
                e.preventDefault();
        }} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:items-start">
      <div className="space-y-4 lg:sticky lg:top-6">
        {prefill.previewUrl && prefill.receipt ? (<ReceiptPreview src={prefill.previewUrl} mime={prefill.receipt.mime}/>) : (<Card className="hidden p-6 text-sm text-muted lg:block">No bill attached.</Card>)}
        <Notice tone={prefill.source !== "manual" && prefill.gate?.passed ? "success" : "info"}>{sourceNote}</Notice>
        {prefill.cloudNote ? <Notice tone="warning">{prefill.cloudNote}</Notice> : null}
        {memoryNote ? <Notice tone="info">{memoryNote}</Notice> : null}
        {prefill.receipt?.duplicate_warning ? <Notice tone="error">{prefill.receipt.duplicate_warning}</Notice> : null}
        {prefill.receipt?.quality_warning ? <Notice tone="warning">{prefill.receipt.quality_warning}</Notice> : null}
        {prefill.gate ? (<details className="group rounded-xl border border-line bg-surface text-sm shadow-card" open={!prefill.gate.passed}>
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 font-medium [&::-webkit-details-marker]:hidden">
              What XPNS checked
              <span className="text-[12.5px] font-normal text-muted tabular">
                {prefill.gate.checks.filter((c) => c.ok).length} of {prefill.gate.checks.length} passed
              </span>
            </summary>
            <ul className="divide-y divide-line border-t border-line">
              {prefill.gate.checks.map((c) => (<li key={c.name} className="flex gap-2.5 px-4 py-2.5">
                  <span aria-hidden="true" className={`mt-px font-semibold ${c.ok ? "text-success" : "text-warning"}`}>
                    {c.ok ? "✓" : "!"}
                  </span>
                  <span>
                    <span className="sr-only">{c.ok ? "Passed: " : "Failed: "}</span>
                    {c.name}. <span className="text-muted">{c.detail}</span>
                  </span>
                </li>))}
            </ul>
          </details>) : null}
      </div>

      <Card className="overflow-hidden">
        <CardHeader title={prefill.source === "manual" ? "Enter the details" : "Check the details"} description={prefill.source === "manual"
            ? prefill.receipt
                ? "Fill these in from the bill, as they appear on it."
                : "There is no bill, so fill these in yourself."
            : "XPNS filled these in from the bill. Change anything that looks wrong."} action={<span className="rounded-full bg-sunken px-2.5 py-1 text-xs font-medium text-muted tabular">
              Page {currentPage} of {totalPages}
            </span>}/>

        {currentPage === 1 ? (<>
            <FormSection title="The bill">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Trip *">
                <TripInput userId={user.id} value={tripName} onChange={setTripName}/>
              </Field>
              <Field label="Bill date" hint={billSaysDate}>
                <Input type="date" required max={todayISO()} value={billDate} onChange={(e) => { setBillDate(e.target.value); }}/>
              </Field>
              <Field label="Paid to" hint="The shop, hotel or person paid.">
                <Input required maxLength={200} value={paidTo} onChange={(e) => { setPaidTo(e.target.value); }}/>
              </Field>
              <Field label="Project / client *">
                <Input required maxLength={160} value={projectClient} onChange={(e) => { setProjectClient(e.target.value); }}/>
              </Field>
            </div>
            </FormSection>

            <FormSection title="Payment">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Currency">
                <Select value={currency} onChange={(e) => { setCurrency(e.target.value); }}>
                  {(CURRENCIES.includes(currency) ? CURRENCIES : [currency, ...CURRENCIES]).map((c) => (<option key={c}>{c}</option>))}
                </Select>
              </Field>
              {currency !== "INR" ? (<Field label={`1 ${currency} in ₹`} hint={fxNote ?? undefined} className="sm:col-span-2">
                  <Input type="number" step="0.000001" min="0.000001" required value={fxRate} onChange={(e) => { setFxRate(e.target.value); }}/>
                </Field>) : (<Field label="Paid by">
                  <Select value={paymentMode} onChange={(e) => { setPaymentMode(e.target.value); }}>
                    {PAYMENT_MODES.map((m) => (<option key={m.value} value={m.value}>
                        {m.label}
                      </option>))}
                  </Select>
                </Field>)}
            </div>
            </FormSection>
          </>) : null}

        {currentPage === 2 ? (<FormSection title="What was it for?" description="Hotel bill with food on it? Split it into Hotel and Travel meals.">
            <fieldset className="space-y-3">
              <legend className="sr-only">What was it for?</legend>
              {lines.map((line, index) => (<div key={index} className="grid gap-3 rounded-lg border border-line bg-sunken/40 p-3.5 sm:grid-cols-[1.4fr_1fr_auto] sm:items-end">
                  <Field label="Category">
                    <CategorySelect value={line.category} onChange={(category) => { updateLine(index, { category }); }}/>
                  </Field>
                  <Field label={`Amount (${currency})`} hint={billSaysAmount}>
                    <Input type="number" inputMode="decimal" step="0.01" min="0.01" required value={line.amount} onChange={(e) => { updateLine(index, { amount: e.target.value }); }}/>
                  </Field>
                  {lines.length > 1 ? (<Button type="button" variant="ghost" onClick={() => { setLines((l) => l.filter((_, i) => i !== index)); }}>
                      Remove
                    </Button>) : (<span />)}
                </div>))}
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                {lines.length < 5 ? (<Button type="button" variant="secondary" onClick={() => { setLines((l) => [...l, { category: "", amount: "" }]); }}>
                    Split this bill
                  </Button>) : (<span />)}
                <span className="text-sm text-muted tabular">
                  Total{" "}
                  <span className="text-[15px] font-semibold text-foreground">{formatMoney(totalCents / 100, currency)}</span>
                  {currency !== "INR" ? ` = ${formatINR(inrTotal)}` : ""}
                </span>
              </div>
              {totalDiffers ? (<Notice tone="warning">The rows add up to a different amount than the bill total ({formatMoney(Number(x.total), currency)}).</Notice>) : null}
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between">
                  <p className="text-[13px] font-semibold text-foreground">
                    Items on the bill{items.length > ITEMS_PAGE_ONE ? ` (${visibleItems[0]?.idx + 1}–${visibleItems[visibleItems.length - 1]?.idx + 1} of ${items.length})` : ""}
                  </p>
                  <Button type="button" variant="secondary" size="sm" onClick={() => {
                    const nextLen = items.length + 1;
                    setItems((list) => [...list, { description: "", amount: "" }]);
                    if (nextLen > ITEMS_PAGE_ONE)
                        setPage(2 + Math.ceil((nextLen - ITEMS_PAGE_ONE) / ITEMS_PER_EXTRA_PAGE));
                }}>
                    Add item
                  </Button>
                </div>
                <div className="space-y-2">
                  {visibleItems.map(({ item, idx }, pos) => (<div key={idx} className="grid gap-2.5 rounded-lg border border-line bg-sunken/40 p-3 sm:grid-cols-[1.5fr_0.8fr] sm:items-end">
                      <Field label={pos === 0 ? "Item" : undefined}>
                        <Input maxLength={200} placeholder="e.g. Masala Dosa" value={item.description} onChange={(e) => { setItems((list) => list.map((it, i) => (i === idx ? { ...it, description: e.target.value } : it))); }}/>
                      </Field>
                      <Field label={pos === 0 ? `Amount (${currency})` : undefined}>
                        <Input type="number" inputMode="decimal" step="0.01" min="0" placeholder="0.00" value={item.amount} onChange={(e) => { setItems((list) => list.map((it, i) => (i === idx ? { ...it, amount: e.target.value } : it))); }}/>
                      </Field>
                    </div>))}
                </div>
              </div>
            </fieldset>
          </FormSection>) : null}

        {currentPage > 2 && currentPage < gstPage ? (<FormSection title={`Items on the bill (${visibleItems[0]?.idx + 1}–${visibleItems[visibleItems.length - 1]?.idx + 1} of ${items.length})`} action={<Button type="button" variant="secondary" size="sm" onClick={() => {
                const nextLen = items.length + 1;
                setItems((list) => [...list, { description: "", amount: "" }]);
                setPage(2 + Math.ceil((nextLen - ITEMS_PAGE_ONE) / ITEMS_PER_EXTRA_PAGE));
            }}>
              Add item
            </Button>}>
            <div className="space-y-2">
              {visibleItems.map(({ item, idx }, pos) => (<div key={idx} className="grid gap-2.5 rounded-lg border border-line bg-sunken/40 p-3 sm:grid-cols-[1.5fr_0.8fr] sm:items-end">
                  <Field label={pos === 0 ? "Item" : undefined}>
                    <Input maxLength={200} placeholder="e.g. Masala Dosa" value={item.description} onChange={(e) => { setItems((list) => list.map((it, i) => (i === idx ? { ...it, description: e.target.value } : it))); }}/>
                  </Field>
                  <Field label={pos === 0 ? `Amount (${currency})` : undefined}>
                    <Input type="number" inputMode="decimal" step="0.01" min="0" placeholder="0.00" value={item.amount} onChange={(e) => { setItems((list) => list.map((it, i) => (i === idx ? { ...it, amount: e.target.value } : it))); }}/>
                  </Field>
                </div>))}
            </div>
          </FormSection>) : null}

        {currentPage === gstPage ? (<FormSection title="GST and invoice details" description="Optional tax and invoice fields from the bill.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Invoice number">
                <Input maxLength={64} value={invoiceNumber} onChange={(e) => { setInvoiceNumber(e.target.value); }}/>
              </Field>
              <Field label="Vendor GSTIN" error={gstinProblem}>
                <Input maxLength={15} value={gstin} onChange={(e) => { setGstin(e.target.value.toUpperCase()); }}/>
              </Field>
              <Field label="CGST">
                <Input type="number" step="0.01" min="0" value={cgst} onChange={(e) => { setCgst(e.target.value); }}/>
              </Field>
              <Field label="SGST / UTGST">
                <Input type="number" step="0.01" min="0" value={sgst} onChange={(e) => { setSgst(e.target.value); }}/>
              </Field>
              <Field label="IGST">
                <Input type="number" step="0.01" min="0" value={igst} onChange={(e) => { setIgst(e.target.value); }}/>
              </Field>
            </div>
          </FormSection>) : null}

        {error ? (<div className="px-5 pt-5">
            <Notice tone="error">{error}</Notice>
          </div>) : null}

        <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface px-5 py-3.5 sm:static sm:bg-sunken/40">
          <div className="flex gap-2">
            {currentPage === 1 ? (<Button type="button" variant="ghost" onClick={onCancel}>
                {waiting ? "Skip this bill" : "Start over"}
              </Button>) : (<Button type="button" variant="ghost" onClick={() => { setError(null); setPage((p) => Math.max(1, p - 1)); }}>
                Previous
              </Button>)}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" busy={busy === "draft"} disabled={busy !== null || isDuplicateReceipt} onClick={(e) => {
                const form = e.currentTarget.form;
                if (form && !form.reportValidity())
                    return;
                void save(e, false);
            }}>
              Save as draft
            </Button>
            {isLastPage ? (<Button key="submit-btn" type="submit" busy={busy === "submit"} disabled={busy !== null || isDuplicateReceipt}>
                Submit for approval
              </Button>) : (<Button key="next-btn" type="button" disabled={isDuplicateReceipt} onClick={nextPage}>
                Next
              </Button>)}
          </div>
        </div>
      </Card>
    </form>);
}
