import { useNavigate } from "react-router";
import { useCallback, useEffect, useMemo, useState, type SyntheticEvent } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardHeader, FormSection } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { ApiError, api, query } from "@/lib/api";
import { CURRENCIES, formatINR, formatMoney, todayISO } from "@/lib/format";
import { gstinIsValid, toCents, type GateResult } from "@/lib/ocr/checks";
import type { Category, ExpenseResult, Extraction, ExtractionSource, Receipt, Trip } from "@/lib/types";

import { CategorySelect } from "./category-select";
import { ReceiptPreview } from "./receipt-preview";
import { useFxRate } from "./use-fx-rate";

interface VendorMemory {
  paid_to: string;
  category: Category;
  project_client: string;
}

export interface Prefill {
  extraction: Extraction;
  source: ExtractionSource;
  gate: GateResult | null;
  cloudNote: string | null;
  receipt: Receipt | null;
  previewUrl: string | null;
}

interface Line {
  category: Category | "";
  amount: string;
  description: string;
}

const PAYMENT_MODES = [
  { value: "", label: "Not stated" },
  { value: "upi", label: "UPI" },
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "other", label: "Other" },
];

function firstDescription(extraction: Extraction): string {
  const items = extraction.line_items.map((i) => i.description).filter(Boolean);
  return items.slice(0, 2).join(", ").slice(0, 120);
}

