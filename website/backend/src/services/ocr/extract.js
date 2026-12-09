/**
 * Server-side bill extraction pipeline:
 * 1. Text: a digital PDF's text layer, or the text of a Word, Excel or email bill
 * 2. Local OCR via Tesseract.js (photos, and the page picture of a scanned PDF)
 * 3. Gemini LLM fallback whenever local extraction fails validation checks
 */
import { todayISO } from "../../lib/dates.js";
import { CloudUnavailable, cloudConfigured, extract as extractWithGemini, remainingToday } from "../gemini.js";
import { TEXT_DOCUMENTS, documentText } from "../documents.js";
import { pdfPageImage, pdfText } from "../pdf.js";
import { runChecks } from "./checks.js";
import { parseBillText } from "./parse.js";
import { readImageWithTesseract } from "./tesseract.js";

export const EMPTY_EXTRACTION = {
    vendor: null,
    bill_date: null,
    invoice_number: null,
    currency: "INR",
    total: null,
    subtotal: null,
    gstin: null,
    cgst: null,
    sgst: null,
    igst: null,
    other_charges: null,
    payment_mode: null,
    line_items: [],
    language: null,
    suggested_category: null,
    is_handwritten: null,
    raw_text: null,
};

export async function extractReceipt(buffer, mime, today = todayISO()) {
    let extraction = EMPTY_EXTRACTION;
    let gate = null;
    let source = "manual";
    let cloudNote = null;

    // The AI reader gets the file itself, or the text of a Word, Excel or email bill.
    let cloudData = buffer;
    let cloudMime = mime;
    // 1. Text: a digital PDF's text layer, or a Word, Excel or email bill.
    let image = mime.startsWith("image/") ? buffer : null;
    if (mime === "application/pdf" || TEXT_DOCUMENTS.includes(mime)) {
        const text = mime === "application/pdf" ? await pdfText(buffer) : await documentText(buffer, mime);
        if (text) {
            extraction = parseBillText(text);
            gate = runChecks(extraction, 95, today);
            if (gate.passed)
                return { extraction, gate, source: "local", cloud_note: null };
            if (TEXT_DOCUMENTS.includes(mime)) {
                cloudData = Buffer.from(text, "utf8");
                cloudMime = "text/plain";
            }
        }
        else if (mime === "application/pdf") {
            // A scanned PDF: read the photo inside it.
            image = await pdfPageImage(buffer);
        }
        else {
            cloudData = null; // an empty Word, Excel or email file: nothing to send
        }
    }
    if (image) {
        // 2. Photos: run Tesseract.js on the server first.
        try {
            const reading = await readImageWithTesseract(image);
            extraction = parseBillText(reading.text);
            gate = runChecks(extraction, reading.confidence, today);
            if (gate.passed)
                return { extraction, gate, source: "local", cloud_note: null };
        }
        catch {
            gate = null;
        }
    }

    // 3. Fallback to Gemini LLM if local reading did not pass all checks.
    if (cloudData && cloudConfigured() && (await remainingToday()) > 0) {
        try {
            const cloud = await extractWithGemini(cloudData, cloudMime);
            extraction = { ...cloud, raw_text: extraction.raw_text };
            const checked = runChecks(extraction, 100, today);
            const checks = checked.checks.filter((c) => c.name !== "Clear reading");
            gate = { checks, passed: checks.every((c) => c.ok) };
            source = "cloud";
        }
        catch (err) {
            cloudNote = err instanceof CloudUnavailable ? err.message : "The AI reader is not available.";
        }
    }

    return { extraction, gate, source, cloud_note: cloudNote };
}
