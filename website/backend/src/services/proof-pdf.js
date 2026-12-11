/**
 * One PDF with the claim and every bill, for anyone who cannot use the Excel's attachments
 * (Mac, phone, email): a summary of every bill, then one page per bill page, each headed with the
 * form row, the amount claimed, the check against the bill, the file fingerprint and who approved
 * it. Photos are placed as the very file uploaded; PDF bills are placed page for page without
 * redrawing; every original file is also attached inside the PDF.
 */
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import sharp from "sharp";
import { CATEGORY_HEADERS } from "../categories.js";
import { MONTH_ABBR, MONTH_NAME } from "../lib/dates.js";
import { riskText } from "./excel/gallery.js";
import { istTime } from "./proof-pack.js";

const A4 = [595.28, 841.89];
const MARGIN = 40;
const NAVY = rgb(0.078, 0.188, 0.369);
const INK = rgb(0.11, 0.153, 0.22);
const MUTED = rgb(0.357, 0.42, 0.51);
const LINE = rgb(0.835, 0.863, 0.902);
const RISK = {
    high: { fill: rgb(0.992, 0.925, 0.925), ink: rgb(0.608, 0.11, 0.11) },
    medium: { fill: rgb(1, 0.965, 0.91), ink: rgb(0.54, 0.294, 0.031) },
    low: { fill: rgb(0.957, 0.965, 0.98), ink: rgb(0.357, 0.42, 0.51) },
};
const LOOK = {
    match: { fill: rgb(0.918, 0.965, 0.933), ink: rgb(0.118, 0.42, 0.227) },
    mismatch: { fill: rgb(0.992, 0.925, 0.925), ink: rgb(0.608, 0.11, 0.11) },
    unchecked: { fill: rgb(0.957, 0.965, 0.98), ink: MUTED },
};
const EXT = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "application/pdf": "pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
    "message/rfc822": "eml",
};

