import { describe, expect, it } from "vitest";
import { gstinIsValid, toCents } from "./checks";

// The bill form checks these as the person types; the bill reader itself is tested on the server.
describe("bill form checks", () => {
    it("checks the GSTIN check digit", () => {
        expect(gstinIsValid("27AAPFU0939F1ZV")).toBe(true);
        expect(gstinIsValid(" 27aapfu0939f1zv ")).toBe(true);
        expect(gstinIsValid("27AAPFU0939F1ZX")).toBe(false);
        expect(gstinIsValid("GST - 27AAPFU0939F1ZV")).toBe(false);
    });

    it("turns amounts into whole paise without float drift", () => {
        expect(toCents("1327.00")).toBe(132700);
        expect(toCents("0.1")).toBe(10);
        expect(toCents("")).toBeNull();
        expect(toCents(null)).toBeNull();
        expect(toCents("abc")).toBeNull();
    });
});
