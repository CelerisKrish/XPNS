/** Server-side Tesseract.js OCR with image preprocessing and a single lazily initialized, serialized worker. */
import sharp from "sharp";

const MIN_SIDE = 1600;
const MAX_SIDE = 2400;

let workerPromise = null;
let queue = Promise.resolve();

/**
 * Prepares a receipt photo for OCR: applies EXIF rotation, scales the longest side
 * into [1600, 2400], converts to greyscale, stretches contrast, and sharpens text.
 */
async function prepareForOcr(buffer) {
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
        return await pipeline.grayscale().normalise().sharpen().png().toBuffer();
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
        const prepared = await prepareForOcr(buffer);
        const worker = await getWorker();
        const { data } = await worker.recognize(prepared);
        return { text: data.text, confidence: data.confidence };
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