const inr = (paise) => `INR ${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
function longDate(iso) {
    const [y, m, d] = iso.split("-");
    return `${String(Number(d))} ${MONTH_ABBR[Number(m) - 1] ?? ""} ${y ?? ""}`;
}
/** The standard PDF fonts only know Latin-1: anything else is replaced, never dropped silently. */
const safe = (text) => String(text ?? "").replace(/₹/g, "INR ").replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/·/g, "-").replace(/[^\x20-\x7e\xa0-\xff]/g, "?");
const fileStem = (vendor) => vendor.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "Bill";

/** Breaks text into lines that fit `width` points. */
function wrapText(text, font, size, width) {
    const lines = [];
    for (const para of safe(text).split("\n")) {
        let line = "";
        for (const word of para.split(" ")) {
            const next = line ? `${line} ${word}` : word;
            if (font.widthOfTextAtSize(next, size) > width && line) {
                lines.push(line);
                line = word;
            }
            else
                line = next;
        }
        lines.push(line);
    }
    return lines;
}

/**
 * bills: [{ month, row, line, proof, events }] in the order of the forms.
 * header: { fullName, designation, reportingManager }.
 */
export async function buildProofPdf(year, header, bills) {
    const pdf = await PDFDocument.create();
    pdf.setTitle(safe(`Reimbursement bills - ${header.fullName} - ${String(year)}`));
    pdf.setAuthor("XPNS");
    pdf.setCreator("XPNS");
    pdf.setCreationDate(new Date());
    const regular = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const text = (page, value, x, y, { size = 10, font = regular, color = INK } = {}) => page.drawText(safe(value), { x, y, size, font, color });

    // ---------- summary ----------
    let page = pdf.addPage(A4);
    let y = A4[1] - MARGIN;
    page.drawRectangle({ x: 0, y: A4[1] - 6, width: A4[0], height: 6, color: NAVY });
    text(page, "Reimbursement bills", MARGIN, (y -= 22), { size: 20, font: bold, color: NAVY });
    text(page, `${header.fullName}${header.designation ? `  -  ${header.designation}` : ""}  -  ${String(year)}`, MARGIN, (y -= 20), { size: 12 });
    text(page, `Reporting manager: ${header.reportingManager || "-"}   |   Made by XPNS on ${istTime(new Date().toISOString())} IST`, MARGIN, (y -= 16), { size: 9, color: MUTED });
    const total = bills.reduce((s, b) => s + b.line.amountPaise, 0);
    const attached = bills.filter((b) => b.line.receiptId).length;
    const flagged = bills.filter((b) => b.proof?.checks?.get(b.line.id)?.state === "mismatch" || (b.proof?.fingerprint && !b.proof.fingerprint.verified) || (b.proof?.risk && b.proof.risk.level !== "low")).length;
    y -= 26;
    const stats = [["Bills", String(bills.length)], ["With a bill attached", String(attached)], ["Needs a look", String(flagged)], ["Total claimed", inr(total)]];
    stats.forEach(([label, value], i) => {
        const x = MARGIN + i * 129;
        page.drawRectangle({ x, y: y - 34, width: 121, height: 44, color: rgb(0.957, 0.965, 0.98), borderColor: LINE, borderWidth: 0.75 });
        text(page, label, x + 8, y - 4, { size: 8, color: MUTED });
        text(page, value, x + 8, y - 24, { size: 13, font: bold, color: label === "Needs a look" && flagged ? LOOK.mismatch.ink : NAVY });
    });
    y -= 62;
    const cols = [
        { label: "#", x: MARGIN, w: 18 },
        { label: "Month / row", x: MARGIN + 18, w: 62 },
        { label: "Date", x: MARGIN + 80, w: 62 },
        { label: "Paid to", x: MARGIN + 142, w: 120 },
        { label: "Amount", x: MARGIN + 262, w: 74 },
        { label: "Check against the bill", x: MARGIN + 336, w: 110 },
        { label: "File", x: MARGIN + 446, w: 69 },
    ];
    const tableHeader = () => {
        page.drawRectangle({ x: MARGIN - 4, y: y - 5, width: A4[0] - 2 * MARGIN + 8, height: 18, color: NAVY });
        for (const c of cols)
            text(page, c.label, c.x, y, { size: 8, font: bold, color: rgb(1, 1, 1) });
        y -= 18;
    };
    tableHeader();
    bills.forEach((b, i) => {
        if (y < MARGIN + 30) {
            page = pdf.addPage(A4);
            y = A4[1] - MARGIN;
            tableHeader();
        }
        const check = b.line.receiptId ? b.proof?.checks?.get(b.line.id) : null;
        const risky = b.proof?.risk && b.proof.risk.level !== "low" ? `, fake risk ${String(b.proof.risk.percent)}%` : "";
        const state = (!b.line.receiptId ? "No bill" : !b.proof?.fingerprint ? "Missing" : !b.proof.fingerprint.verified ? "File changed" : check?.state === "match" ? "Matches" : check?.state === "mismatch" ? "Differs" : "Not checked") + risky;
        const cells = [String(i + 1), `${MONTH_ABBR[b.month - 1] ?? ""} / ${String(b.row)}`, longDate(b.line.billDate), b.line.paidTo, inr(b.line.amountPaise), state, b.proof?.fingerprint?.code ?? "-"];
        cols.forEach((c, j) => {
            let value = safe(cells[j]);
            if (regular.widthOfTextAtSize(value, 8.5) > c.w - 4) {
                while (value.length > 1 && regular.widthOfTextAtSize(`${value}..`, 8.5) > c.w - 4)
                    value = value.slice(0, -1);
                value = `${value.trimEnd()}..`;
            }
            const warn = j === 5 && (state === "Differs" || state === "File changed" || state === "Missing");
            text(page, value, c.x, y, { size: 8.5, font: warn ? bold : regular, color: warn ? LOOK.mismatch.ink : j === 5 && state === "Matches" ? LOOK.match.ink : INK });
        });
        page.drawLine({ start: { x: MARGIN - 4, y: y - 5 }, end: { x: A4[0] - MARGIN + 4, y: y - 5 }, thickness: 0.5, color: LINE });
        y -= 16;
    });
    if (y > MARGIN + 30) {
        y -= 8;
        text(page, "Each bill follows on its own page, exactly as uploaded. Original files are attached to this PDF (open the attachments or paperclip panel).", MARGIN, y, { size: 8, color: MUTED });
    }

    // ---------- one section per bill ----------
    const HEAD = 142;
    const billHead = (target, b, index, pageNo, pageCount) => {
        const top = A4[1] - MARGIN;
        target.drawRectangle({ x: 0, y: A4[1] - 6, width: A4[0], height: 6, color: NAVY });
        text(target, `Bill ${String(index + 1)} of ${String(bills.length)}  -  ${MONTH_NAME[b.month - 1] ?? ""} ${String(year)}, form row ${String(b.row)}${pageCount > 1 ? `  -  page ${String(pageNo)} of ${String(pageCount)}` : ""}`, MARGIN, top - 12, { size: 9, font: bold, color: MUTED });
        text(target, b.line.paidTo || "No vendor", MARGIN, top - 32, { size: 15, font: bold, color: NAVY });
        const amount = inr(b.line.amountPaise);
        text(target, amount, A4[0] - MARGIN - bold.widthOfTextAtSize(safe(amount), 15), top - 32, { size: 15, font: bold, color: NAVY });
        const f = b.proof?.fingerprint;
        text(target, `${longDate(b.line.billDate)}  -  ${CATEGORY_HEADERS[b.line.category] ?? b.line.category}${f ? `  -  file ${f.code}, uploaded ${f.uploadedAt} by ${f.uploadedBy}` : ""}`, MARGIN, top - 48, { size: 8.5, color: MUTED });
        const approved = [...b.events].reverse().find((e) => e.to === "approved");
        const paid = [...b.events].reverse().find((e) => e.to === "paid");
        text(target, [approved ? `Approved ${istTime(approved.at)} by ${approved.by}` : "Not approved yet", paid ? `paid ${istTime(paid.at)}${paid.note ? ` (ref ${paid.note})` : ""}` : ""].filter(Boolean).join("  -  "), MARGIN, top - 61, { size: 8.5, color: MUTED });
        let notice = b.proof?.checks?.get(b.line.id) ?? null;
        if (f && !f.verified)
            notice = { state: "mismatch", text: "This file changed after it was uploaded. Do not accept it as proof." };
        if (notice) {
            const look = LOOK[notice.state] ?? LOOK.unchecked;
            target.drawRectangle({ x: MARGIN, y: top - 92, width: A4[0] - 2 * MARGIN, height: 22, color: look.fill });
            text(target, wrapText(notice.text, bold, 9, A4[0] - 2 * MARGIN - 16)[0] ?? "", MARGIN + 8, top - 85, { size: 9, font: notice.state === "mismatch" ? bold : regular, color: look.ink });
        }
        const risk = b.proof?.risk;
        if (risk) {
            const look = RISK[risk.level] ?? RISK.low;
            target.drawRectangle({ x: MARGIN, y: top - 118, width: A4[0] - 2 * MARGIN, height: 22, color: look.fill });
            text(target, wrapText(riskText(risk), bold, 9, A4[0] - 2 * MARGIN - 16)[0] ?? "", MARGIN + 8, top - 111, { size: 9, font: risk.level === "high" ? bold : regular, color: look.ink });
        }
        target.drawLine({ start: { x: MARGIN, y: top - HEAD + 14 }, end: { x: A4[0] - MARGIN, y: top - HEAD + 14 }, thickness: 0.75, color: LINE });
    };
    const area = { x: MARGIN, y: MARGIN, width: A4[0] - 2 * MARGIN, height: A4[1] - 2 * MARGIN - HEAD };
    const fit = (w, h) => {
        const scale = Math.min(area.width / w, area.height / h, 1.5);
        return { width: w * scale, height: h * scale, x: area.x + (area.width - w * scale) / 2, y: area.y + area.height - h * scale };
    };

    for (const [index, b] of bills.entries()) {
        if (!b.line.receiptId || !b.proof?.data)
            continue;
        const proof = b.proof;
        const name = `${String(index + 1).padStart(2, "0")}-${fileStem(b.line.paidTo)}-${b.line.billDate}.${EXT[proof.mime] ?? "bin"}`;
        if (!proof.attachedAs) {
            await pdf.attach(proof.data, name, { mimeType: proof.mime, description: `Original bill as uploaded (file ${proof.fingerprint?.code ?? ""})`, creationDate: new Date() });
            proof.attachedAs = name;
        }
        if (proof.mime === "application/pdf") {
            let source;
            try {
                source = await PDFDocument.load(proof.data, { ignoreEncryption: true, updateMetadata: false });
            }
            catch {
                source = null;
            }
            if (source) {
                const embedded = await pdf.embedPages(source.getPages());
                embedded.forEach((ep, p) => {
                    const target = pdf.addPage(A4);
                    billHead(target, b, index, p + 1, embedded.length);
                    const box = fit(ep.width, ep.height);
                    target.drawPage(ep, box);
                    target.drawRectangle({ ...box, borderColor: LINE, borderWidth: 0.75 });
                });
                continue;
            }
        }
        // Photos as the very file uploaded; anything else as the picture made for the Excel.
        const pictures = proof.mime === "image/jpeg" || proof.mime === "image/png"
            ? [{ data: proof.data, ext: proof.mime === "image/png" ? "png" : "jpeg" }]
            : proof.pages ?? [];
        if (!pictures.length) {
            const target = pdf.addPage(A4);
            billHead(target, b, index, 1, 1);
            text(target, proof.note ?? "This bill could not be drawn. The original file is attached to this PDF.", MARGIN, area.y + area.height - 20, { size: 10, color: MUTED });
            continue;
        }
        for (const [p, picture] of pictures.entries()) {
            const target = pdf.addPage(A4);
            billHead(target, b, index, p + 1, pictures.length);
            let image;
            try {
                image = picture.ext === "png" ? await pdf.embedPng(picture.data) : await pdf.embedJpg(picture.data);
            }
            catch {
                // An unusual PNG or JPEG variant: place a faithful re-encoding instead.
                image = await pdf.embedPng(await sharp(picture.data).rotate().png().toBuffer());
            }
            const box = fit(image.width, image.height);
            target.drawImage(image, box);
            target.drawRectangle({ ...box, borderColor: LINE, borderWidth: 0.75 });
            if (proof.original && p === pictures.length - 1)
                text(target, `The original ${proof.original.kind === "PDF" ? "PDF" : proof.original.kind.toLowerCase()} is attached to this PDF as ${name}.`, MARGIN, MARGIN - 18, { size: 8, color: MUTED });
        }
    }
    // Page numbers on every page.
    const pages = pdf.getPages();
    pages.forEach((p, i) => {
        const label = `${safe(header.fullName)}  -  ${String(year)}  -  page ${String(i + 1)} of ${String(pages.length)}`;
        p.drawText(label, { x: A4[0] - MARGIN - regular.widthOfTextAtSize(label, 7.5), y: 18, size: 7.5, font: regular, color: MUTED });
    });
    return Buffer.from(await pdf.save());
}
