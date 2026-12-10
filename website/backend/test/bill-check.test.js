import { describe, expect, it } from "vitest";
import { compareWithBill, readBillText, storedReading } from "../src/services/bill-check.js";

const claim = (overrides = {}) => ({ amountMinor: 268800, currency: "INR", billDate: "2026-12-05", lines: 1, ...overrides });

describe("checking a claim against its bill", () => {
    it("passes when the amount and date match", () => {
        const result = compareWithBill({ total: "2688.00", bill_date: "2026-12-05", currency: "INR" }, claim());
        expect(result.state).toBe("match");
        expect(result.text).toBe("Matches the bill: ₹2,688.00 on 5 Dec 2026.");
    });
    it("flags a different amount", () => {
        const result = compareWithBill({ total: "2500.00", bill_date: "2026-12-05", currency: "INR" }, claim());
        expect(result.state).toBe("mismatch");
        expect(result.text).toBe("Check this: bill says ₹2,500.00, claimed ₹2,688.00.");
    });
    it("flags a different date", () => {
        const result = compareWithBill({ total: "2688.00", bill_date: "2026-12-04", currency: "INR" }, claim());
        expect(result.state).toBe("mismatch");
        expect(result.text).toContain("bill dated 4 Dec 2026, claimed 5 Dec 2026");
    });
    it("flags a different currency even when the number is the same", () => {
        expect(compareWithBill({ total: "2688.00", bill_date: null, currency: "USD" }, claim()).state).toBe("mismatch");
    });
    it("checks a bill split across rows as a whole", () => {
        const result = compareWithBill({ total: "4720.00", bill_date: "2026-12-05", currency: "INR" }, claim({ amountMinor: 472000, lines: 2 }));
        expect(result.state).toBe("match");
        expect(result.text).toContain("across 2 rows");
    });
    it("never guesses: an unread bill is marked not checked", () => {
        expect(compareWithBill(null, claim()).state).toBe("unchecked");
        expect(compareWithBill({ total: null, bill_date: "2026-12-05", currency: "INR" }, claim()).state).toBe("unchecked");
    });
    it("uses the reading stored at upload, and reads a text bill when there is none", async () => {
        expect(storedReading("{}")).toBeNull();
        expect(storedReading(JSON.stringify({ total: "336.00", bill_date: "2026-12-08", currency: "INR" }))?.total).toBe("336.00");
        const email = Buffer.from("From: demo@xpns.test\r\nSubject: Bill\r\nContent-Type: text/plain\r\n\r\nMeru Cabs Pune\r\nDate: 06/12/2026\r\nAirport drop  850\r\nTotal  850\r\n");
        const reading = await readBillText(email, "message/rfc822");
        expect(reading?.total).toBe("850.00");
        expect(reading?.bill_date).toBe("2026-12-06");
        expect(await readBillText(Buffer.from([0xff, 0xd8, 0xff]), "image/jpeg")).toBeNull();
    });
});
