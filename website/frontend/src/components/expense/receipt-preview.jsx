import { useEffect, useState } from "react";
import { ArrowRightIcon } from "@/components/ui/icons";
import { isNativeApp, openFileInApp } from "@/lib/native";

const MAX_PAGES = 3;
const SCALE = 2; // sharp on high-density screens, still light for a one-page bill

/**
 * Draws the first pages of a PDF as images, so a PDF bill looks like a photographed one
 * everywhere, phones included (most mobile browsers cannot show a PDF inside a page).
 */
async function pdfPages(src) {
    // The legacy build brings what older browsers lack (e.g. Uint8Array.toHex, Chrome 140+), so
    // PDFs also draw in Android phones whose System WebView is not up to date.
    const [pdfjs, worker] = await Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"), import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")]);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const data = new Uint8Array(await (await fetch(src, { credentials: "include" })).arrayBuffer());
    const task = pdfjs.getDocument({ data });
    try {
        const doc = await task.promise;
        const urls = [];
        for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n += 1) {
            const page = await doc.getPage(n);
            const viewport = page.getViewport({ scale: SCALE });
            const canvas = document.createElement("canvas");
            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);
            await page.render({ canvas, viewport }).promise;
            const blob = await new Promise((resolve, reject) => {
                canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not draw the PDF page."))), "image/png");
            });
            urls.push(URL.createObjectURL(blob));
        }
        return { urls, more: doc.numPages - urls.length };
    }
    finally {
        await task.destroy();
    }
}

function PdfPages({ src }) {
    const [state, setState] = useState({ src: null, urls: [], more: 0, failed: false });
    useEffect(() => {
        let live = true;
        let made = [];
        pdfPages(src)
            .then(({ urls, more }) => {
            made = urls;
            if (live)
                setState({ src, urls, more, failed: false });
            else
                urls.forEach((u) => { URL.revokeObjectURL(u); });
        })
            .catch(() => {
            if (live)
                setState({ src, urls: [], more: 0, failed: true });
        });
        return () => {
            live = false;
            made.forEach((u) => { URL.revokeObjectURL(u); });
        };
    }, [src]);
    if (state.src !== src)
        return <div className="skeleton aspect-[1/1.414] w-full rounded-md bg-sunken" aria-label="Loading the bill"/>;
    if (state.failed)
        return (<p className="px-4 py-16 text-center text-sm text-muted">
        This PDF could not be shown here.{" "}
        <FileLink src={src} name="XPNS-bill.pdf" className="font-medium text-accent hover:underline">
          Open it
        </FileLink>
      </p>);
    return (<div className="space-y-3">
      {state.urls.map((u, i) => (<img key={u} src={u} alt={`Bill, page ${String(i + 1)}`} className="w-full rounded-md bg-white ring-1 ring-line"/>))}
      {state.more > 0 ? <p className="text-center text-xs text-muted">{state.more} more page{state.more === 1 ? "" : "s"} in the PDF</p> : null}
    </div>);
}

/**
 * A link to the bill file. In a browser it opens as usual; in the Android app the file goes to the
 * phone's own viewer (Gallery, a PDF viewer, Word), which the app's web view cannot be.
 */
function FileLink({ src, name, className, children }) {
    return (<a href={src} target="_blank" rel="noreferrer" className={className} onClick={(event) => {
            if (!isNativeApp())
                return;
            event.preventDefault();
            openFileInApp(src, name).catch(() => { window.alert("Could not open the bill. Check the connection and try again."); });
        }}>
      {children}
    </a>);
}

/** The bill beside its details: a framed, scrollable panel that fits photos and PDFs alike. */
const DOCUMENTS = {
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel",
    "message/rfc822": "Email",
};
export function ReceiptPreview({ src, mime }) {
    const isPdf = mime === "application/pdf";
    const document = DOCUMENTS[mime];
    if (document) {
        // Browsers cannot show Word, Excel or email files inside a page: offer the file itself.
        return (<figure className="overflow-hidden rounded-xl border border-line bg-surface shadow-card">
        <figcaption className="flex items-center gap-2 border-b border-line px-4 py-2.5 text-[13px] font-semibold">
          Bill
          <span className="rounded bg-sunken px-1.5 py-px font-mono text-[11px] font-medium text-muted ring-1 ring-inset ring-line">{document}</span>
        </figcaption>
        <div className="max-h-[440px] overflow-y-auto bg-sunken/70 p-4 sm:max-h-[620px] sm:p-5">
          <img src={src.replace(/\/file$/, "/preview")} alt={`The ${document} bill as it will appear in the Excel and PDF`} className="mx-auto w-full max-w-[360px] rounded-md bg-white ring-1 ring-line"/>
          <p className="mx-auto mt-3 max-w-[360px] text-center text-xs text-muted">
            This is how the bill appears in the Excel and the PDF. The original {document} file is attached to both, exactly as uploaded.
          </p>
          <p className="mt-2 text-center">
            <FileLink src={src} name={`XPNS-bill.${document === "Word" ? "docx" : document === "Excel" ? "xlsx" : "eml"}`} className="inline-flex items-center gap-1 text-[13px] font-medium text-accent hover:text-accent">
              Download the {document} file
              <ArrowRightIcon width={13} height={13}/>
            </FileLink>
          </p>
        </div>
      </figure>);
    }
    return (<figure className="overflow-hidden rounded-xl border border-line bg-surface shadow-card">
      <figcaption className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
        <span className="flex items-center gap-2 text-[13px] font-semibold">
          Bill
          <span className="rounded bg-sunken px-1.5 py-px font-mono text-[11px] font-medium text-muted ring-1 ring-inset ring-line">
            {isPdf ? "PDF" : "Photo"}
          </span>
        </span>
        <FileLink src={src} name={isPdf ? "XPNS-bill.pdf" : "XPNS-bill.jpg"} className="inline-flex items-center gap-1 text-[12.5px] font-medium text-muted transition-colors hover:text-accent">
          Open full size
          <ArrowRightIcon width={13} height={13}/>
        </FileLink>
      </figcaption>
      <div className="max-h-[440px] overflow-y-auto bg-sunken/70 p-4 sm:max-h-[620px] sm:p-5">
        {isPdf ? (<PdfPages src={src}/>) : (<FileLink src={src} name="XPNS-bill.jpg" className="block">
            <img src={src} alt="Bill" className="mx-auto max-h-[560px] w-auto max-w-full rounded-md bg-white ring-1 ring-line object-contain"/>
          </FileLink>)}
      </div>
    </figure>);
}
