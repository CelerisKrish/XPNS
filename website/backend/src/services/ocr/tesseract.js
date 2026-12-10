/** Server-side Tesseract.js OCR with image preprocessing and a single lazily initialized, serialized worker. */
import sharp from "sharp";

const MIN_SIDE = 1800;
const MAX_SIDE = 2600;
const RETRY_CONFIDENCE = 70;

let workerPromise = null;
let queue = Promise.resolve();

/**
 * Prepares a receipt photo for OCR: applies EXIF rotation, scales the longest side
 * into [1800, 2600], converts to greyscale, and applies either standard sharpening
 * or adaptive contrast + thresholding for noisy/unevenly lit thermal receipts.
 */
async function prepareForOcr(buffer, mode = "standard") {
    try {
        const meta = await sharp(buffer).rotate().metadata();
        const width = meta.width ?? 0;
        const height = meta.height ?? 0;
        const longest = Math.max(width, height);
        let pipeline = sharp(buffer).rotate();
        if (longest > 0) {
            const scale = longest < MIN_SIDE ? MIN_SIDE / longest : Math.min(1, MAX_SIDE / longest);
            if (scale !== 1) {
                pipeline = pipeline.resize({
                    width: Math.round(width * scale),
                    height: Math.round(height * scale),
                    fit: "inside",
                    kernel: "lanczos3",
                });
            }
        }
        if (mode === "binarized") {
            return await pipeline
                .grayscale()
                .clahe({ width: 64, height: 64, maxSlope: 3 })
                .median(3)
                .normalise()
                .threshold(145)
                .png()
                .toBuffer();
        }
        return await pipeline.grayscale().normalise().sharpen({ sigma: 1.2 }).png().toBuffer();
    }
    catch {
        return buffer;
    }
}

async function getWorker() {
    if (!workerPromise) {
        workerPromise = (async () => {
            const { createWorker } = await import("tesseract.js");
            const worker = await createWorker("eng", 1);
            await worker.setParameters({ preserve_interword_spaces: "1" });
            return worker;
        })().catch((err) => {
            workerPromise = null;
            throw err;
        });
    }
    return workerPromise;
}

export function readImageWithTesseract(buffer) {
    const task = queue.then(async () => {
        const worker = await getWorker();
        const standard = await prepareForOcr(buffer, "standard");
        const first = await worker.recognize(standard);
        if (first.data.confidence >= RETRY_CONFIDENCE)
            return { text: first.data.text, confidence: first.data.confidence };
        // Low-confidence photo (e.g. uneven lighting or faint thermal print): retry with adaptive binarization.
        const binarized = await prepareForOcr(buffer, "binarized");
        const second = await worker.recognize(binarized);
        return second.data.confidence > first.data.confidence
            ? { text: second.data.text, confidence: second.data.confidence }
            : { text: first.data.text, confidence: first.data.confidence };
    });
    queue = task.then(() => undefined, () => undefined);
    return task;
}

export async function closeOcrWorker() {
    const current = workerPromise;
    workerPromise = null;
    if (!current)
        return;
    const worker = await current.catch(() => null);
    if (worker)
        await worker.terminate();
}
