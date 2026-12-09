/** Server-side Tesseract.js OCR with a single lazily initialized, serialized worker. */
let workerPromise = null;
let queue = Promise.resolve();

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
        const { data } = await worker.recognize(buffer);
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
