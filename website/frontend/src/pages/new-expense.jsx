import { Link } from "react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSWRConfig } from "swr";
import { ConfirmForm } from "@/components/expense/confirm-form";
import { Button } from "@/components/ui/button";
import { CameraIcon, PencilIcon, UploadIcon } from "@/components/ui/icons";
import { Card, CardHeader, FormSection, PageHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { useToast } from "@/components/ui/toast";
import { ApiError, api } from "@/lib/api";
import { todayISO } from "@/lib/format";
import { CameraCapture } from "@/components/camera-capture";
import { liveCameraPossible } from "@/lib/device-access";
import { listOfflineBills, queueOfflineBill, syncOfflineBills } from "@/lib/offline-queue";
/** What the file picker offers. The server decides from the file's own bytes; this only guides the picker. */
const ACCEPT = [
    "image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "message/rfc822",
    ".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".pdf", ".docx", ".xlsx", ".eml",
].join(",");
const EXTENSIONS = /\.(jpe?g|png|webp|heic|heif|pdf|docx|xlsx|eml)$/i;
/** Images this browser can show while the bill is read. HEIC is converted on the server first. */
const SHOWABLE = ["image/jpeg", "image/png", "image/webp"];
function kindOf(file) {
    const ext = /\.([a-z]+)$/i.exec(file.name)?.[1]?.toLowerCase() ?? "";
    return { pdf: "PDF", docx: "Word", xlsx: "Excel", eml: "Email", heic: "iPhone photo", heif: "iPhone photo" }[ext] ?? "Bill";
}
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
          <span className={`flex size-5 items-center justify-center rounded-full text-[11px] font-semibold tabular transition-colors ${i < at ? "bg-accent text-on-accent" : i === at ? "bg-signal/15 text-accent ring-1 ring-signal/60" : "border border-line-strong text-subtle"}`}>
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
    const [readingKind, setReadingKind] = useState("Bill");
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
    /** Several bills chosen at once are read one after another; each is checked before the next. */
    const [waiting, setWaiting] = useState([]);
    /** An uploaded photo that looks blurry or tiny: retake it, or read it anyway. */
    const [quality, setQuality] = useState(null);
    /** What the last error was about, so its buttons offer the right fix. */
    const [errorIsPhoto, setErrorIsPhoto] = useState(false);
    /** The live camera inside XPNS where the browser allows it, else the phone's camera app. */
    const [cameraOpen, setCameraOpen] = useState(false);
    function openCamera() {
        if (liveCameraPossible())
            setCameraOpen(true);
        else
            cameraInput.current?.click();
    }
    function handleFiles(list) {
        const files = Array.from(list ?? []);
        if (!files.length)
            return;
        setWaiting(files.slice(1));
        void handleFile(files[0]);
    }
    function nextBill() {
        const [file, ...rest] = waiting;
        setPrefill(null);
        setWaiting(rest);
        if (file)
            void handleFile(file);
        else
            setStep("pick");
    }
    async function handleFile(file) {
        setError(null);
        setInfo(null);
        setQuality(null);
        setErrorIsPhoto(file.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name));
        if (!EXTENSIONS.test(file.name) && !SHOWABLE.includes(file.type)) {
            setError(`${file.name}: use a photo (JPG, PNG, WebP, HEIC), a PDF, a Word or Excel file, or an email (.eml).`);
            setStep("pick");
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            setError(`${file.name}: files must be under 10 MB.`);
            setStep("pick");
            return;
        }
        if (!navigator.onLine) {
            setOfflineFile(file);
            setReadingPreview(SHOWABLE.includes(file.type) ? URL.createObjectURL(file) : null);
            setStep("offline");
            return;
        }
        setReadingKind(kindOf(file));
        setReadingPreview(SHOWABLE.includes(file.type) ? URL.createObjectURL(file) : null);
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
            setError(`${file.name}: ${err.message}`);
            setStep("pick");
            return;
        }
        if (receipt.duplicate_warning) {
            setError(`${file.name}: ${receipt.duplicate_warning}`);
            setStep("pick");
            return;
        }
        if (receipt.quality_warning) {
            setQuality({ receipt, warning: receipt.quality_warning });
            setStep("quality");
            return;
        }
        await readReceipt(receipt);
    }
    async function readReceipt(receipt) {
        setQuality(null);
        setStep("reading");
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
            // What the server kept: an iPhone photo becomes JPEG, an emailed bill its attachment.
            previewUrl: `/api/receipts/${String(receipt.id)}/file`,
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
    function startManual() {
        setError(null);
        setWaiting([]);
        setPrefill({ extraction: EMPTY, source: "manual", gate: null, cloudNote: null, receipt: null, previewUrl: null });
        setStep("confirm");
    }
    function reset() {
        setPrefill(null);
        setOfflineFile(null);
        setWaiting([]);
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
                handleFiles(e.dataTransfer.files);
            }} className={`flex min-h-[300px] flex-col items-center justify-center rounded-xl border border-dashed px-6 py-12 text-center transition-colors ${dragging ? "border-accent bg-accent-soft/60" : "border-line-strong bg-surface hover:border-accent/50"}`}>
            <div aria-hidden="true" className="relative mb-6 h-[84px] w-[120px]">
              <div className="torn-edge absolute left-2 top-2 h-[72px] w-[56px] -rotate-[8deg] rounded-t-[4px] border border-b-0 border-line-strong/60 bg-paper"/>
              <div className="torn-edge absolute right-2 top-1 h-[74px] w-[56px] rotate-[7deg] rounded-t-[4px] border border-b-0 border-line-strong/60 bg-paper"/>
              <div className="torn-edge absolute left-1/2 top-0 flex h-[80px] w-[60px] -translate-x-1/2 flex-col gap-1.5 rounded-t-[4px] border border-b-0 border-line-strong/70 bg-surface px-2.5 pt-3 shadow-raised">
                <span className="h-[3px] w-full rounded bg-ink/20"/>
                <span className="h-[3px] w-4/5 rounded bg-ink/15"/>
                <span className="h-[3px] w-3/5 rounded bg-ink/15"/>
                <span className="mt-2 h-[3px] w-full rounded bg-accent/60"/>
              </div>
              <span className="absolute -bottom-1 -right-1 flex size-8 items-center justify-center rounded-full bg-accent text-on-accent shadow-raised ring-4 ring-surface">
                <UploadIcon width={15} height={15}/>
              </span>
            </div>
            <p className="text-base font-semibold tracking-[-0.01em]"><span className="md:hidden">Add your bill</span><span className="max-md:hidden">Drop bills here</span></p>
            <p className="mt-1 max-w-md text-sm text-muted">
              Photos (JPG, PNG, WebP, iPhone HEIC), PDFs, Word or Excel files, or a forwarded email (.eml). Up to 10 MB each. Choose several at once and check them one by one.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <Button type="button" onClick={openCamera}>
                <CameraIcon /> Take a photo
              </Button>
              <Button type="button" variant="secondary" onClick={() => fileInput.current?.click()}>
                Choose a file
              </Button>
            </div>
            {error ? (<div className="mt-6 w-full max-w-md text-left">
                <Notice tone="error">{error}</Notice>
                <div className="mt-2 flex flex-wrap gap-2">
                  {errorIsPhoto ? (<Button type="button" size="sm" onClick={openCamera}>
                      <CameraIcon width={14} height={14}/> Take it again
                    </Button>) : null}
                  <Button type="button" size="sm" variant={errorIsPhoto ? "secondary" : "primary"} onClick={() => fileInput.current?.click()}>
                    Choose another file
                  </Button>
                </div>
              </div>) : null}
            {waiting.length ? (<div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-sm">
                <span className="text-muted">{waiting.length} more {waiting.length === 1 ? "bill" : "bills"} waiting.</span>
                <Button type="button" size="sm" variant="secondary" onClick={nextBill}>Continue with the next</Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => { setWaiting([]); setError(null); }}>Drop them</Button>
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
            <button type="button" onClick={startManual} className="group flex items-center gap-3 rounded-xl border border-line bg-surface p-4 text-left shadow-card hover:border-line-strong">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-sunken text-muted ring-1 ring-inset ring-line transition-colors group-hover:text-accent">
                <PencilIcon />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">No bill?</span>
                <span className="block text-xs text-muted">Auto fare, tip, parking: enter it by hand.</span>
              </span>
            </button>
          </div>

        </div>) : null}

      {cameraOpen ? (<CameraCapture onCapture={(file) => {
                setCameraOpen(false);
                handleFiles([file]);
            }} onClose={() => { setCameraOpen(false); }} onFallback={() => {
                setCameraOpen(false);
                cameraInput.current?.click();
            }}/>) : null}
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { handleFiles(e.target.files); e.target.value = ""; }}/>
      <input ref={fileInput} type="file" accept={ACCEPT} multiple className="sr-only" onChange={(e) => { handleFiles(e.target.files); e.target.value = ""; }}/>

      {step === "quality" && quality ? (<Card className="flex flex-col items-center gap-8 px-6 py-10 sm:flex-row sm:justify-center sm:gap-12">
          <div className="h-[260px] w-[190px] shrink-0 overflow-hidden rounded-lg border border-line bg-sunken">
            {readingPreview ? (<img src={readingPreview} alt="The photo just taken" className="size-full object-cover"/>) : (<img src={`/api/receipts/${String(quality.receipt.id)}/file`} alt="The photo just taken" className="size-full object-cover"/>)}
          </div>
          <div className="max-w-sm text-center sm:text-left">
            <p className="text-base font-semibold tracking-[-0.01em]">Check this photo first</p>
            <p className="mt-1.5 text-sm text-muted">{quality.warning}</p>
            <p className="mt-1.5 text-sm text-muted">The founder approves from this photo, and it goes into the Excel as it is.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2 sm:justify-start">
              <Button type="button" onClick={() => { setQuality(null); setStep("pick"); openCamera(); }}>
                <CameraIcon /> Retake photo
              </Button>
              <Button type="button" variant="secondary" onClick={() => void readReceipt(quality.receipt)}>
                Use this photo
              </Button>
            </div>
          </div>
        </Card>) : null}

      {step === "reading" ? (<Card className="flex flex-col items-center gap-8 px-6 py-12 sm:flex-row sm:justify-center sm:gap-12">
          <div className="relative h-[260px] w-[190px] overflow-hidden rounded-lg border border-line bg-sunken">
            {readingPreview ? (<img src={readingPreview} alt="" className="size-full object-cover"/>) : (<div className="flex size-full items-center justify-center text-xs text-subtle">{readingKind}</div>)}
            <div className="scan-line absolute inset-x-0 h-0.5 bg-signal" aria-hidden="true"/>
          </div>
          <div className="max-w-xs text-center sm:text-left" role="status">
            <p className="text-base font-semibold tracking-[-0.01em]">{progress}</p>
            <p className="mt-1.5 text-sm text-muted">Usually a few seconds; up to a minute if XPNS has been idle a while. You check every field before anything is submitted.</p>
            {waiting.length ? <p className="mt-3 text-sm font-medium text-accent">{waiting.length} more {waiting.length === 1 ? "bill" : "bills"} after this one.</p> : null}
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

      {step === "confirm" && prefill ? (<ConfirmForm key={prefill.receipt?.id ?? "manual"} prefill={prefill} onCancel={waiting.length ? nextBill : reset} onNext={waiting.length ? nextBill : null} waiting={waiting.length}/>) : null}

      {step === "pick" ? (<p className="mt-6 text-sm text-muted">
          Already saved a draft? Find it in <Link to="/bills?status=draft&month=all" className="text-accent underline">Bills</Link>.
        </p>) : null}
    </div>);
}
