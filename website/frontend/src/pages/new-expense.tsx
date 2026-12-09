import { Link } from "react-router";
import { useEffect, useRef, useState } from "react";

import { useUser } from "@/components/auth";
import { ConfirmForm, type Prefill } from "@/components/expense/confirm-form";
import { Button } from "@/components/ui/button";
import { CameraIcon, PencilIcon, UploadIcon } from "@/components/ui/icons";
import { BackLink, Card, CardHeader, PageHeader } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { ApiError, api } from "@/lib/api";
import { todayISO } from "@/lib/format";
import { runChecks, type GateResult } from "@/lib/ocr/checks";
import { readImageLocally } from "@/lib/ocr/local";
import { parseBillText } from "@/lib/ocr/parse";
import { firstPageAsImage } from "@/lib/ocr/pdf-image";
import type { Extraction, ExtractionSource, Receipt } from "@/lib/types";
import { useMyTrips } from "@/lib/use-trips";

type Step = "pick" | "reading" | "confirm";

const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";

const EMPTY: Extraction = {
  vendor: null,
  bill_date: null,
  invoice_number: null,
  currency: "INR",
  total: null,
  subtotal: null,
  gstin: null,
  cgst: null,
  sgst: null,
  igst: null,
  other_charges: null,
  payment_mode: null,
  line_items: [],
  language: null,
  suggested_category: null,
  is_handwritten: null,
  raw_text: null,
};

const FLOW: { key: Step; label: string }[] = [
  { key: "pick", label: "Upload" },
  { key: "reading", label: "Read" },
  { key: "confirm", label: "Check & send" },
];

/** Where the person is in adding a bill. */
function FlowSteps({ step }: { step: Step }) {
  const at = FLOW.findIndex((f) => f.key === step);
  return (
    <ol className="flex items-center gap-2 text-[13px]" aria-label="Progress">
      {FLOW.map((f, i) => (
        <li key={f.key} className="flex items-center gap-2" aria-current={i === at ? "step" : undefined}>
          {i > 0 ? <span aria-hidden="true" className={`h-px w-5 ${i <= at ? "bg-accent" : "bg-line-strong"}`} /> : null}
          <span
            className={`flex size-5 items-center justify-center rounded-full text-[11px] font-semibold tabular transition-colors ${
              i < at ? "bg-accent text-white" : i === at ? "bg-signal/15 text-[#0b7fa8] ring-1 ring-signal/60" : "border border-line-strong text-subtle"
            }`}
          >
            {i < at ? "✓" : i + 1}
          </span>
          <span className={i === at ? "font-medium" : "text-muted"}>{f.label}</span>
        </li>
      ))}
    </ol>
  );
}

