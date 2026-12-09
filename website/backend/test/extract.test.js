import { beforeEach, describe, expect, it, vi } from "vitest";

const mockReadImageWithTesseract = vi.fn();
const mockCloudConfigured = vi.fn();
const mockRemainingToday = vi.fn();
const mockExtractWithGemini = vi.fn();

vi.mock("../src/services/ocr/tesseract.js", () => ({
    readImageWithTesseract: mockReadImageWithTesseract,
    closeOcrWorker: vi.fn(),
}));

vi.mock("../src/services/gemini.js", () => ({
    CloudUnavailable: class CloudUnavailable extends Error {},
    cloudConfigured: mockCloudConfigured,
    remainingToday: mockRemainingToday,
    extract: mockExtractWithGemini,
}));

const { extractReceipt } = await import("../src/services/ocr/extract.js");

const CLEAN_BILL = `VAISHALI RESTAURANT
GSTIN: 27AAPFU0939F1ZV
Bill No: VR-2041   Date: 05/12/2026
Masala Dosa x2          240.00
Filter Coffee x2         80.00
Sub Total               320.00
CGST @2.5%                8.00
SGST @2.5%                8.00
Grand Total             336.00`;

describe("server-side OCR extraction pipeline", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockCloudConfigured.mockReturnValue(false);
        mockRemainingToday.mockResolvedValue(0);
    });

    it("uses Tesseract.js first for images and skips LLM when checks pass", async () => {
        mockReadImageWithTesseract.mockResolvedValue({ text: CLEAN_BILL, confidence: 92 });
        mockCloudConfigured.mockReturnValue(true);
        mockRemainingToday.mockResolvedValue(10);

        const res = await extractReceipt(Buffer.from("fake-png"), "image/png", "2026-12-08");

        expect(res.source).toBe("local");
        expect(res.gate?.passed).toBe(true);
        expect(res.extraction.vendor).toBe("VAISHALI RESTAURANT");
        expect(res.extraction.total).toBe("336.00");
        expect(mockReadImageWithTesseract).toHaveBeenCalledTimes(1);
        expect(mockExtractWithGemini).not.toHaveBeenCalled();
    });

    it("falls back to Gemini LLM when Tesseract checks fail", async () => {
        mockReadImageWithTesseract.mockResolvedValue({ text: "blurry unreadable text", confidence: 35 });
        mockCloudConfigured.mockReturnValue(true);
        mockRemainingToday.mockResolvedValue(10);
        mockExtractWithGemini.mockResolvedValue({
            vendor: "Hotel Saffron",
            bill_date: "2026-12-05",
            invoice_number: "HS-118",
            currency: "INR",
            total: "4720.00",
            subtotal: "4000.00",
            gstin: "27AAPFU0939F1ZV",
            cgst: "360.00",
            sgst: "360.00",
            igst: null,
            other_charges: null,
            payment_mode: "card",
            line_items: [{ description: "Room Tariff", amount: "4000.00" }],
            language: "en",
            suggested_category: "hotel",
            is_handwritten: false,
            raw_text: null,
        });

        const res = await extractReceipt(Buffer.from("fake-png"), "image/png", "2026-12-08");

        expect(mockReadImageWithTesseract).toHaveBeenCalledTimes(1);
        expect(mockExtractWithGemini).toHaveBeenCalledTimes(1);
        expect(res.source).toBe("cloud");
        expect(res.gate?.passed).toBe(true);
        expect(res.extraction.vendor).toBe("Hotel Saffron");
        expect(res.extraction.total).toBe("4720.00");
    });

    it("returns manual source with partial gate when Tesseract fails and LLM is off", async () => {
        mockReadImageWithTesseract.mockResolvedValue({ text: "unreadable", confidence: 20 });

        const res = await extractReceipt(Buffer.from("fake-png"), "image/png", "2026-12-08");

        expect(res.source).toBe("manual");
        expect(res.gate?.passed).toBe(false);
        expect(mockExtractWithGemini).not.toHaveBeenCalled();
    });
});
