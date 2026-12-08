import { Link } from "react-router";
import { useEffect, useRef, useState } from "react";

import { useUser } from "@/components/auth";
import { ConfirmForm, type Prefill } from "@/components/expense/confirm-form";
import { Button } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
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
  payment_mode: null,
  line_items: [],
  language: null,
  suggested_category: null,
  is_handwritten: null,
  raw_text: null,
};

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
  const cameraInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (prefill?.previewUrl) URL.revokeObjectURL(prefill.previewUrl);
    };
  }, [prefill?.previewUrl]);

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

    // 1. Local reading: Tesseract in the browser, or the PDF's own text layer.
    let extraction: Extraction = EMPTY;
    let gate: GateResult | null;
    try {
      if (file.type === "application/pdf") {
        if (receipt.pdf_text) {
          // Digital PDF (e-invoice, airline, hotel): its own text, no OCR needed.
          setProgress("Reading the PDF…");
          extraction = parseBillText(receipt.pdf_text);
          gate = runChecks(extraction, 95, todayISO());
        } else {
          // Scanned PDF: draw the first page and read it like a photo.
          setProgress("Reading the scanned PDF on this device…");
          const page = await firstPageAsImage(file);
          const reading = await readImageLocally(page, (f) => { setProgress(`Reading the scanned PDF on this device… ${Math.round(f * 100)}%`); });
          extraction = parseBillText(reading.text);
          gate = runChecks(extraction, reading.confidence, todayISO());
        }
      } else {
        setProgress("Reading the bill on this device…");
        const reading = await readImageLocally(file, (f) => { setProgress(`Reading the bill on this device… ${Math.round(f * 100)}%`); });
        extraction = parseBillText(reading.text);
        gate = runChecks(extraction, reading.confidence, todayISO());
      }
    } catch {
      gate = null;
    }

    // 2. If any check failed, try the cloud reader (only when the server has it switched on).
    let source: ExtractionSource = gate?.passed ? "local" : "manual";
    let cloudNote: string | null = null;
    if (!gate?.passed) {
      setProgress("Checking the bill more carefully…");
      try {
        const cloud = await api.post<{ extraction: Extraction }>(`/receipts/${receipt.id}/cloud-extract`);
        extraction = { ...cloud.extraction, raw_text: extraction.raw_text };
        source = "cloud";
      } catch (err) {
        cloudNote = err instanceof ApiError ? err.message : "The cloud reader is not available.";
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
        title="Add a bill"
        description="Take a photo or upload the bill. XPNS fills in the details; you check them before submitting."
      />

      {step === "pick" ? (
        <Card className="p-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <Button type="button" onClick={() => cameraInput.current?.click()} className="h-24 flex-col text-base">
              Take a photo
            </Button>
            <Button type="button" variant="secondary" onClick={() => fileInput.current?.click()} className="h-24 text-base">
              Upload photo or PDF
            </Button>
            <Button type="button" variant="secondary" onClick={startManual} className="h-24 text-base">
              No bill (auto, tips…)
            </Button>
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
          {error ? (
            <div className="mt-4">
              <Notice tone="error">{error}</Notice>
            </div>
          ) : null}
          <p className="mt-4 text-xs text-muted">
            Tips: lay the bill flat, fill the frame, avoid shadows. UPI screenshots work too. One bill per photo.
          </p>
        </Card>
      ) : null}

      {step === "reading" ? (
        <Card className="p-10 text-center">
          <p className="text-sm font-medium">{progress}</p>
          <p className="mt-1 text-xs text-muted">This usually takes a few seconds.</p>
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
