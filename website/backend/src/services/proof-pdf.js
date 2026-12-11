/**
 * The claim as one PDF, laid out like a formal expense statement: a letterhead, the claimant's
 * details, a ruled statement of every bill with a total, notes for anything that needs attention,
 * totals by category, a declaration with signature lines, then an annexure with each supporting
 * document on its own page. Black on white, one typeface (IBM Plex Sans), red only for problems.
 * Photos are placed as the very file uploaded; PDF bills are placed page for page without
 * redrawing; every original file is also attached inside the PDF.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb } from "pdf-lib";
import sharp from "sharp";
import { CATEGORY_HEADERS } from "../categories.js";
import { MONTH_ABBR, MONTH_NAME } from "../lib/dates.js";
import { riskText } from "./excel/gallery.js";
import { istTime } from "./proof-pack.js";

const A4 = [595.28, 841.89];
const LEFT = 56;
const RIGHT = A4[0] - 56;
const WIDTH = RIGHT - LEFT;
const TOP = A4[1] - 52;
const BOTTOM = 58;
const INK = rgb(0.07, 0.07, 0.07);
const TEXT = rgb(0.16, 0.16, 0.16);
const GREY = rgb(0.42, 0.42, 0.42);
const RULE = rgb(0.72, 0.72, 0.72);
const HAIR = rgb(0.86, 0.86, 0.86);
const ALERT = rgb(0.62, 0.1, 0.1);
const COMPANY = "CELERIS VENTURE SYSTEMS";
const EXT = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "application/pdf": "pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
    "message/rfc822": "eml",
};

// ---------- type ----------
// IBM Plex Sans comes split in two files: Latin, and Latin extended (which holds ₹). Each piece
// of text is drawn with whichever file has its characters.
const require = createRequire(import.meta.url);
const fontFile = (subset, weight) => readFileSync(require.resolve(`@fontsource/ibm-plex-sans/files/ibm-plex-sans-${subset}-${String(weight)}-normal.woff`));
let fontBytes = null;
function loadFonts() {
    fontBytes ??= Object.fromEntries([400, 600].map((w) => {
        const files = ["latin", "latin-ext"].map((s) => fontFile(s, w));
        return [w, { files, cover: files.map((f) => fontkit.create(f)) }];
    }));
    return fontBytes;
}
const SWAP = { "–": "-", "—": "-", "‘": "'", "’": "'", "“": '"', "”": '"', "…": "...", " ": " " };

async function makeFace(pdf, weight) {
    const { files, cover } = loadFonts()[weight];
    const fonts = await Promise.all(files.map((f) => pdf.embedFont(f, { subset: true })));
    /** Text split into runs, each with the font file that can draw it. */
    const runs = (value) => {
        const out = [];
        for (let ch of String(value ?? "")) {
            let at = cover.findIndex((c) => c.hasGlyphForCodePoint(ch.codePointAt(0)));
            if (at < 0) {
                ch = SWAP[ch] ?? "?";
                at = 0;
            }
            const last = out.at(-1);
            if (last && last.at === at)
                last.text += ch;
            else
                out.push({ at, text: ch });
        }
        return out;
    };
    const width = (value, size, tracking = 0) => {
        const text = String(value ?? "");
        return runs(text).reduce((w, r) => w + fonts[r.at].widthOfTextAtSize(r.text, size), 0) + tracking * Math.max(0, [...text].length - 1);
    };
    const draw = (page, value, x, y, { size = 9, color = TEXT, align = "left", tracking = 0 } = {}) => {
        let cx = align === "right" ? x - width(value, size, tracking) : x;
        for (const r of runs(value)) {
            if (tracking) {
                for (const ch of r.text) {
                    page.drawText(ch, { x: cx, y, size, font: fonts[r.at], color });
                    cx += fonts[r.at].widthOfTextAtSize(ch, size) + tracking;
                }
            }
            else {
                page.drawText(r.text, { x: cx, y, size, font: fonts[r.at], color });
                cx += fonts[r.at].widthOfTextAtSize(r.text, size);
            }
        }
    };
    /** Shortens text to fit, ending in an ellipsis. */
    const clip = (value, size, room) => {
        let text = String(value ?? "");
        if (width(text, size) <= room)
            return text;
        while (text.length > 1 && width(`${text}…`, size) > room)
            text = text.slice(0, -1);
        return `${text.trimEnd()}…`;
    };
    /** Breaks text into lines no wider than `room`. */
    const wrap = (value, size, room) => {
        const lines = [];
        for (const para of String(value ?? "").split("\n")) {
            let line = "";
            for (const word of para.split(" ")) {
                const next = line ? `${line} ${word}` : word;
                if (line && width(next, size) > room) {
                    lines.push(line);
                    line = word;
                }
                else
                    line = next;
            }
            lines.push(line);
        }
        return lines;
    };
    return { draw, width, clip, wrap };
}

