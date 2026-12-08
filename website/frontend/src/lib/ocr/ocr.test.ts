import { describe, expect, it } from "vitest";

import { gstinIsValid, runChecks } from "./checks";
import { findDate, findGstin, parseBillText, suggestCategory } from "./parse";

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
