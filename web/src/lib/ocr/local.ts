/** Reads a bill image in the browser with Tesseract.js. The image never leaves the device for this step. */

export interface LocalReading {
  text: string;
  confidence: number;
}

export async function readImageLocally(file: Blob, onProgress?: (fraction: number) => void): Promise<LocalReading> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress?.(m.progress);
    },
  });
  try {
    const { data } = await worker.recognize(file);
    return { text: data.text, confidence: data.confidence };
  } finally {
    await worker.terminate();
  }
}