export default function NewExpensePage() {
  const user = useUser();
  const trips = useMyTrips(user.id);
  const [step, setStep] = useState<Step>("pick");
  const [progress, setProgress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [prefill, setPrefill] = useState<Prefill | null>(null);
  const [initialTrip, setInitialTrip] = useState<number | null>(null);
  const readTripParam = () => {
    const trip = new URLSearchParams(window.location.search).get("trip");
    setInitialTrip(trip && /^\d+$/.test(trip) ? Number(trip) : null);
  };
  const [readingPreview, setReadingPreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const cameraInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (prefill?.previewUrl) URL.revokeObjectURL(prefill.previewUrl);
    };
  }, [prefill?.previewUrl]);

  useEffect(() => {
    return () => {
      if (readingPreview) URL.revokeObjectURL(readingPreview);
    };
  }, [readingPreview]);

  async function handleFile(file: File) {
    setError(null);
    readTripParam();
    if (!ACCEPT.split(",").includes(file.type)) {
      setError("Use a JPG, PNG or WebP photo, or a PDF. iPhone HEIC photos: set the camera to 'Most Compatible'.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("Files must be under 10 MB.");
      return;
    }
    setReadingPreview(file.type.startsWith("image/") ? URL.createObjectURL(file) : null);
    setStep("reading");
    setProgress("Uploading the bill…");

    let receipt: Receipt;
    try {
      const form = new FormData();
      form.append("file", file);
      receipt = await api.post<Receipt>("/receipts", form);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Upload failed. Check your connection and try again.");
      setStep("pick");
      return;
    }

    let extraction: Extraction = EMPTY;
    let gate: GateResult | null = null;
    let source: ExtractionSource = "manual";
    let cloudNote: string | null = null;

    // 1. A digital PDF (e-invoice, airline, hotel) carries its own exact text. If every check passes,
    //    nothing more is needed and the bill is not sent anywhere.
    if (receipt.pdf_text) {
      setProgress("Reading the PDF…");
      extraction = parseBillText(receipt.pdf_text);
      gate = runChecks(extraction, 95, todayISO());
      if (gate.passed) source = "local";
    }

    // 2. Photos and scans: the AI reader looks at the image itself, which is far more accurate than OCR.
    if (source !== "local" && receipt.cloud_available) {
      setProgress("Reading the bill…");
      try {
        const cloud = await api.post<{ extraction: Extraction }>(`/receipts/${receipt.id}/cloud-extract`);
        extraction = { ...cloud.extraction, raw_text: extraction.raw_text };
        const checked = runChecks(extraction, 100, todayISO());
        const checks = checked.checks.filter((c) => c.name !== "Clear reading");
        gate = { checks, passed: checks.every((c) => c.ok) };
        source = "cloud";
      } catch (err) {
        cloudNote = err instanceof ApiError ? err.message : "The AI reader is not available.";
      }
    }

    // 3. Fallback when the AI reader is off or busy: OCR on this device.
    if (source === "manual" && !receipt.pdf_text) {
      try {
        const scanned = file.type === "application/pdf";
        const label = scanned ? "Reading the scanned PDF on this device…" : "Reading the bill on this device…";
        setProgress(label);
        const image = scanned ? await firstPageAsImage(file) : file;
        const reading = await readImageLocally(image, (f) => { setProgress(`${label} ${Math.round(f * 100)}%`); });
        extraction = parseBillText(reading.text);
        gate = runChecks(extraction, reading.confidence, todayISO());
        if (gate.passed) source = "local";
      } catch {
        gate = null;
      }
    }

    setPrefill({
      extraction,
      source,
      gate,
      cloudNote,
      receipt,
      previewUrl: URL.createObjectURL(file),
    });
    setStep("confirm");
  }

  function startManual() {
    readTripParam();
    setPrefill({ extraction: EMPTY, source: "manual", gate: null, cloudNote: null, receipt: null, previewUrl: null });
    setStep("confirm");
  }

  function reset() {
    setPrefill(null);
    setStep("pick");
  }

  return (
    <div>
      <PageHeader
        eyebrow={<BackLink to="/">My expenses</BackLink>}
        title="Add a bill"
        description="Take a photo or upload the bill. XPNS fills in the details; you check them before submitting."
        actions={<FlowSteps step={step} />}
      />

      {step === "pick" ? (
        <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
          <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => { setDragging(false); }}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const file = e.dataTransfer.files[0];
              if (file) void handleFile(file);
            }}
            className={`flex min-h-[300px] flex-col items-center justify-center rounded-xl border border-dashed px-6 py-12 text-center transition-colors ${
              dragging ? "border-accent bg-accent-soft/60" : "border-line-strong bg-surface hover:border-accent/50"
            }`}
          >
            <div aria-hidden="true" className={`relative mb-6 h-[84px] w-[120px] transition-transform duration-300 ${dragging ? "-translate-y-1.5" : ""}`}>
              <div className="torn-edge absolute left-2 top-2 h-[72px] w-[56px] -rotate-[8deg] rounded-t-[4px] border border-b-0 border-line-strong/60 bg-paper" />
              <div className="torn-edge absolute right-2 top-1 h-[74px] w-[56px] rotate-[7deg] rounded-t-[4px] border border-b-0 border-line-strong/60 bg-paper" />
              <div className="torn-edge absolute left-1/2 top-0 flex h-[80px] w-[60px] -translate-x-1/2 flex-col gap-1.5 rounded-t-[4px] border border-b-0 border-line-strong/70 bg-surface px-2.5 pt-3 shadow-raised">
                <span className="h-[3px] w-full rounded bg-ink/20" />
                <span className="h-[3px] w-4/5 rounded bg-ink/15" />
                <span className="h-[3px] w-3/5 rounded bg-ink/15" />
                <span className="mt-2 h-[3px] w-full rounded bg-accent/60" />
              </div>
              <span className="absolute -bottom-1 -right-1 flex size-8 items-center justify-center rounded-full bg-accent text-white shadow-raised ring-4 ring-surface">
                <UploadIcon width={15} height={15} />
              </span>
            </div>
            <p className="text-base font-semibold tracking-[-0.01em]">Drop the bill here</p>
            <p className="mt-1 text-sm text-muted">A photo or a PDF, up to 10 MB. XPNS reads it and fills the form.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <Button type="button" onClick={() => cameraInput.current?.click()}>
                <CameraIcon /> Take a photo
              </Button>
              <Button type="button" variant="secondary" onClick={() => fileInput.current?.click()}>
                Choose a file
              </Button>
            </div>
            {error ? (
              <div className="mt-6 w-full max-w-md text-left">
                <Notice tone="error">{error}</Notice>
              </div>
            ) : null}
          </div>

          <div className="flex flex-col gap-4">
            <Card>
              <CardHeader title="For a clean reading" />
              <ol className="space-y-2.5 px-5 py-4 text-sm text-muted">
                {["Lay the bill flat on a dark surface.", "Fill the frame; keep all four edges in view.", "Avoid shadows and glare.", "One bill per photo. UPI screenshots work too."].map(
                  (tip, i) => (
                    <li key={tip} className="flex gap-3">
                      <span className="tabular text-xs font-medium leading-5 text-subtle">{String(i + 1).padStart(2, "0")}</span>
                      <span>{tip}</span>
                    </li>
                  ),
                )}
              </ol>
            </Card>
            <button
              type="button"
              onClick={startManual}
              className="group flex items-center gap-3 rounded-xl border border-line bg-surface p-4 text-left shadow-card transition-colors hover:border-line-strong"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-sunken text-muted group-hover:text-foreground">
                <PencilIcon />
              </span>
              <span>
                <span className="block text-sm font-medium">No bill</span>
                <span className="block text-xs text-muted">Auto fare, tips: enter it by hand</span>
              </span>
            </button>
          </div>

          <input
            ref={cameraInput}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(e) => e.target.files?.[0] && void handleFile(e.target.files[0])}
          />
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPT}
            className="sr-only"
            onChange={(e) => e.target.files?.[0] && void handleFile(e.target.files[0])}
          />
        </div>
      ) : null}

      {step === "reading" ? (
        <Card className="flex flex-col items-center gap-8 px-6 py-12 sm:flex-row sm:justify-center sm:gap-12">
          <div className="relative h-[260px] w-[190px] overflow-hidden rounded-lg border border-line bg-sunken">
            {readingPreview ? (
              <img src={readingPreview} alt="" className="size-full object-cover" />
            ) : (
              <div className="flex size-full items-center justify-center text-xs text-subtle">PDF</div>
            )}
            <div className="scan-line absolute inset-x-0 h-0.5 bg-signal" aria-hidden="true" />
          </div>
          <div className="max-w-xs text-center sm:text-left" role="status">
            <p className="text-base font-semibold tracking-[-0.01em]">{progress}</p>
            <p className="mt-1.5 text-sm text-muted">Usually under ten seconds. You check every field before anything is submitted.</p>
          </div>
        </Card>
      ) : null}

      {step === "confirm" && prefill ? (
        <ConfirmForm prefill={prefill} trips={trips} initialTripId={initialTrip} onCancel={reset} />
      ) : null}

      {step === "pick" ? (
        <p className="mt-6 text-sm text-muted">
          Already saved a draft? Find it in <Link to="/" className="text-accent underline">My expenses</Link>.
        </p>
      ) : null}
    </div>
  );
}
