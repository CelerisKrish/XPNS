/**
 * The bill as the employee uploaded it, as pictures for the Excel's proof gallery.
 *
 * - Photos go in as the very same file the employee uploaded.
 * - PDFs are drawn page by page, every page (up to 30), exactly as they print, and the original
 *   PDF travels with them too.
 * - Word, Excel and email bills, which have no picture of their own, are set as a printed slip
 *   of their text, and the original file itself travels with them (`original`).
 */
import { createRequire } from "node:module";
import path from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import sharp from "sharp";
import { TEXT_DOCUMENTS, documentText } from "./documents.js";

const WIDTH = 1100; // pixels: sharp in Excel at any zoom, small enough to keep the file light
const MAX_PAGES = 30; // a bill longer than this is shown in part; its original PDF is attached
const require = createRequire(import.meta.url);
const PDFJS_DIR = path.dirname(require.resolve("pdfjs-dist/package.json"));
// pdf.js wants these as folders with a trailing "/", forward slashes even on Windows.
const folder = (name) => `${path.join(PDFJS_DIR, name).replaceAll("\\", "/")}/`;
const STANDARD_FONTS = folder("standard_fonts");
const CMAPS = folder("cmaps");

async function asJpeg(input) {
    const { data, info } = await sharp(input)
        .rotate()
        .flatten({ background: "#ffffff" })
        .resize({ width: WIDTH, height: WIDTH * 2, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 82, mozjpeg: true })
        .toBuffer({ resolveWithObject: true });
    return { data, ext: "jpeg", width: info.width, height: info.height };
}

/**
 * A photo exactly as uploaded: the same file, byte for byte. Only a photo Excel cannot show
 * (WebP), or one the phone stored sideways (EXIF orientation), is converted, without loss.
 */
async function original(data) {
    const meta = await sharp(data).metadata();
    const upright = !meta.orientation || meta.orientation === 1;
    const ext = meta.format === "jpeg" ? "jpeg" : meta.format === "png" ? "png" : null;
    if (ext && upright)
        return { data, ext, width: meta.width, height: meta.height };
    const { data: png, info } = await sharp(data).rotate().png().toBuffer({ resolveWithObject: true });
    return { data: png, ext: "png", width: info.width, height: info.height };
}

async function pdfPages(data) {
    const task = getDocument({
        data: new Uint8Array(data),
        standardFontDataUrl: STANDARD_FONTS,
        cMapUrl: CMAPS,
        cMapPacked: true,
        verbosity: 0,
    });
    const doc = await task.promise;
    try {
        const pages = [];
        for (let p = 1; p <= Math.min(doc.numPages, MAX_PAGES); p++) {
            const page = await doc.getPage(p);
            const base = page.getViewport({ scale: 1 });
            const viewport = page.getViewport({ scale: Math.min(3, WIDTH / base.width) });
            const { canvas, context } = doc.canvasFactory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
            context.fillStyle = "#ffffff";
            context.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvasContext: context, viewport, canvas }).promise;
            pages.push(await asJpeg(canvas.toBuffer("image/png")));
            page.cleanup();
        }
        return { pages, more: Math.max(0, doc.numPages - MAX_PAGES) };
    }
    finally {
        await task.destroy();
    }
}

const escapeSvg = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Splits long lines so the slip stays narrow, like a till receipt. */
function wrap(text, width = 36, maxLines = 70) {
    const lines = [];
    for (const raw of text.split("\n")) {
        let line = raw.replace(/\t/g, "  ");
        while (line.length > width) {
            lines.push(line.slice(0, width));
            line = line.slice(width);
        }
        lines.push(line);
    }
    return lines.length > maxLines ? [...lines.slice(0, maxLines - 1), "…"] : lines;
}
/** A Word, Excel or email bill's text, set as a clean printed slip. */
async function textSlip(text, label) {
    const lines = wrap(text.trim());
    const lineHeight = 34;
    const top = 104;
    const height = top + lines.length * lineHeight + 52;
    const body = lines
        .map((l, i) => `<text x="40" y="${String(top + i * lineHeight)}" xml:space="preserve">${escapeSvg(l)}</text>`)
        .join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="${String(height)}">
  <rect width="600" height="${String(height)}" fill="#ffffff"/>
  <rect x="0" y="0" width="600" height="6" fill="#14305e"/>
  <text x="40" y="54" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="18" font-weight="600" fill="#5b6b82" letter-spacing="1.5">${escapeSvg(label.toUpperCase())} · AS UPLOADED</text>
  <line x1="40" y1="72" x2="560" y2="72" stroke="#d5dce6" stroke-dasharray="5 5"/>
  <g font-family="Consolas, Menlo, Courier New, monospace" font-size="25" fill="#1c2738">${body}</g>
</svg>`;
    return asJpeg(Buffer.from(svg));
}

const EXTENSION = {
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
    "message/rfc822": "eml",
};
const LABEL = {
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word file",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel file",
    "message/rfc822": "Email",
};

/**
 * Pictures of one bill: { pages: [{ data, ext, width, height }], more, note, original }.
 * `note` explains anything that could not be drawn; the bill is never silently left out.
 */
export async function billPictures(data, mime) {
    try {
        if (mime.startsWith("image/"))
            return { pages: [await original(data)], more: 0, note: null };
        if (mime === "application/pdf") {
            const original = { data, kind: "PDF", ext: "pdf" };
            try {
                return { ...(await pdfPages(data)), note: null, original };
            }
            catch {
                return { pages: [], more: 0, note: "This PDF could not be drawn here: open the original below.", original };
            }
        }
        if (TEXT_DOCUMENTS.includes(mime)) {
            const kind = LABEL[mime] ?? "Document";
            const original = { data, kind, ext: EXTENSION[mime] ?? "bin" };
            const text = await documentText(data, mime);
            if (text)
                return { pages: [await textSlip(text, kind)], more: 0, note: null, original };
            return { pages: [], more: 0, note: `${kind} with no readable text: open the original below.`, original };
        }
    }
    catch {
        // fall through to the note below
    }
    return { pages: [], more: 0, note: "This bill could not be drawn here. Open it in XPNS." };
}
