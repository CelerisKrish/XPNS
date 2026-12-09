import { Link } from "react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSWRConfig } from "swr";
import { ConfirmForm } from "@/components/expense/confirm-form";
import { Button } from "@/components/ui/button";
import { CameraIcon, UploadIcon } from "@/components/ui/icons";
import { Card, CardHeader, FormSection, PageHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { useToast } from "@/components/ui/toast";
import { ApiError, api } from "@/lib/api";
import { todayISO } from "@/lib/format";
import { listOfflineBills, queueOfflineBill, syncOfflineBills } from "@/lib/offline-queue";
const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";
const EMPTY = {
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
const FLOW = [
    { key: "pick", label: "Upload" },
    { key: "reading", label: "Read" },
    { key: "confirm", label: "Check & send" },
];
/** Where the person is in adding a bill. */
function FlowSteps({ step }) {
    const at = FLOW.findIndex((f) => f.key === step);
    return (<ol className="flex items-center gap-2 text-[13px]" aria-label="Progress">
      {FLOW.map((f, i) => (<li key={f.key} className="flex items-center gap-2" aria-current={i === at ? "step" : undefined}>
          {i > 0 ? <span aria-hidden="true" className={`h-px w-5 ${i <= at ? "bg-accent" : "bg-line-strong"}`}/> : null}
          <span className={`flex size-5 items-center justify-center rounded-full text-[11px] font-semibold tabular transition-colors ${i < at ? "bg-accent text-white" : i === at ? "bg-signal/15 text-brand-blue ring-1 ring-signal/60" : "border border-line-strong text-subtle"}`}>
            {i < at ? "✓" : i + 1}
          </span>
          <span className={i === at ? "font-medium" : "text-muted"}>{f.label}</span>
        </li>))}
    </ol>);
}
export default function NewExpensePage() {
    const toast = useToast();
    const { mutate } = useSWRConfig();
    const [step, setStep] = useState("pick");
    const [progress, setProgress] = useState("");
    const [error, setError] = useState(null);
    const [info, setInfo] = useState(null);
    const [prefill, setPrefill] = useState(null);
    const [offlineFile, setOfflineFile] = useState(null);
    const [offlineTrip, setOfflineTrip] = useState("");
    const [offlineProject, setOfflineProject] = useState("");
    const [offlinePaidTo, setOfflinePaidTo] = useState("");
    const [offlineAmount, setOfflineAmount] = useState("");
    const [offlineDate, setOfflineDate] = useState(todayISO());
    const [isOnline, setIsOnline] = useState(() => (typeof navigator !== "undefined" ? navigator.onLine : true));
    const [queuedCount, setQueuedCount] = useState(0);
    const [syncing, setSyncing] = useState(false);
    const [readingPreview, setReadingPreview] = useState(null);
    const [dragging, setDragging] = useState(false);
    const cameraInput = useRef(null);
    const fileInput = useRef(null);
    const refreshQueue = useCallback(async () => {
        const items = await listOfflineBills();
        setQueuedCount(items.length);
    }, []);
    const runSync = useCallback(async () => {
        setSyncing(true);
        try {
            const res = await syncOfflineBills((idx, total, name) => {
                setInfo(`Syncing offline bill ${idx} of ${total}: ${name}…`);
            });
            await refreshQueue();
            if (res.synced > 0) {
                await mutate(() => true);
                toast(`Synced ${res.synced} offline ${res.synced === 1 ? "bill" : "bills"} as drafts.`);
            }
            if (res.failed > 0)
                setError(`${res.failed} offline ${res.failed === 1 ? "bill" : "bills"} could not sync yet.`);
            else
                setInfo(null);
        }
        finally {
            setSyncing(false);
        }
    }, [mutate, refreshQueue, toast]);
    useEffect(() => {
        void listOfflineBills().then((items) => { setQueuedCount(items.length); });
        const onOnline = () => {
            setIsOnline(true);
            void runSync();
        };
        const onOffline = () => {
            setIsOnline(false);
        };
        window.addEventListener("online", onOnline);
        window.addEventListener("offline", onOffline);
        return () => {
            window.removeEventListener("online", onOnline);
            window.removeEventListener("offline", onOffline);
        };
    }, [refreshQueue, runSync]);
    useEffect(() => {
        return () => {
            if (prefill?.previewUrl)
                URL.revokeObjectURL(prefill.previewUrl);
        };
    }, [prefill?.previewUrl]);
    useEffect(() => {
        return () => {
            if (readingPreview)
                URL.revokeObjectURL(readingPreview);
        };
    }, [readingPreview]);
    async function handleFile(file) {
        setError(null);
        setInfo(null);
        if (!ACCEPT.split(",").includes(file.type)) {
            setError("Use a JPG, PNG or WebP photo, or a PDF. iPhone HEIC photos: set the camera to 'Most Compatible'.");
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            setError("Files must be under 10 MB.");
            return;
        }
        if (!navigator.onLine) {
            setOfflineFile(file);
            setReadingPreview(file.type.startsWith("image/") ? URL.createObjectURL(file) : null);
            setStep("offline");
            return;
        }
        setReadingPreview(file.type.startsWith("image/") ? URL.createObjectURL(file) : null);
        setStep("reading");
        setProgress("Uploading the bill…");
        let receipt;
        try {
            const form = new FormData();
            form.append("file", file);
            receipt = await api.post("/receipts", form);
        }
        catch (err) {
            if (!navigator.onLine || !(err instanceof ApiError)) {
                setOfflineFile(file);
                setStep("offline");
                return;
            }
            setError(err.message);
            setStep("pick");
            return;
        }
        if (receipt.duplicate_warning) {
            setError(receipt.duplicate_warning);
            setStep("pick");
            return;
        }
        let extraction = EMPTY;
        let gate = null;
        let source = "manual";
        let cloudNote;
        setProgress("Reading the bill on the server…");
        try {
            const result = await api.post(`/receipts/${receipt.id}/extract`);
            extraction = result.extraction;
            gate = result.gate;
            source = result.source;
            cloudNote = result.cloud_note;
        }
        catch (err) {
            cloudNote = err instanceof ApiError ? err.message : "Could not read the bill automatically.";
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
    async function saveOffline(event) {
        event.preventDefault();
        if (!offlineFile)
            return;
        setError(null);
        try {
            await queueOfflineBill({
                file: offlineFile,
                fileName: offlineFile.name,
                fileType: offlineFile.type,
                trip_name: offlineTrip.trim(),
                project_client: offlineProject.trim(),
                paid_to: offlinePaidTo.trim(),
                amount: offlineAmount.trim(),
                bill_date: offlineDate,
                currency: "INR",
            });
            setOfflineFile(null);
            setOfflineTrip("");
            setOfflineProject("");
            setOfflinePaidTo("");
            setOfflineAmount("");
            await refreshQueue();
            toast("Saved offline on this device. It will sync automatically when back online.");
            setStep("pick");
        }
        catch (err) {
            setError(err instanceof Error ? err.message : "Could not save offline.");
        }
    }
    function reset() {
        setPrefill(null);
        setOfflineFile(null);
        setStep("pick");
    }
    return (<div>
      <PageHeader title="Add a bill" description="Take a photo or upload the bill. XPNS fills in the details; you check them before submitting." actions={<FlowSteps step={step}/>}/>

      {!isOnline ? (<div className="mb-4">
          <Notice tone="warning">You are offline. Captured bills are saved on this device and will sync automatically when you reconnect.</Notice>
        </div>) : null}
      {info ? (<div className="mb-4">
          <Notice tone="info">{info}</Notice>
        </div>) : null}
      {queuedCount > 0 && isOnline && step === "pick" ? (<div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm shadow-card">
          <span>
            <strong>{queuedCount}</strong> offline {queuedCount === 1 ? "bill" : "bills"} waiting to sync.
          </span>
          <Button type="button" size="sm" variant="secondary" busy={syncing} onClick={() => void runSync()}>
            Sync now
          </Button>
        </div>) : null}

      {step === "pick" ? (<div className="grid gap-4 lg:grid-cols-[1fr_280px]">
          <div onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => { setDragging(false); }} onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const file = e.dataTransfer.files[0];
                if (file)
                    void handleFile(file);
            }} className={`flex min-h-[300px] flex-col items-center justify-center rounded-xl border border-dashed px-6 py-12 text-center transition-colors ${dragging ? "border-accent bg-accent-soft/60" : "border-line-strong bg-surface hover:border-accent/50"}`}>
            <div aria-hidden="true" className={`relative mb-6 h-[84px] w-[120px] transition-transform duration-300 ${dragging ? "-translate-y-1.5" : ""}`}>
              <div className="torn-edge absolute left-2 top-2 h-[72px] w-[56px] -rotate-[8deg] rounded-t-[4px] border border-b-0 border-line-strong/60 bg-paper"/>
              <div className="torn-edge absolute right-2 top-1 h-[74px] w-[56px] rotate-[7deg] rounded-t-[4px] border border-b-0 border-line-strong/60 bg-paper"/>
              <div className="torn-edge absolute left-1/2 top-0 flex h-[80px] w-[60px] -translate-x-1/2 flex-col gap-1.5 rounded-t-[4px] border border-b-0 border-line-strong/70 bg-surface px-2.5 pt-3 shadow-raised">
                <span className="h-[3px] w-full rounded bg-ink/20"/>
                <span className="h-[3px] w-4/5 rounded bg-ink/15"/>
                <span className="h-[3px] w-3/5 rounded bg-ink/15"/>
                <span className="mt-2 h-[3px] w-full rounded bg-accent/60"/>
              </div>
              <span className="absolute -bottom-1 -right-1 flex size-8 items-center justify-center rounded-full bg-accent text-white shadow-raised ring-4 ring-surface">
                <UploadIcon width={15} height={15}/>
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
            {error ? (<div className="mt-6 w-full max-w-md text-left">
                <Notice tone="error">{error}</Notice>
              </div>) : null}
          </div>

          <div className="flex flex-col gap-4">
            <Card>
              <CardHeader title="For a clean reading"/>
              <ol className="space-y-2.5 px-5 py-4 text-sm text-muted">
                {["Lay the bill flat on a dark surface.", "Fill the frame; keep all four edges in view.", "Avoid shadows and glare.", "One bill per photo. UPI screenshots work too."].map((tip, i) => (<li key={tip} className="flex gap-3">
                      <span className="tabular text-xs font-medium leading-5 text-subtle">{String(i + 1).padStart(2, "0")}</span>
                      <span>{tip}</span>
                    </li>))}
              </ol>
            </Card>
          </div>

          <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => e.target.files?.[0] && void handleFile(e.target.files[0])}/>
          <input ref={fileInput} type="file" accept={ACCEPT} className="sr-only" onChange={(e) => e.target.files?.[0] && void handleFile(e.target.files[0])}/>
        </div>) : null}

      {step === "reading" ? (<Card className="flex flex-col items-center gap-8 px-6 py-12 sm:flex-row sm:justify-center sm:gap-12">
          <div className="relative h-[260px] w-[190px] overflow-hidden rounded-lg border border-line bg-sunken">
            {readingPreview ? (<img src={readingPreview} alt="" className="size-full object-cover"/>) : (<div className="flex size-full items-center justify-center text-xs text-subtle">PDF</div>)}
            <div className="scan-line absolute inset-x-0 h-0.5 bg-signal" aria-hidden="true"/>
          </div>
          <div className="max-w-xs text-center sm:text-left" role="status">
            <p className="text-base font-semibold tracking-[-0.01em]">{progress}</p>
            <p className="mt-1.5 text-sm text-muted">Usually under ten seconds. You check every field before anything is submitted.</p>
          </div>
        </Card>) : null}

      {step === "offline" && offlineFile ? (<Card className="mx-auto max-w-xl overflow-hidden">
          <CardHeader title="Save offline on this device" description="No internet connection right now. Save the photo with basic details and XPNS will read and sync it when you're back online."/>
          <form onSubmit={(e) => void saveOffline(e)}>
            <FormSection title="Offline bill">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Trip *">
                  <Input required maxLength={160} placeholder="e.g. Pune site visit" value={offlineTrip} onChange={(e) => { setOfflineTrip(e.target.value); }}/>
                </Field>
                <Field label="Project / client *">
                  <Input required maxLength={160} value={offlineProject} onChange={(e) => { setOfflineProject(e.target.value); }}/>
                </Field>
                <Field label="Paid to (optional)">
                  <Input maxLength={200} placeholder="Shop or vendor name" value={offlinePaidTo} onChange={(e) => { setOfflinePaidTo(e.target.value); }}/>
                </Field>
                <Field label="Amount INR (optional)">
                  <Input type="number" step="0.01" min="0.01" placeholder="Auto-read on sync" value={offlineAmount} onChange={(e) => { setOfflineAmount(e.target.value); }}/>
                </Field>
                <Field label="Bill date">
                  <Input type="date" max={todayISO()} value={offlineDate} onChange={(e) => { setOfflineDate(e.target.value); }}/>
                </Field>
              </div>
            </FormSection>
            <div className="flex justify-end gap-2 border-t border-line bg-sunken/40 px-5 py-3.5">
              <Button type="button" variant="ghost" onClick={reset}>
                Cancel
              </Button>
              <Button type="submit">Save offline</Button>
            </div>
          </form>
        </Card>) : null}

      {step === "confirm" && prefill ? (<ConfirmForm prefill={prefill} onCancel={reset}/>) : null}

      {step === "pick" ? (<p className="mt-6 text-sm text-muted">
          Already saved a draft? Find it in <Link to="/" className="text-accent underline">My expenses</Link>.
        </p>) : null}
    </div>);
}
