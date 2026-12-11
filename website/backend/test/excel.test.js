import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { billPictures } from "../src/services/bill-proof.js";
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
    it("names the month, not the year, on the Consolidated sheet of a one-month claim", async () => {
        const periodOf = async (options) => {
            const result = await buildWorkbook(TEMPLATE, 2026, HEADER, [line(5, "Hotel Saffron", "hotel", 4720, "2 nights")], new Map(), null, null, options);
            const sheet = (await Workbook.load(result.content)).sheet("Consolidated");
            return [...(sheet?.cells(1, 6) ?? [])].map((c) => c.value).find((v) => typeof v === "string" && / to \d/.test(v));
        };
        expect(await periodOf({ onlyMonth: 1 })).toBe("1-Jan-2026 to 31-Jan-2026");
        expect(await periodOf()).toBe("1-Jan-2026 to 31-Dec-2026");
    });
});
describe("proof of each bill", () => {
    it("puts every bill beside its month's form, as uploaded", async () => {
        const photo = await sharp({ create: { width: 600, height: 900, channels: 3, background: "#f4efe2" } }).jpeg().toBuffer();
        const proofs = new Map([[11, await billPictures(photo, "image/jpeg")]]);
        const lines = [
            { ...line(5, "Hotel Saffron", "hotel", 4720, "2 nights"), id: 1, receiptId: 11 },
            { ...line(6, "Auto", "travel_domestic", 80, "Station", 1, false), id: 2, receiptId: null },
        ];
        const result = await buildWorkbook(TEMPLATE, 2026, HEADER, lines, new Map(), proofs);
        const zip = await JSZip.loadAsync(result.content);
        const book = await Workbook.load(result.content);
        const jan = book.sheet("Jan 2026");
        // The form itself is filled exactly as before.
        expect(jan?.read("F9").value).toBe(4720);
        expect(jan?.read("W9").formula).toMatch(/^SUM/);
        // One drawing, linked from January only, holding the photo and a card for each bill.
        expect(jan?.xml).toMatch(/<drawing[^>]*r:id="rIdXpnsDrawing"/);
        expect(book.sheet("Feb 2026")?.xml).not.toMatch(/<drawing/);
        const drawing = await zip.file("xl/drawings/drawing1.xml")?.async("string");
        expect(drawing).toContain("Bills for January 2026");
        expect(drawing).toContain("Row 9  ·  Bill 1 of 2");
        expect(drawing).toContain("Hotel Saffron");
        expect(drawing).toContain("No bill: entered by hand");
        expect(drawing?.match(/<xdr:pic>/g)).toHaveLength(1);
        expect(Object.keys(zip.files).filter((n) => n.startsWith("xl/media/") && !n.endsWith("/"))).toHaveLength(1);
        const types = await zip.file("[Content_Types].xml")?.async("string");
        expect(types).toContain('Extension="jpeg"');
        expect(types).toContain("/xl/drawings/drawing1.xml");
        const relsPath = jan?.path.replace(/([^/]+)$/, "_rels/$1.rels") ?? "";
        expect(await zip.file(relsPath)?.async("string")).toContain("../drawings/drawing1.xml");
        // The drawing element sits where Excel expects it: before tableParts.
        const xml = jan?.xml ?? "";
        if (xml.includes("<tableParts"))
            expect(xml.indexOf("<drawing")).toBeLessThan(xml.indexOf("<tableParts"));
    });
    it("embeds a photo as the very same file that was uploaded", async () => {
        const photo = await sharp({ create: { width: 400, height: 600, channels: 3, background: "#ffffff" } }).jpeg().toBuffer();
        const proof = await billPictures(photo, "image/jpeg");
        expect(proof.pages[0]?.data.equals(photo)).toBe(true);
    });
    it("carries a Word, Excel or email bill inside the workbook as the original file", async () => {
        const email = Buffer.from("From: demo@xpns.test\r\nSubject: Bill\r\nContent-Type: text/plain\r\n\r\nMeru Cabs Pune\r\nTotal 850\r\n");
        const proofs = new Map([[21, await billPictures(email, "message/rfc822")]]);
        const lines = [{ ...line(6, "Meru Cabs Pune", "travel_domestic", 850, "Airport"), id: 1, receiptId: 21 }];
        const result = await buildWorkbook(TEMPLATE, 2026, HEADER, lines, new Map(), proofs);
        const zip = await JSZip.loadAsync(result.content);
        const jan = (await Workbook.load(result.content)).sheet("Jan 2026");
        expect(jan?.xml).toMatch(/<oleObject progId="Packager Shell Object" dvAspect="DVASPECT_ICON"/);
        const embedded = await zip.file("xl/embeddings/oleObject1.bin")?.async("nodebuffer");
        expect(embedded?.includes(email)).toBe(true);
        const types = await zip.file("[Content_Types].xml")?.async("string");
        expect(types).toContain('PartName="/xl/embeddings/oleObject1.bin" ContentType="application/vnd.openxmlformats-officedocument.oleObject"');
        const xml = jan?.xml ?? "";
        expect(xml.indexOf("<drawing")).toBeLessThan(xml.indexOf("<legacyDrawing"));
        expect(xml.indexOf("<legacyDrawing")).toBeLessThan(xml.indexOf("<oleObjects"));
    });
    it("draws a PDF bill page by page", async () => {
        const pdf = [
            "%PDF-1.4",
            "1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj",
            "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]/Contents 4 0 R/Resources<</Font<</F1<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>>>>>>>endobj",
            "4 0 obj<</Length 44>>stream",
            "BT /F1 24 Tf 40 300 Td (Total 2688) Tj ET",
            "endstream endobj",
            "trailer<</Root 1 0 R>>",
        ].join("\n");
        const proof = await billPictures(Buffer.from(pdf), "application/pdf");
        expect(proof.note).toBeNull();
        expect(proof.pages).toHaveLength(1);
        expect(proof.pages[0]?.height / proof.pages[0]?.width).toBeCloseTo(4 / 3, 1);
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
