import { describe, expect, it } from "vitest";
import { gstinIsValid, runChecks } from "../src/services/ocr/checks.js";
import { findDate, findGstin, parseBillText, suggestCategory } from "../src/services/ocr/parse.js";
const BILL = `VAISHALI RESTAURANT
FC Road, Pune 411004
GSTIN: 27AAPFU0939F1ZV
Bill No: VR-2041   Date: 05/12/2026
Masala Dosa x2          240.00
Filter Coffee x2         80.00
Sub Total               320.00
CGST @2.5%                8.00
SGST @2.5%                8.00
Grand Total             336.00
Thank you! Visit again`;
describe("bill parser", () => {
    it("reads a printed restaurant bill", () => {
        const e = parseBillText(BILL);
        expect(e.vendor).toBe("VAISHALI RESTAURANT");
        expect(e.bill_date).toBe("2026-12-05");
        expect(e.invoice_number).toBe("VR-2041");
        expect(e.gstin).toBe("27AAPFU0939F1ZV");
        expect(e.total).toBe("336.00");
        expect(e.subtotal).toBe("320.00");
        expect(e.cgst).toBe("8.00");
        expect(e.sgst).toBe("8.00");
        expect(e.currency).toBe("INR");
    });
    it("puts the day first in Indian dates", () => {
        expect(findDate("Date: 05/12/2026")).toBe("2026-12-05");
        expect(findDate("2026-01-09")).toBe("2026-01-09");
        expect(findDate("7 Mar 2026")).toBe("2026-03-07");
        expect(findDate("31/02/2026")).toBeNull();
    });
    it("repairs a GSTIN misread by OCR", () => {
        // The 'Z' in position 14 is often read as '2'.
        expect(findGstin("GSTIN 27AAPFU0939F12V")).toBe("27AAPFU0939F1ZV");
        // Tesseract sometimes reads a bold zero as '@'.
        expect(findGstin("GSTIN: 27AAPFU@939F1ZV")).toBe("27AAPFU0939F1ZV");
        expect(findGstin("GSTIN: 27AAPFU0939F1ZX")).toBeNull();
    });
    it("suggests a category from words on the bill", () => {
        expect(suggestCategory("Hotel Saffron room tariff")).toBe("hotel");
        expect(suggestCategory("Vaishali Restaurant")).toBe("travel_meals");
    });
    it("prefers the restaurant name over an uppercase apartment address line below it", () => {
        const parsed = parseBillText("Punjab Se (Belapur)\nOM SHIV DHARSHAN APARTMENT,\nShop 23, Sector 15, Navi Mumbai\nDate: 02/11/26\nGrand Total 1327.00");
        expect(parsed.vendor).toBe("Punjab Se (Belapur)");
    });
    it("checks the GSTIN check digit", () => {
        expect(gstinIsValid("27AAPFU0939F1ZV")).toBe(true);
        expect(gstinIsValid("27AAPFU0939F1ZX")).toBe(false);
    });
});
describe("OCR gate", () => {
    it("passes a clean reading", () => {
        const gate = runChecks(parseBillText(BILL), 91, "2026-12-08");
        expect(gate.checks.filter((c) => !c.ok)).toEqual([]);
        expect(gate.passed).toBe(true);
    });
    it("fails on low confidence", () => {
        expect(runChecks(parseBillText(BILL), 50, "2026-12-08").passed).toBe(false);
    });
    it("fails a future date", () => {
        expect(runChecks(parseBillText(BILL), 91, "2026-12-01").passed).toBe(false);
    });
    it("fails when a GSTIN is printed but could not be read", () => {
        const smudged = BILL.replace("27AAPFU0939F1ZV", "27AAPF##39F1ZV");
        expect(runChecks(parseBillText(smudged), 91, "2026-12-08").passed).toBe(false);
    });
    it("fails when the amounts do not add up", () => {
        const wrong = BILL.replace("Grand Total             336.00", "Grand Total             390.00");
        expect(runChecks(parseBillText(wrong), 91, "2026-12-08").passed).toBe(false);
    });
});
// Synthetic bills shaped like real-world failures: a photographed restaurant bill and a
// payment-gateway PDF. The names and numbers are invented.
const PHOTO_OCR = `FHEEREPRINT#*%
THE SAMPLE CANTEEN Bran
Sample Hospitality Pvt Ltd
Tel: 022 0000 0000
Bill No: 00012345  Date: 02/12/2026
Table: 12  Covers: 3
PANEER TIKKA 1 400.00 ns
DAL MAKHANI 1 350.00
JEERA RICE 2 250.00 ~
Sub Total 1000.00
Service Charge @10% 100.00
VAT @12.5% 137750
Round Off 0.50
Gross Amount 1238.00
Thank you`;
const GATEWAY_PDF = `Invoicing and payments
SAMPLE RESEARCH PUBLICATION
PRIVATE LIMITED
GSTIN - 27AAPFU0939F1ZV
AMOUNT PAID  ₹  1,180.00
Transaction Reference: pay_AbC123xYz
Paid On 03 Dec 2026
DESCRIPTION  UNIT PRICE  QTY  AMOUNT
Journal Processing Fee  ₹  1,180.00  1  ₹  1,180.00
Total  ₹  1,180.00
Amount Paid  ₹  1,180.00`;
describe("real-world bill shapes", () => {
    it("reads a photographed bill with margin noise and charges", () => {
        const e = parseBillText(PHOTO_OCR);
        expect(e.vendor).toBe("THE SAMPLE CANTEEN");
        expect(e.total).toBe("1238.00");
        expect(e.subtotal).toBe("1000.00");
        // "137750" is "137.50" with the decimal point misread; the repair makes the bill add up.
        expect(e.other_charges).toBe("238.00");
        expect(e.line_items.map((i) => i.description)).toEqual(["PANEER TIKKA", "DAL MAKHANI", "JEERA RICE"]);
        expect(e.suggested_category).toBe("travel_meals");
        expect(runChecks(e, 85, "2026-12-08").passed).toBe(true);
    });
    it("reads a payment-gateway PDF invoice", () => {
        const e = parseBillText(GATEWAY_PDF);
        expect(e.vendor).toBe("SAMPLE RESEARCH PUBLICATION PRIVATE LIMITED");
        expect(e.invoice_number).toBe("pay_AbC123xYz");
        expect(e.bill_date).toBe("2026-12-03");
        expect(e.total).toBe("1180.00");
        expect(e.line_items).toEqual([{ description: "Journal Processing Fee", amount: "1180.00" }]);
        expect(e.suggested_category).not.toBe("office_supplies");
        expect(runChecks(e, 95, "2026-12-08").passed).toBe(true);
    });
    it("explains an old date instead of calling it missing", () => {
        const e = parseBillText(PHOTO_OCR.replace("02/12/2026", "21/05/2016"));
        const date = runChecks(e, 85, "2026-12-08").checks.find((c) => c.name === "Valid date");
        expect(date?.detail).toContain("more than 400 days old");
    });
});