// ---------- words ----------
const money = (paise) => (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rupees = (paise) => `₹${money(paise)}`;
function longDate(iso) {
    const [y, m, d] = iso.split("-");
    return `${String(Number(d))} ${MONTH_ABBR[Number(m) - 1] ?? ""} ${y ?? ""}`;
}
const dayOnly = (ist) => ist.replace(/\s+\d{1,2}:\d{2}.*$/, "");
const fileStem = (vendor) => vendor.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "Bill";

/** How the bill stands against its document, in a word, and whether it needs attention. */
function verification(b) {
    if (!b.line.receiptId)
        return { word: "No receipt", issue: false };
    if (!b.proof?.fingerprint)
        return { word: "File missing", issue: true, note: "The bill file is missing on the server." };
    if (!b.proof.fingerprint.verified)
        return { word: "File altered", issue: true, note: "This file changed after it was uploaded. Do not accept it as proof." };
    const check = b.proof.checks?.get(b.line.id);
    if (check?.state === "match")
        return { word: "Verified", issue: false };
    if (check?.state === "mismatch")
        return { word: "Differs", issue: true, note: check.text };
    return { word: "Not verified", issue: false };
}

/**
 * bills: [{ month, row, line, proof, events }] in the order of the forms.
 * header: { fullName, designation, reportingManager }.
 */
export async function buildProofPdf(year, header, bills) {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    const title = `Expense Reimbursement Claim - ${header.fullName} - ${String(year)}`;
    pdf.setTitle(title);
    pdf.setAuthor(header.fullName);
    pdf.setSubject(`Expense reimbursement claim for ${String(year)}`);
    pdf.setCreator("XPNS");
    pdf.setProducer("XPNS");
    pdf.setCreationDate(new Date());
    const R = await makeFace(pdf, 400);
    const S = await makeFace(pdf, 600);
    const rule = (page, y, { color = RULE, thickness = 0.6, from = LEFT, to = RIGHT } = {}) => page.drawLine({ start: { x: from, y }, end: { x: to, y }, thickness, color });
    const prepared = istTime(new Date().toISOString());

    /** The company line and a firm rule at the top of every page. */
    const letterhead = (page, right) => {
        S.draw(page, COMPANY, LEFT, TOP, { size: 8.5, color: INK, tracking: 1.4 });
        R.draw(page, right, RIGHT, TOP, { size: 8, color: GREY, align: "right" });
        rule(page, TOP - 10, { color: INK, thickness: 0.9 });
    };

    // ---------- the statement ----------
    let page = pdf.addPage(A4);
    letterhead(page, `Prepared ${dayOnly(prepared)}`);
    let y = TOP - 46;
    S.draw(page, "Expense Reimbursement Claim", LEFT, y, { size: 19, color: INK });
    y -= 18;
    R.draw(page, `Statement of expenses for the calendar year ${String(year)}`, LEFT, y, { size: 10, color: GREY });

    const total = bills.reduce((s, b) => s + b.line.amountPaise, 0);
    const withReceipt = bills.filter((b) => b.line.receiptId).length;
    const months = [...new Set(bills.map((b) => b.month))].sort((a, b) => a - b);
    const period = !months.length ? "No bills" : months.length === 1 ? `${MONTH_NAME[months[0] - 1] ?? ""} ${String(year)}` : `${MONTH_NAME[months[0] - 1] ?? ""} to ${MONTH_NAME[months.at(-1) - 1] ?? ""} ${String(year)}`;
    const details = [
        ["Employee", header.fullName],
        ["Designation", header.designation || "-"],
        ["Reporting manager", header.reportingManager || "-"],
        ["Claim period", period],
        ["Bills claimed", `${String(bills.length)} (${String(withReceipt)} with a receipt)`],
        ["Total claimed", rupees(total)],
    ];
    y -= 34;
    details.forEach(([label, value], i) => {
        const x = LEFT + (i % 3) * (WIDTH / 3);
        const rowY = y - Math.floor(i / 3) * 30;
        R.draw(page, label.toUpperCase(), x, rowY, { size: 7, color: GREY, tracking: 0.6 });
        (label === "Total claimed" ? S : R).draw(page, R.clip(value, 10, WIDTH / 3 - 12), x, rowY - 13, { size: 10, color: INK });
    });
    y -= 2 * 30 + 6;
    rule(page, y, { color: HAIR });

    const continued = () => {
        page = pdf.addPage(A4);
        letterhead(page, `Expense Reimbursement Claim, ${header.fullName}, ${String(year)} (continued)`);
        y = TOP - 36;
    };
    const room = (needed) => {
        if (y - needed < BOTTOM)
            continued();
    };
    const heading = (text) => {
        room(40);
        y -= 24;
        S.draw(page, text, LEFT, y, { size: 10.5, color: INK });
        y -= 10;
    };

    // Statement table.
    const cols = [
        { label: "No.", x: LEFT, w: 22 },
        { label: "Date", x: LEFT + 22, w: 58 },
        { label: "Payee", x: LEFT + 80, w: 126 },
        { label: "Category", x: LEFT + 206, w: 100 },
        { label: "Form ref.", x: LEFT + 306, w: 40 },
        { label: "Verification", x: LEFT + 346, w: 78 },
        { label: "Amount (₹)", x: RIGHT, w: 60, right: true },
    ];
    const tableHead = () => {
        rule(page, y, { color: INK, thickness: 0.6 });
        y -= 12;
        for (const c of cols)
            S.draw(page, c.label, c.x, y, { size: 7.5, color: INK, align: c.right ? "right" : "left" });
        y -= 6;
        rule(page, y, { color: INK, thickness: 0.6 });
    };
    heading("Statement of expenses");
    tableHead();
    const notes = [];
    bills.forEach((b, i) => {
        if (y - 16 < BOTTOM + 20) {
            continued();
            tableHead();
        }
        const v = verification(b);
        const marks = [];
        if (v.note)
            marks.push(notes.push({ item: i + 1, text: v.note, issue: true }));
        const risk = b.proof?.risk;
        if (risk && risk.level !== "low")
            marks.push(notes.push({ item: i + 1, text: riskText(risk), issue: risk.level === "high" }));
        const word = `${v.word}${marks.length ? ` [${marks.join(",")}]` : ""}`;
        const flagged = v.issue || marks.length > 0;
        y -= 12;
        const cells = [
            String(i + 1),
            longDate(b.line.billDate),
            b.line.paidTo || "-",
            CATEGORY_HEADERS[b.line.category] ?? b.line.category,
            `${MONTH_ABBR[b.month - 1] ?? ""} ${String(b.row)}`,
            word,
            money(b.line.amountPaise),
        ];
        cols.forEach((c, j) => {
            const color = j === 5 ? (flagged ? ALERT : v.word === "Verified" ? TEXT : GREY) : TEXT;
            R.draw(page, c.right ? cells[j] : R.clip(cells[j], 8.5, c.w - 6), c.x, y, { size: 8.5, color, align: c.right ? "right" : "left" });
        });
        y -= 4;
        rule(page, y, { color: HAIR, thickness: 0.4 });
    });
    room(30);
    y -= 13;
    S.draw(page, "Total", cols[2].x, y, { size: 9, color: INK });
    S.draw(page, money(total), RIGHT, y, { size: 9, color: INK, align: "right" });
    y -= 6;
    rule(page, y, { color: INK, thickness: 0.6 });
    rule(page, y - 2, { color: INK, thickness: 0.6 });
    y -= 2;

    // Notes for anything that needs a closer look.
    if (notes.length) {
        heading("Notes");
        notes.forEach((n, i) => {
            const lines = R.wrap(`Item ${String(n.item)}: ${n.text}`, 8.5, WIDTH - 26);
            room(lines.length * 12 + 4);
            y -= 12;
            R.draw(page, `[${String(i + 1)}]`, LEFT, y, { size: 8.5, color: n.issue ? ALERT : GREY });
            lines.forEach((line, k) => {
                R.draw(page, line, LEFT + 22, y - k * 12, { size: 8.5, color: n.issue ? ALERT : TEXT });
            });
            y -= (lines.length - 1) * 12;
        });
    }

    // Totals by category.
    const byCategory = new Map();
    for (const b of bills) {
        const key = CATEGORY_HEADERS[b.line.category] ?? b.line.category;
        const now = byCategory.get(key) ?? { bills: 0, paise: 0 };
        byCategory.set(key, { bills: now.bills + 1, paise: now.paise + b.line.amountPaise });
    }
    if (byCategory.size) {
        heading("Summary by category");
        const half = LEFT + WIDTH * 0.62;
        room(18);
        rule(page, y, { color: INK, thickness: 0.6, to: half });
        y -= 12;
        S.draw(page, "Category", LEFT, y, { size: 7.5, color: INK });
        S.draw(page, "Bills", half - 70, y, { size: 7.5, color: INK, align: "right" });
        S.draw(page, "Amount (₹)", half, y, { size: 7.5, color: INK, align: "right" });
        y -= 6;
        rule(page, y, { color: INK, thickness: 0.6, to: half });
        for (const [name, sum] of [...byCategory].sort((a, b) => b[1].paise - a[1].paise)) {
            room(16);
            y -= 12;
            R.draw(page, R.clip(name, 8.5, half - 120 - LEFT), LEFT, y, { size: 8.5 });
            R.draw(page, String(sum.bills), half - 70, y, { size: 8.5, align: "right" });
            R.draw(page, money(sum.paise), half, y, { size: 8.5, align: "right" });
            y -= 4;
            rule(page, y, { color: HAIR, thickness: 0.4, to: half });
        }
        y -= 13;
        S.draw(page, "Total", LEFT, y, { size: 9, color: INK });
        S.draw(page, String(bills.length), half - 70, y, { size: 9, color: INK, align: "right" });
        S.draw(page, money(total), half, y, { size: 9, color: INK, align: "right" });
        y -= 6;
        rule(page, y, { color: INK, thickness: 0.6, to: half });
        rule(page, y - 2, { color: INK, thickness: 0.6, to: half });
    }

    // Declaration and sign-off.
    const approvals = bills.flatMap((b) => [...b.events].reverse().filter((e) => e.to === "approved").slice(0, 1));
    const approvers = [...new Set(approvals.map((e) => e.by))];
    const allApproved = bills.length > 0 && approvals.length === bills.length;
    const lastApproval = approvals.map((e) => e.at).sort().at(-1);
    const declaration = R.wrap(`I certify that the expenses listed above were incurred by me on the official business of Celeris Venture Systems, that none of them has been claimed before, and that the supporting documents in the annexure are genuine.`, 8.5, WIDTH);
    room(34 + declaration.length * 12 + 36 + 38);
    heading("Declaration");
    declaration.forEach((line) => {
        y -= 12;
        R.draw(page, line, LEFT, y, { size: 8.5 });
    });
    y -= 36;
    const sign = (x, label, name, note) => {
        rule(page, y, { color: INK, thickness: 0.6, from: x, to: x + 200 });
        R.draw(page, label.toUpperCase(), x, y - 12, { size: 7, color: GREY, tracking: 0.6 });
        R.draw(page, name, x, y - 25, { size: 9.5, color: INK });
        if (note)
            R.draw(page, note, x, y - 37, { size: 7.5, color: GREY });
    };
    sign(LEFT, "Claimant", header.fullName, `Submitted through XPNS`);
    sign(RIGHT - 200, "Approved by", approvers.join(", ") || header.reportingManager || "", allApproved && lastApproval
        ? `All ${String(bills.length)} bills approved in XPNS, last on ${dayOnly(istTime(lastApproval))}`
        : `${String(bills.length - approvals.length)} of ${String(bills.length)} bills awaiting approval`);
    y -= 40;
    // A pointer to the annexure, only if it fits: never a page for one line.
    if (withReceipt && y - 22 >= BOTTOM) {
        y -= 22;
        R.draw(page, "The supporting documents follow in the annexure, one per page. The original files are also attached to this PDF.", LEFT, y, { size: 7.5, color: GREY });
    }

    // ---------- annexure: one supporting document per page ----------
    const HEAD = 116;
    const docHead = (target, b, index, pageNo, pageCount) => {
        letterhead(target, "Annexure A: Supporting documents");
        let top = TOP - 34;
        const amount = rupees(b.line.amountPaise);
        S.draw(target, S.clip(`Item ${String(index + 1)}. ${b.line.paidTo || "No payee"}`, 13, WIDTH - S.width(amount, 13) - 20), LEFT, top, { size: 13, color: INK });
        S.draw(target, amount, RIGHT, top, { size: 13, color: INK, align: "right" });
        top -= 16;
        const facts = [longDate(b.line.billDate), CATEGORY_HEADERS[b.line.category] ?? b.line.category, `form ${MONTH_NAME[b.month - 1] ?? ""} row ${String(b.row)}`];
        if (pageCount > 1)
            facts.push(`page ${String(pageNo)} of ${String(pageCount)}`);
        R.draw(target, facts.join("   |   "), LEFT, top, { size: 8.5, color: GREY });
        top -= 13;
        const f = b.proof?.fingerprint;
        const approved = [...b.events].reverse().find((e) => e.to === "approved");
        const paid = [...b.events].reverse().find((e) => e.to === "paid");
        const trail = [
            f ? `File ID ${f.code}, uploaded ${f.uploadedAt} by ${f.uploadedBy}` : "",
            approved ? `approved ${approved.at ? istTime(approved.at) : ""} by ${approved.by}` : "not yet approved",
            paid ? `paid ${istTime(paid.at)}${paid.note ? ` (ref. ${paid.note})` : ""}` : "",
        ].filter(Boolean).join("; ");
        R.draw(target, R.clip(trail, 8, WIDTH), LEFT, top, { size: 8, color: GREY });
        const v = verification(b);
        const check = b.proof?.checks?.get(b.line.id);
        const lines = [];
        if (v.note || check?.text)
            lines.push({ label: "Verification", text: v.note ?? check?.text ?? "", alert: v.issue });
        const risk = b.proof?.risk;
        if (risk)
            lines.push({ label: "Authenticity", text: riskText(risk), alert: risk.level !== "low" });
        for (const l of lines) {
            top -= 14;
            S.draw(target, `${l.label}:`, LEFT, top, { size: 8, color: l.alert ? ALERT : INK });
            R.draw(target, R.clip(l.text, 8, WIDTH - 70), LEFT + 66, top, { size: 8, color: l.alert ? ALERT : TEXT });
        }
        rule(target, TOP - HEAD + 6, { color: HAIR });
    };
    const area = { x: LEFT, y: BOTTOM, width: WIDTH, height: TOP - HEAD - 6 - BOTTOM };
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
                    docHead(target, b, index, p + 1, embedded.length);
                    const box = fit(ep.width, ep.height);
                    target.drawPage(ep, box);
                    target.drawRectangle({ ...box, borderColor: HAIR, borderWidth: 0.6 });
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
            docHead(target, b, index, 1, 1);
            R.draw(target, proof.note ?? "This document could not be drawn. The original file is attached to this PDF.", LEFT, area.y + area.height - 20, { size: 9.5, color: GREY });
            continue;
        }
        for (const [p, picture] of pictures.entries()) {
            const target = pdf.addPage(A4);
            docHead(target, b, index, p + 1, pictures.length);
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
            target.drawRectangle({ ...box, borderColor: HAIR, borderWidth: 0.6 });
            if (proof.original && p === pictures.length - 1)
                R.draw(target, `The original ${proof.original.kind === "PDF" ? "PDF" : proof.original.kind.toLowerCase()} is attached to this PDF as ${name}.`, LEFT, BOTTOM - 12, { size: 7.5, color: GREY });
        }
    }

    // Footer on every page.
    const pages = pdf.getPages();
    pages.forEach((p, i) => {
        rule(p, 38, { color: HAIR, thickness: 0.5 });
        R.draw(p, `Expense Reimbursement Claim  |  ${header.fullName}  |  ${String(year)}`, LEFT, 26, { size: 7.5, color: GREY });
        R.draw(p, `Page ${String(i + 1)} of ${String(pages.length)}`, RIGHT, 26, { size: 7.5, color: GREY, align: "right" });
    });
    return Buffer.from(await pdf.save());
}
