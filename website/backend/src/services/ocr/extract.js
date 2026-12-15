/**
 * Server-side bill extraction pipeline:
 * 1. Text: a digital PDF's text layer, or the text of a Word, Excel or email bill, read here
 *    (instant); Gemini only when that text does not pass the checks.
 * 2. Photos and scanned PDFs: Gemini first. It reads them in about two seconds, while Tesseract
 *    needs ten or more on a small server and still hands most phone photos on to Gemini.
 * 3. Tesseract on the server whenever Gemini is off, out of quota or unreachable.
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

/** Gemini's reading, checked; null when Gemini is off or used up, { note } when it failed. */
async function readWithCloud(data, mime, today) {
    if (!data || !cloudConfigured() || (await remainingToday()) <= 0)
        return null;
    try {
        const extraction = { ...(await extractWithGemini(data, mime)), raw_text: null };
        const checked = runChecks(extraction, 100, today);
        const checks = checked.checks.filter((c) => c.name !== "Clear reading");
        return { extraction, gate: { checks, passed: checks.every((c) => c.ok) }, source: "cloud", cloud_note: null };
    }
    catch (err) {
        return { note: err instanceof CloudUnavailable ? err.message : "The AI reader is not available." };
    }
}

export async function extractReceipt(buffer, mime, today = todayISO()) {
    let extraction = EMPTY_EXTRACTION;
    let gate = null;

    // 1. Text: a digital PDF's text layer, or a Word, Excel or email bill. Reading it is instant.
    if (mime === "application/pdf" || TEXT_DOCUMENTS.includes(mime)) {
        const text = mime === "application/pdf" ? await pdfText(buffer) : await documentText(buffer, mime);
        if (text) {
            extraction = parseBillText(text);
            gate = runChecks(extraction, 95, today);
            if (gate.passed)
                return { extraction, gate, source: "local", cloud_note: null };
            // The AI reader gets the PDF itself, or the text of a Word, Excel or email bill.
            const cloud = await readWithCloud(TEXT_DOCUMENTS.includes(mime) ? Buffer.from(text, "utf8") : buffer, TEXT_DOCUMENTS.includes(mime) ? "text/plain" : mime, today);
            if (cloud && !cloud.note)
                return { ...cloud, extraction: { ...cloud.extraction, raw_text: extraction.raw_text } };
            return { extraction, gate, source: "manual", cloud_note: cloud?.note ?? null };
        }
        if (TEXT_DOCUMENTS.includes(mime))
            return { extraction, gate, source: "manual", cloud_note: null }; // an empty file: nothing to read
    }

    // 2. A photo or a scanned PDF: Gemini first.
    const cloud = await readWithCloud(buffer, mime, today);
    if (cloud && !cloud.note)
        return cloud;
    const cloudNote = cloud?.note ?? null;

    // 3. Gemini is off, used up or failed: Tesseract reads it on the server.
    const image = mime.startsWith("image/") ? buffer : mime === "application/pdf" ? await pdfPageImage(buffer).catch(() => null) : null;
    if (image) {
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
    return { extraction, gate, source: "manual", cloud_note: cloudNote };
}
