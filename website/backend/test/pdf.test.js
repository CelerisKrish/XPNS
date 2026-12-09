import { describe, expect, it } from "vitest";
import request from "supertest";
import { pdfText } from "../src/services/pdf.js";
import { PASSWORD, getApp, resetDb } from "./helpers.js";
/** A minimal one-page PDF with real text (no external tools needed). */
function makePdf(lines) {
    const escape = (s) => s.replace(/[\\()]/g, (c) => `\\${c}`);
    const stream = ["BT", "/F1 12 Tf", ...lines.map((l, i) => `1 0 0 1 50 ${String(780 - i * 18)} Tm (${escape(l)}) Tj`), "ET"].join("\n");
    const objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        `<< /Length ${String(Buffer.byteLength(stream))} >>\nstream\n${stream}\nendstream`,
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ];
    let out = "%PDF-1.4\n";
    const offsets = [];
    objects.forEach((body, i) => {
        offsets.push(Buffer.byteLength(out));
        out += `${String(i + 1)} 0 obj\n${body}\nendobj\n`;
    });
    const xref = Buffer.byteLength(out);
    out += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n`;
    for (const o of offsets)
        out += `${String(o).padStart(10, "0")} 00000 n \n`;
    out += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xref)}\n%%EOF\n`;
    return Buffer.from(out, "latin1");
}
const BILL = ["HOTEL SAFFRON", "GSTIN: 27AAPFU0939F1ZV", "Invoice No: HS-118", "Room Tariff 2 nights   4000.00", "Grand Total   4720.00"];
describe("PDF bills", () => {
    it("reads the text layer line by line", async () => {
        const text = await pdfText(makePdf(BILL));
        const squash = (l) => l.replace(/\s+/g, " ");
        expect(text?.split("\n").map(squash)).toEqual(BILL.map(squash));
    });
    it("returns null for a damaged file", async () => {
        expect(await pdfText(Buffer.from("%PDF-1.4 broken"))).toBeNull();
    });
    it("returns the text to the uploader", async () => {
        await resetDb();
        const agent = request.agent(getApp());
        await agent.post("/api/auth/login").send({ email: "asha@xpns.test", password: PASSWORD });
        const res = await agent.post("/api/receipts").attach("file", makePdf(BILL), { filename: "bill.pdf", contentType: "application/pdf" });
        expect(res.status).toBe(201);
        expect(res.body.pdf_text).toContain("Grand Total");
    });
});
