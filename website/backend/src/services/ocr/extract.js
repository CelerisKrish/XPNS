/**
 * Server-side bill extraction pipeline:
 * 1. Digital PDF text layer (pdfjs-dist)
 * 2. Local OCR via Tesseract.js (images)
 * 3. Gemini LLM fallback whenever local extraction fails validation checks
 */
import { todayISO } from "../../lib/dates.js";
import { CloudUnavailable, cloudConfigured, extract as extractWithGemini, remainingToday } from "../gemini.js";
import { pdfText } from "../pdf.js";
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

    // 1. Digital PDF text layer.
    if (mime === "application/pdf") {
        const text = await pdfText(buffer);
        if (text) {
            extraction = parseBillText(text);
            gate = runChecks(extraction, 95, today);
            if (gate.passed)
                return { extraction, gate, source: "local", cloud_note: null };
        }
    }
    else {
        // 2. Photos / images: run Tesseract.js on the server first.
        try {
            const reading = await readImageWithTesseract(buffer);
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
    if (cloudConfigured() && (await remainingToday()) > 0) {
        try {
            const cloud = await extractWithGemini(buffer, mime);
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
