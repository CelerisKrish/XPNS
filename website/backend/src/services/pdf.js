/**
 * Reads the text layer of a PDF bill (e-invoices, airline and hotel PDFs), rebuilt line by line
 * so the same bill parser can read it. Scanned PDFs have no text layer: pdfPageImage hands their
 * page picture to the photo reader instead.
 */
import { OPS, getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import sharp from "sharp";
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

/** Waits for a decoded image of the page; pdf.js resolves it through a callback. */
function pageObject(page, name) {
    return new Promise((resolve) => {
        const store = name.startsWith("g_") ? page.commonObjs : page.objs;
        store.get(name, resolve);
    });
}
/**
 * A scanned PDF is a photo inside a PDF. Returns the largest picture on its first page as PNG,
 * for the photo reader, or null when the page holds no picture.
 */
export async function pdfPageImage(data) {
    const task = getDocument({
        data: new Uint8Array(data),
        disableFontFace: true,
        useSystemFonts: false,
        isOffscreenCanvasSupported: false,
        verbosity: 0,
    });
    try {
        const doc = await task.promise;
        const page = await doc.getPage(1);
        const ops = await page.getOperatorList();
        let best = null;
        for (let i = 0; i < ops.fnArray.length; i++) {
            if (ops.fnArray[i] !== OPS.paintImageXObject)
                continue;
            const image = await pageObject(page, ops.argsArray[i][0]);
            if (!image?.data || !image.width || !image.height)
                continue;
            if (!best || image.width * image.height > best.width * best.height)
                best = image;
        }
        if (!best || best.width < 200 || best.height < 200)
            return null;
        // kind: 1 = 1 bit per pixel, 2 = RGB, 3 = RGBA.
        if (best.kind === 1) {
            const rowBytes = Math.ceil(best.width / 8);
            const gray = Buffer.alloc(best.width * best.height);
            for (let y = 0; y < best.height; y++)
                for (let x = 0; x < best.width; x++)
                    gray[y * best.width + x] = (best.data[y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0;
            return await sharp(gray, { raw: { width: best.width, height: best.height, channels: 1 } }).png().toBuffer();
        }
        const channels = best.kind === 3 ? 4 : 3;
        return await sharp(Buffer.from(best.data.buffer, best.data.byteOffset, best.width * best.height * channels), { raw: { width: best.width, height: best.height, channels } })
            .png()
            .toBuffer();
    }
    catch {
        return null;
    }
    finally {
        await task.destroy();
    }
}
