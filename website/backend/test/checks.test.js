import { describe, expect, it } from "vitest";
import { minorToString, parseMinor, parseRateMicros, toInrPaise } from "../src/lib/money.js";
import { gstinIsValid, normaliseVendor, taxWarnings } from "../src/services/checks.js";
describe("checks", () => {
    it("validates the GSTIN check digit", () => {
        expect(gstinIsValid("27AAPFU0939F1ZV")).toBe(true);
        expect(gstinIsValid("27AAPFU0939F1ZX")).toBe(false);
        expect(gstinIsValid("not-a-gstin")).toBe(false);
    });
    it("normalises vendor names", () => {
        expect(normaliseVendor("Café  Coffee-Day")).toBe("cafcoffeeday");
    });
    it("warns about odd tax amounts", () => {
        expect(taxWarnings("", 100, 120, null)).toHaveLength(1);
        expect(taxWarnings("", 100, 100, 200)).toHaveLength(1);
        expect(taxWarnings("27AAPFU0939F1ZV", 100, 100, null)).toEqual([]);
    });
});
describe("money", () => {
    it("parses amounts exactly", () => {
        expect(parseMinor("1,234.50")).toBe(123_450);
        expect(parseMinor(450)).toBe(45_000);
        expect(parseMinor("1.234")).toBeNull();
        expect(parseRateMicros("83.25")).toBe(83_250_000);
        expect(toInrPaise(1_000, 83_250_000)).toBe(83_250);
        expect(toInrPaise(1, 83_255_000)).toBe(83); // 0.8325 rounds half-up to 0.83
        expect(minorToString(83_250)).toBe("832.50");
    });
});
