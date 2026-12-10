/**
 * Checks a bill at upload, while the employee still has the paper:
 * - a damaged PDF or photo is refused (it would be useless as proof);
 * - a blurry or tiny photo is accepted with a warning, because a measure of blur is never
 *   certain enough to block a real bill.
 */
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import sharp from "sharp";

/** Whether the PDF opens and its first page can be read. */
export async function pdfOpens(data) {
    const task = getDocument({ data: new Uint8Array(data), disableFontFace: true, useSystemFonts: false, verbosity: 0 });
    try {
        const doc = await task.promise;
        if (doc.numPages < 1)
            return false;
        await (await doc.getPage(1)).getOperatorList();
        return true;
    }
    catch {
        return false;
    }
    finally {
        await task.destroy();
    }
}

/** Whether the whole photo decodes: a cut-off upload fails here. */
export async function photoOpens(data) {
    try {
        await sharp(data, { failOn: "truncated" }).stats();
        return true;
    }
    catch {
        return false;
    }
}

const SAMPLE = 1000; // px, longest side the sharpness is measured at
export const BLUR_LIMIT = 30;
export const MIN_SHORT_SIDE = 500;

/**
 * Sharpness of a photo: how strongly its edges stand out (variance of the Laplacian),
 * measured at a fixed size so a large photo is not favoured.
 */
export async function sharpness(data) {
    const { data: pixels } = await sharp(data)
        .rotate()
        .greyscale()
        .resize({ width: SAMPLE, height: SAMPLE, fit: "inside", withoutEnlargement: true })
        .convolve({ width: 3, height: 3, kernel: [0, 1, 0, 1, -4, 1, 0, 1, 0], offset: 128 })
        .raw()
        .toBuffer({ resolveWithObject: true });
    let sum = 0;
    let squares = 0;
    for (const v of pixels) {
        const d = v - 128;
        sum += d;
        squares += d * d;
    }
    const mean = sum / pixels.length;
    return squares / pixels.length - mean * mean;
}

/** A warning for a photo that may be hard to read, or null when it looks fine. */
export async function photoWarning(data) {
    const meta = await sharp(data).metadata();
    const shortSide = Math.min(meta.width ?? 0, meta.height ?? 0);
    if (shortSide && shortSide < MIN_SHORT_SIDE)
        return "This photo is very small, so the bill may be hard to read. If you can, take it again closer to the bill.";
    if ((await sharpness(data)) < BLUR_LIMIT)
        return "This photo looks blurry, so the bill may be hard to read. If you can, take it again with the bill flat and in focus.";
    return null;
}
