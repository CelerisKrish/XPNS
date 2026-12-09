/**
 * Reads the text layer of a PDF bill (e-invoices, airline and hotel PDFs), rebuilt line by line
 * so the same bill parser can read it. Scanned PDFs have no text layer: the browser OCRs those.
 */
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
const MAX_PAGES = 3;
const MAX_CHARS = 20_000;
function isTextItem(item) {
    return typeof item === "object" && item !== null && "str" in item && "transform" in item;
}
export async function pdfText(data) {
    const task = getDocument({
        data: new Uint8Array(data),
        disableFontFace: true,
        useSystemFonts: false,
        verbosity: 0,
    });
    try {
        const doc = await task.promise;
        const lines = [];
        for (let p = 1; p <= Math.min(doc.numPages, MAX_PAGES); p++) {
            const page = await doc.getPage(p);
            const content = await page.getTextContent();
            const pieces = [];
            for (const item of content.items) {
                if (isTextItem(item) && item.str.trim())
                    pieces.push({ str: item.str, x: Number(item.transform[4] ?? 0), y: Number(item.transform[5] ?? 0) });
            }
            // Group pieces into rows (same baseline within 3pt), top to bottom, left to right.
            pieces.sort((a, b) => b.y - a.y || a.x - b.x);
            let row = [];
            const flush = () => {
                if (row.length)
                    lines.push(row.sort((a, b) => a.x - b.x).map((r) => r.str.trim()).join("  "));
                row = [];
            };
            for (const piece of pieces) {
                if (row.length && Math.abs((row[0]?.y ?? 0) - piece.y) > 3)
                    flush();
                row.push(piece);
            }
            flush();
        }
        const text = lines.join("\n").slice(0, MAX_CHARS);
        return /[A-Za-z0-9]{3,}/.test(text) ? text : null;
    }
    catch {
        return null; // damaged or encrypted PDF: the employee fills it in by hand
    }
    finally {
        await task.destroy();
    }
}
