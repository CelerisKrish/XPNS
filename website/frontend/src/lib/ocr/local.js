/** Reads a bill image in the browser with Tesseract.js. The image never leaves the device for this step. */
const MIN_SIDE = 1600;
const MAX_SIDE = 2400;
/**
 * Prepares a phone photo for OCR: applies the camera's rotation, sizes it so the text is large
 * enough to read, turns it grey, stretches the contrast and crops away the table around the paper.
 * Falls back to the original image if the browser cannot do this.
 */
export async function prepareForOcr(file) {
    if (typeof createImageBitmap !== "function" || typeof document === "undefined")
        return file;
    try {
        const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
        const longest = Math.max(bitmap.width, bitmap.height);
        const scale = longest < MIN_SIDE ? MIN_SIDE / longest : Math.min(1, MAX_SIDE / longest);
        const width = Math.round(bitmap.width * scale);
        const height = Math.round(bitmap.height * scale);
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx)
            return file;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(bitmap, 0, 0, width, height);
        bitmap.close();
        const image = ctx.getImageData(0, 0, width, height);
        const px = image.data;
        const grey = new Uint8ClampedArray(width * height);
        const histogram = new Array(256).fill(0);
        for (let i = 0; i < grey.length; i++) {
            const g = Math.round(0.299 * (px[i * 4] ?? 0) + 0.587 * (px[i * 4 + 1] ?? 0) + 0.114 * (px[i * 4 + 2] ?? 0));
            grey[i] = g;
            histogram[g] = (histogram[g] ?? 0) + 1;
        }
        // Contrast stretch between the 1st and 99th percentile, so faded thermal print turns dark.
        const percentile = (p) => {
            let seen = 0;
            for (let v = 0; v < 256; v++) {
                seen += histogram[v] ?? 0;
                if (seen >= grey.length * p)
                    return v;
            }
            return 255;
        };
        const low = percentile(0.01);
        const high = Math.max(low + 1, percentile(0.99));
        for (let i = 0; i < grey.length; i++)
            grey[i] = ((grey[i] ?? 0) - low) * (255 / (high - low));
        const crop = paperBounds(grey, width, height);
        for (let i = 0; i < grey.length; i++) {
            const g = grey[i] ?? 0;
            px[i * 4] = g;
            px[i * 4 + 1] = g;
            px[i * 4 + 2] = g;
            px[i * 4 + 3] = 255;
        }
        ctx.putImageData(image, 0, 0);
        const out = document.createElement("canvas");
        out.width = crop.w;
        out.height = crop.h;
        out.getContext("2d")?.drawImage(canvas, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
        const blob = await new Promise((resolve) => { out.toBlob(resolve, "image/png"); });
        return blob ?? file;
    }
    catch {
        return file;
    }
}
/** The bright paper inside a photo: rows and columns that are mostly light. Whole image if unsure. */
function paperBounds(grey, width, height) {
    const full = { x: 0, y: 0, w: width, h: height };
    const rowBright = new Array(height).fill(0);
    const colBright = new Array(width).fill(0);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if ((grey[y * width + x] ?? 0) > 170) {
                rowBright[y] = (rowBright[y] ?? 0) + 1;
                colBright[x] = (colBright[x] ?? 0) + 1;
            }
        }
    }
    const span = (counts, size) => {
        const isPaper = (c) => c > size * 0.35;
        const first = counts.findIndex(isPaper);
        let last = counts.length - 1;
        while (last > first && !isPaper(counts[last] ?? 0))
            last--;
        return first < 0 ? null : { start: first, end: last };
    };
    const rows = span(rowBright, width);
    const cols = span(colBright, height);
    if (!rows || !cols)
        return full;
    const margin = Math.round(Math.max(width, height) * 0.01);
    const x = Math.max(0, cols.start - margin);
    const y = Math.max(0, rows.start - margin);
    const w = Math.min(width, cols.end + margin) - x;
    const h = Math.min(height, rows.end + margin) - y;
    const share = (w * h) / (width * height);
    return share >= 0.3 && share <= 0.97 ? { x, y, w, h } : full;
}
export async function readImageLocally(file, onProgress) {
    const prepared = await prepareForOcr(file);
    const { createWorker } = await import("tesseract.js");
    const worker = await createWorker("eng", 1, {
        logger: (m) => {
            if (m.status === "recognizing text")
                onProgress?.(m.progress);
        },
    });
    try {
        await worker.setParameters({ preserve_interword_spaces: "1" });
        const { data } = await worker.recognize(prepared);
        return { text: data.text, confidence: data.confidence };
    }
    finally {
        await worker.terminate();
    }
}
