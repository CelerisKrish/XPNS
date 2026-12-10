import JSZip from "jszip";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { DOCX, DamagedDocument, EML, XLSX, detectType, documentText, normalizeUpload } from "../src/services/documents.js";
import { extractReceipt } from "../src/services/ocr/extract.js";
import { parseBillText } from "../src/services/ocr/parse.js";
import { closeOcrWorker } from "../src/services/ocr/tesseract.js";
import { pdfPageImage, pdfText } from "../src/services/pdf.js";

const BILL_LINES = [
    "Hotel Sai Palace",
    "GSTIN: 27AAPFU0939F1ZV",
    "Invoice No: SP-2041   Date: 05/12/2026",
    "Room 1 night  2,400.00",
    "CGST 6%  144.00",
    "SGST 6%  144.00",
    "Total  2,688.00",
];

/** The two parts every file Word or Excel saves has, so Office can open it. */
function office(zip, mainPart, type, rel) {
    zip.file("[Content_Types].xml", `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/${mainPart}" ContentType="${type}"/></Types>`);
    zip.file("_rels/.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${rel}" Target="${mainPart}"/></Relationships>`);
}
async function docx(paragraphs, image) {
    const zip = new JSZip();
    const body = paragraphs.map((p) => `<w:p><w:r><w:t xml:space="preserve">${p.replace(/&/g, "&amp;")}</w:t></w:r></w:p>`).join("");
    office(zip, "word/document.xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml", "officeDocument");
    zip.file("word/document.xml", `<w:document xmlns:w="w"><w:body>${body}</w:body></w:document>`);
    if (image)
        zip.file("word/media/image1.png", image);
    return zip.generateAsync({ type: "nodebuffer" });
}
async function xlsx(rows) {
    const zip = new JSZip();
    const strings = [];
    const sheetRows = rows.map((cells, r) => `<row r="${String(r + 1)}">${cells
        .map((v, c) => {
            const ref = `${String.fromCharCode(65 + c)}${String(r + 1)}`;
            if (typeof v === "number")
                return `<c r="${ref}"><v>${String(v)}</v></c>`;
            strings.push(v);
            return `<c r="${ref}" t="s"><v>${String(strings.length - 1)}</v></c>`;
        })
        .join("")}</row>`);
    office(zip, "xl/workbook.xml", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml", "officeDocument");
    zip.file("xl/workbook.xml", "<workbook/>");
    zip.file("xl/sharedStrings.xml", `<sst>${strings.map((s) => `<si><t>${s}</t></si>`).join("")}</sst>`);
    zip.file("xl/worksheets/sheet1.xml", `<worksheet><sheetData>${sheetRows.join("")}</sheetData></worksheet>`);
    return zip.generateAsync({ type: "nodebuffer" });
}
function eml(body, attachment) {
    const headers = ["From: Hotel Sai Palace <billing@saipalace.test>", "To: employee@xpns.test", "Subject: Your invoice", "Date: Sat, 05 Dec 2026 10:00:00 +0530", "MIME-Version: 1.0"];
    if (!attachment)
        return Buffer.from([...headers, "Content-Type: text/plain; charset=utf-8", "", body].join("\r\n"));
    return Buffer.from([
        ...headers,
        "Content-Type: multipart/mixed; boundary=XX",
        "",
        "--XX",
        "Content-Type: text/plain; charset=utf-8",
        "",
        body,
        "--XX",
        `Content-Type: ${attachment.mime}; name="bill"`,
        "Content-Transfer-Encoding: base64",
        `Content-Disposition: attachment; filename="bill"`,
        "",
        attachment.data.toString("base64").replace(/.{76}/g, "$&\r\n"),
        "--XX--",
        "",
    ].join("\r\n"));
}
/** A picture of a printed bill, as a phone or scanner would make. */
async function billPhoto(format = "jpeg") {
    const text = BILL_LINES.map((l, i) => `<text x="30" y="${String(60 + i * 46)}" font-family="Courier New, monospace" font-size="30">${l}</text>`).join("");
    const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="420"><rect width="100%" height="100%" fill="white"/>${text}</svg>`);
    return sharp(svg)[format]().toBuffer();
}
/** A PDF holding nothing but one JPEG, the way a scanner saves a page. */
async function scannedPdf() {
    const jpeg = await billPhoto("jpeg");
    const { width, height } = await sharp(jpeg).metadata();
    const content = `q ${String(width)} 0 0 ${String(height)} 0 0 cm /Im0 Do Q`;
    const objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${String(width)} ${String(height)}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`,
        null,
        `<< /Length ${String(content.length)} >>\nstream\n${content}\nendstream`,
    ];
    const parts = [Buffer.from("%PDF-1.4\n")];
    const offsets = [];
    let size = parts[0].length;
    objects.forEach((body, i) => {
        offsets.push(size);
        const chunk = body === null
            ? Buffer.concat([
                Buffer.from(`${String(i + 1)} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${String(width)} /Height ${String(height)} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${String(jpeg.length)} >>\nstream\n`),
                jpeg,
                Buffer.from("\nendstream\nendobj\n"),
            ])
            : Buffer.from(`${String(i + 1)} 0 obj\n${body}\nendobj\n`);
        parts.push(chunk);
        size += chunk.length;
    });
    const xref = `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(size)}\n%%EOF\n`;
    parts.push(Buffer.from(xref));
    return Buffer.concat(parts);
}

describe("file types", () => {
    it("knows each type from its bytes, not its name", async () => {
        expect(await detectType(await billPhoto("jpeg"))).toBe("image/jpeg");
        expect(await detectType(await billPhoto("png"))).toBe("image/png");
        expect(await detectType(await scannedPdf())).toBe("application/pdf");
        expect(await detectType(await docx(BILL_LINES))).toBe(DOCX);
        expect(await detectType(await xlsx([["Total", 10]]))).toBe(XLSX);
    });
    it("refuses a damaged Word or Excel file, which Office could not open", async () => {
        const broken = new JSZip();
        broken.file("[Content_Types].xml", "<Types/>");
        broken.file("xl/workbook.xml", "<workbook/>");
        await expect(detectType(await broken.generateAsync({ type: "nodebuffer" }))).rejects.toBeInstanceOf(DamagedDocument);
        expect(await detectType(eml("Total 10"))).toBe(EML);
        // An iPhone photo's header: ....ftypheic
        const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic"), Buffer.alloc(64)]);
        expect(await detectType(heic)).toBe("image/heic");
    });
    it("refuses programs, archives and plain text", async () => {
        expect(await detectType(Buffer.from("MZ\x90\x00 this is a program"))).toBeNull();
        expect(await detectType(Buffer.from("just some notes\nTotal 10"))).toBeNull();
        const zip = new JSZip();
        zip.file("notes.txt", "hello");
        expect(await detectType(await zip.generateAsync({ type: "nodebuffer" }))).toBeNull();
        expect(await normalizeUpload(Buffer.from("not a bill"))).toBeNull();
    });
});

describe("Word, Excel and email bills", () => {
    it("reads a Word bill's text", async () => {
        const file = await docx(BILL_LINES);
        expect((await normalizeUpload(file))?.mime).toBe(DOCX);
        const bill = parseBillText(await documentText(file, DOCX));
        expect(bill.vendor).toBe("Hotel Sai Palace");
        expect(bill.total).toBe("2688.00");
        expect(bill.gstin).toBe("27AAPFU0939F1ZV");
    });
    it("uses the photo when a Word file is only a pasted picture", async () => {
        const photo = await billPhoto("png");
        const kept = await normalizeUpload(await docx([], photo));
        expect(kept?.mime).toBe("image/png");
        expect(kept?.data.equals(photo)).toBe(true);
    });
    it("reads an Excel bill row by row", async () => {
        const file = await xlsx([["Hotel Sai Palace"], ["Invoice No: SP-2041", "Date: 05/12/2026"], ["Room 1 night", 2400], ["CGST 6%", 144], ["SGST 6%", 144], ["Total", 2688]]);
        const text = await documentText(file, XLSX);
        expect(text).toContain("Room 1 night  2400");
        const bill = parseBillText(text);
        expect(bill.vendor).toBe("Hotel Sai Palace");
        expect(bill.total).toBe("2688.00");
    });
    it("keeps the attached bill of an email", async () => {
        const pdf = await scannedPdf();
        const kept = await normalizeUpload(eml("Please find your invoice attached.", { mime: "application/pdf", data: pdf }));
        expect(kept?.mime).toBe("application/pdf");
        expect(kept?.data.equals(pdf)).toBe(true);
    });
    it("reads the body of an email with no attachment", async () => {
        const file = eml(BILL_LINES.join("\n"));
        expect((await normalizeUpload(file))?.mime).toBe(EML);
        const bill = parseBillText(await documentText(file, EML));
        expect(bill.total).toBe("2688.00");
    });
});

describe("scanned PDFs", () => {
    it("finds no text but hands over the page picture", async () => {
        const pdf = await scannedPdf();
        expect(await pdfText(pdf)).toBeNull();
        const png = await pdfPageImage(pdf);
        expect(png).not.toBeNull();
        const meta = await sharp(png).metadata();
        expect(meta.format).toBe("png");
        expect(meta.width).toBe(900);
    });
    it("reads the scanned page with the photo reader", async () => {
        const result = await extractReceipt(await scannedPdf(), "application/pdf", "2026-12-09");
        await closeOcrWorker();
        expect(result.extraction.total).toBe("2688.00");
        expect(result.extraction.vendor).toBe("Hotel Sai Palace");
    }, 120_000);
});
