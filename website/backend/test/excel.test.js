import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CATEGORIES } from "../src/categories.js";
import { buildWorkbook } from "../src/services/excel/build.js";
import { CapacityError, rowsForMonth } from "../src/services/excel/rows.js";
import { Workbook } from "../src/services/excel/xlsx.js";
const TEMPLATE = process.env.TEMPLATE_PATH ?? "";
const HEADER = { fullName: "Asha Verma", designation: "Engineer", reportingManager: "Founder" };
function line(day, paidTo, category, rupees, description = "", month = 1, bill = true) {
    const mm = String(month).padStart(2, "0");
    return {
        billDate: `2026-${mm}-${String(day).padStart(2, "0")}`,
        paidTo,
        projectClient: "Flowgenix",
        description,
        category,
        amountPaise: rupees * 100,
        billAvailable: bill,
        submittedAt: `2026-${mm}-28T10:00:00.000Z`,
    };
}
describe("rows", () => {
    it("combines the same vendor on the same day", () => {
        const { rows, level } = rowsForMonth([line(5, "Vaishali", "travel_meals", 200, "Lunch"), line(5, "Vaishali", "travel_meals", 300, "Dinner")], 16);
        expect(level).toBe(1);
        expect(rows).toHaveLength(1);
        expect(rows[0]?.amountPaise).toBe(50_000);
        expect(rows[0]?.description).toBe("Lunch + Dinner (2 bills)");
    });
    it("combines further on overflow and keeps the total", () => {
        const lines = Array.from({ length: 10 }, (_, d) => [0, 1].map((i) => line(d + 1, `Vendor ${String(d)}-${String(i)}`, "travel_meals", 100))).flat();
        const { rows, level } = rowsForMonth(lines, 16);
        expect(level).toBe(2);
        expect(rows).toHaveLength(10);
        expect(rows.reduce((s, r) => s + r.amountPaise, 0)).toBe(200_000);
        expect(rows[0]?.paidTo).toBe("Various (2 vendors)");
    });
    it("errors when even full combining cannot fit", () => {
        expect(() => rowsForMonth(CATEGORIES.map((c) => line(1, "V", c, 10)), 16)).toThrow(CapacityError);
    });
    it("marks a missing bill as No", () => {
        expect(rowsForMonth([line(3, "Auto", "travel_domestic", 80, "", 1, false)], 16).rows[0]?.billAvailable).toBe("No");
    });
});
async function fill(year) {
    const shift = (l) => ({ ...l, billDate: `${String(year)}${l.billDate.slice(4)}` });
    const lines = [
        line(5, "Hotel Saffron", "hotel", 4720, "2 nights"),
        line(5, "Vaishali", "travel_meals", 200, "Lunch"),
        line(5, "Vaishali", "travel_meals", 300, "Dinner"),
        line(9, "IndiGo", "airfare", 5600, "BOM-AMD", 2),
    ].map(shift);
    const result = await buildWorkbook(TEMPLATE, year, HEADER, lines, new Map([[1, 100_000]]));
    return Workbook.load(result.content);
}
describe("workbook", () => {
    it("fills the template without touching formulas", async () => {
        const book = await fill(2026);
        const jan = book.sheet("Jan 2026");
        const feb = book.sheet("Feb 2026");
        if (!jan || !feb)
            throw new Error("sheets missing");
        expect(jan.read("A3").value).toBe("Employee:  Asha Verma");
        expect(jan.read("A4").value).toBe("Designation:  Engineer");
        expect(jan.read("F9").value).toBe(4720);
        expect(jan.read("G10").value).toBe(500);
        expect(jan.read("D10").value).toBe("Lunch + Dinner (2 bills)");
        expect(jan.read("E9").value).toBe("Yes");
        expect(jan.read("W27").value).toBe(1000);
        expect(jan.read("W9").formula).toMatch(/^SUM/);
        expect(jan.read("F25").formula).toMatch(/^SUBTOTAL/);
        expect(feb.read("K9").value).toBe(5600);
        expect(jan.read("A9").value).not.toBeNull();
    });
    it("renames sheets and formulas for another year", async () => {
        const book = await fill(2027);
        expect(book.sheet("Jan 2027")).toBeDefined();
        expect(book.sheet("Jan 2026")).toBeUndefined();
        expect(book.sheet("Consolidated")?.read("E9").formula).toBe("+'Jan 2027'!F25");
    });
});
const REAL_TEMPLATE = new URL("../templates/reimbursement-template.xlsx", import.meta.url);
describe.skipIf(!existsSync(REAL_TEMPLATE))("company template (not committed)", () => {
    it("fills the real form", async () => {
        const result = await buildWorkbook(fileURLToPath(REAL_TEMPLATE), 2026, HEADER, [line(5, "Hotel Saffron", "hotel", 4720, "2 nights")], new Map());
        const jan = (await Workbook.load(result.content)).sheet("Jan 2026");
        expect(jan?.read("F9").value).toBe(4720);
        expect(jan?.read("A3").value).toContain("Asha Verma");
    });
});