export function ConfirmForm({
  prefill,
  trips,
  initialTripId,
  onCancel,
}: {
  prefill: Prefill;
  trips: Trip[];
  initialTripId: number | null;
  onCancel: () => void;
}) {
  const navigate = useNavigate();
  const x = prefill.extraction;
  // A bill dated inside exactly one of the employee's trips belongs to that trip.
  const [tripId, setTripId] = useState<string>(() => {
    if (initialTripId) return String(initialTripId);
    const date = x.bill_date;
    const matches = date ? trips.filter((t) => t.start_date <= date && date <= t.end_date) : [];
    return matches.length === 1 && matches[0] ? String(matches[0].id) : "";
  });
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
  const [lines, setLines] = useState<Line[]>([
    { category: x.suggested_category ?? "", amount: x.total ?? "", description: firstDescription(x) },
  ]);

  // Same vendor as an earlier bill of this employee: reuse their spelling, category and project.
  const [memoryNote, setMemoryNote] = useState<string | null>(null);
  useEffect(() => {
    const vendor = x.vendor;
    if (!vendor || !prefill.receipt) return;
    let cancelled = false;
    api
      .get<VendorMemory | null>(`/expenses/vendor-memory${query({ name: vendor })}`)
      .then((memory) => {
        if (cancelled || !memory) return;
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
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"draft" | "submit" | null>(null);
  const [saved, setSaved] = useState<ExpenseResult | null>(null);

  const stableSetRate = useCallback((rate: string) => { setFxRate(rate); }, []);
  const fxNote = useFxRate(currency, billDate, stableSetRate);

  const selectedTrip = trips.find((t) => String(t.id) === tripId);
  const totalCents = lines.reduce((sum, l) => sum + (toCents(l.amount) ?? 0), 0);
  const readTotal = toCents(x.total);
  const totalDiffers = readTotal !== null && totalCents !== readTotal && lines.length > 1;
  const inrTotal = currency === "INR" ? totalCents / 100 : (totalCents / 100) * Number(fxRate || 0);
  const gstinProblem = gstin && !gstinIsValid(gstin) ? "This GSTIN does not pass its check digit. Compare it with the bill." : null;

  const sourceNote = useMemo(() => {
    if (!prefill.receipt) return "No bill: fill in the details by hand. This row will show 'Bills Available: No'.";
    if (prefill.source === "local") return "Read on this device. All checks passed. Please confirm the details.";
    if (prefill.source === "cloud")
      return prefill.gate?.passed
        ? "Read by the AI reader. The amounts add up. Please confirm the details."
        : "Read by the AI reader, but some checks did not pass (see below). Please check every field against the bill.";
    if (prefill.gate && toCents(x.total) !== null)
      return "XPNS filled in what it could read, but some checks did not pass (see below). Please check every field against the bill.";
    return "The bill could not be read automatically. Please fill in the details.";
  }, [prefill, x.total]);

  function updateLine(index: number, patch: Partial<Line>) {
    setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  async function save(event: SyntheticEvent, submit: boolean) {
    event.preventDefault();
    setError(null);
    if (lines.some((l) => !l.category)) {
      setError("Choose a category for every row.");
      return;
    }
    setBusy(submit ? "submit" : "draft");
    try {
      const result = await api.post<ExpenseResult>("/expenses", {
        trip_id: tripId ? Number(tripId) : null,
        receipt_id: prefill.receipt?.id ?? null,
        bill_date: billDate,
        paid_to: paidTo,
        project_client: projectClient,
        bill_available: prefill.receipt !== null,
        currency,
        fx_rate: currency === "INR" ? "1" : fxRate,
        payment_mode: paymentMode,
        invoice_number: invoiceNumber,
        gstin,
        cgst: cgst || null,
        sgst: sgst || null,
        igst: igst || null,
        extraction: { ...x, source: prefill.source, checks: prefill.gate?.checks ?? [] },
        extraction_source: prefill.source,
        lines: lines.map((l) => ({ category: l.category, amount_original: l.amount, description: l.description })),
        submit,
      });
      setSaved(result);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  if (saved) {
    const submitted = saved.expenses[0]?.status === "submitted";
    return (
      <Card className="mx-auto max-w-xl space-y-4 p-6">
        <Notice tone="success">
          {submitted ? "Submitted for approval." : "Saved as a draft. Submit it from My expenses when ready."}
        </Notice>
        {saved.warnings.map((w) => (
          <Notice key={w} tone="warning">
            {w}
          </Notice>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={onCancel}>
            Add another bill
          </Button>
          <Button type="button" variant="secondary" onClick={() => void navigate(`/expenses/${saved.expenses[0]?.id ?? ""}`)}>
            View this expense
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <form onSubmit={(e) => void save(e, true)} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="space-y-4">
        {prefill.previewUrl && prefill.receipt ? (
          <ReceiptPreview src={prefill.previewUrl} mime={prefill.receipt.mime} />
        ) : (
          <Card className="hidden p-6 text-sm text-muted lg:block">No bill attached.</Card>
        )}
        <Notice tone={prefill.source !== "manual" && prefill.gate?.passed ? "success" : "info"}>{sourceNote}</Notice>
        {prefill.cloudNote ? <Notice tone="warning">{prefill.cloudNote}</Notice> : null}
        {memoryNote ? <Notice tone="info">{memoryNote}</Notice> : null}
        {prefill.receipt?.duplicate_warning ? <Notice tone="error">{prefill.receipt.duplicate_warning}</Notice> : null}
        {prefill.gate ? (
          <details className="group rounded-xl border border-line bg-surface text-sm shadow-card" open={!prefill.gate.passed}>
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 font-medium [&::-webkit-details-marker]:hidden">
              What XPNS checked
              <span className="text-[12.5px] font-normal text-muted tabular">
                {prefill.gate.checks.filter((c) => c.ok).length} of {prefill.gate.checks.length} passed
              </span>
            </summary>
            <ul className="divide-y divide-line border-t border-line">
              {prefill.gate.checks.map((c) => (
                <li key={c.name} className="flex gap-2.5 px-4 py-2.5">
                  <span aria-hidden="true" className={`mt-px font-semibold ${c.ok ? "text-success" : "text-warning"}`}>
                    {c.ok ? "✓" : "!"}
                  </span>
                  <span>
                    <span className="sr-only">{c.ok ? "Passed: " : "Failed: "}</span>
                    {c.name}. <span className="text-muted">{c.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>

      <Card className="overflow-hidden">
        <CardHeader
          title={prefill.source === "manual" ? "Enter the details" : "Check the details"}
          description={
            prefill.source === "manual"
              ? "Fill these in from the bill, as they appear on it."
              : "XPNS filled these in from the bill. Change anything that looks wrong."
          }
        />
        <FormSection title="The bill">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Trip" hint={trips.length ? "Leave empty for office expenses." : "Create a trip first to group site-visit bills."}>
            <Select value={tripId} onChange={(e) => { setTripId(e.target.value); }}>
              <option value="">No trip</option>
              {trips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Bill date">
            <Input type="date" required max={todayISO()} value={billDate} onChange={(e) => { setBillDate(e.target.value); }} />
          </Field>
          <Field label="Paid to" hint="The shop, hotel or person paid.">
            <Input required maxLength={200} value={paidTo} onChange={(e) => { setPaidTo(e.target.value); }} />
          </Field>
          <Field label="Project / client" hint={selectedTrip?.project_client ? `Defaults to ${selectedTrip.project_client}.` : undefined}>
            <Input maxLength={160} value={projectClient} onChange={(e) => { setProjectClient(e.target.value); }} />
          </Field>
        </div>
        </FormSection>

        <FormSection title="Payment">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Currency">
            <Select value={currency} onChange={(e) => { setCurrency(e.target.value); }}>
              {(CURRENCIES.includes(currency) ? CURRENCIES : [currency, ...CURRENCIES]).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          {currency !== "INR" ? (
            <Field label={`1 ${currency} in ₹`} hint={fxNote ?? undefined} className="sm:col-span-2">
              <Input type="number" step="0.000001" min="0.000001" required value={fxRate} onChange={(e) => { setFxRate(e.target.value); }} />
            </Field>
          ) : (
            <Field label="Paid by">
              <Select value={paymentMode} onChange={(e) => { setPaymentMode(e.target.value); }}>
                {PAYMENT_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
        </FormSection>

        <FormSection title="What was it for?" description="Hotel bill with food on it? Split it into Hotel and Travel meals.">
        <fieldset className="space-y-3">
          <legend className="sr-only">What was it for?</legend>
          {lines.map((line, index) => (
            <div key={index} className="grid gap-3 rounded-lg border border-line bg-sunken/40 p-3.5 sm:grid-cols-[1.3fr_0.8fr_1.4fr_auto] sm:items-end">
              <Field label="Category">
                <CategorySelect value={line.category} onChange={(category) => { updateLine(index, { category }); }} />
              </Field>
              <Field label={`Amount (${currency})`}>
                <Input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0.01"
                  required
                  value={line.amount}
                  onChange={(e) => { updateLine(index, { amount: e.target.value }); }}
                />
              </Field>
              <Field label="Description">
                <Input
                  maxLength={200}
                  placeholder="e.g. Lunch with client"
                  value={line.description}
                  onChange={(e) => { updateLine(index, { description: e.target.value }); }}
                />
              </Field>
              {lines.length > 1 ? (
                <Button type="button" variant="ghost" onClick={() => { setLines((l) => l.filter((_, i) => i !== index)); }}>
                  Remove
                </Button>
              ) : (
                <span />
              )}
            </div>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            {lines.length < 5 ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => { setLines((l) => [...l, { category: "", amount: "", description: "" }]); }}
              >
                Split this bill
              </Button>
            ) : (
              <span />
            )}
            <span className="text-sm text-muted tabular">
              Total{" "}
              <span className="text-[15px] font-semibold text-foreground">{formatMoney(totalCents / 100, currency)}</span>
              {currency !== "INR" ? ` = ${formatINR(inrTotal)}` : ""}
            </span>
          </div>
          {totalDiffers ? (
            <Notice tone="warning">The rows add up to a different amount than the bill total ({formatMoney(Number(x.total), currency)}).</Notice>
          ) : null}
        </fieldset>
        </FormSection>

        <details className="group border-b border-line" open={Boolean(x.gstin || x.cgst || x.igst)}>
          <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4 text-[13.5px] font-semibold [&::-webkit-details-marker]:hidden">
            GST and invoice details
            <span className="text-[12.5px] font-normal text-muted group-open:hidden">Optional · open</span>
            <span className="hidden text-[12.5px] font-normal text-muted group-open:inline">Close</span>
          </summary>
          <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2">
            <Field label="Invoice number">
              <Input maxLength={64} value={invoiceNumber} onChange={(e) => { setInvoiceNumber(e.target.value); }} />
            </Field>
            <Field label="Vendor GSTIN" error={gstinProblem}>
              <Input maxLength={15} value={gstin} onChange={(e) => { setGstin(e.target.value.toUpperCase()); }} />
            </Field>
            <Field label="CGST">
              <Input type="number" step="0.01" min="0" value={cgst} onChange={(e) => { setCgst(e.target.value); }} />
            </Field>
            <Field label="SGST / UTGST">
              <Input type="number" step="0.01" min="0" value={sgst} onChange={(e) => { setSgst(e.target.value); }} />
            </Field>
            <Field label="IGST">
              <Input type="number" step="0.01" min="0" value={igst} onChange={(e) => { setIgst(e.target.value); }} />
            </Field>
          </div>
        </details>

        {error ? (
          <div className="px-5 pt-5">
            <Notice tone="error">{error}</Notice>
          </div>
        ) : null}

        <div className="sticky bottom-0 grid grid-cols-2 gap-2 border-t border-line bg-surface/95 px-5 py-3.5 backdrop-blur sm:static sm:flex sm:justify-end sm:bg-sunken/40 sm:backdrop-blur-none">
          <Button type="button" variant="ghost" onClick={onCancel}>
            Start over
          </Button>
          <Button
            type="button"
            variant="secondary"
            busy={busy === "draft"}
            disabled={busy !== null}
            onClick={(e) => {
              const form = e.currentTarget.form;
              if (form && !form.reportValidity()) return;
              void save(e, false);
            }}
          >
            Save as draft
          </Button>
          <Button type="submit" busy={busy === "submit"} disabled={busy !== null} className="order-first col-span-2 sm:order-none">
            Submit for approval
          </Button>
        </div>
      </Card>
    </form>
  );
}
