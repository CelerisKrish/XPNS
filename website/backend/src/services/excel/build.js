/** Fills the company's reimbursement workbook: one per employee per year. */
import fs from "node:fs/promises";
import { CATEGORIES, CATEGORY_HEADERS } from "../../categories.js";
import { MONTH_ABBR, MONTH_NAME, daysInMonth } from "../../lib/dates.js";
import { istTime } from "../proof-pack.js";
import { addGallery, finishGalleries, galleryColumn } from "./gallery.js";
import { addHistorySheet } from "./history-sheet.js";
import { CapacityError, rowsForMonth } from "./rows.js";
import { cellRef, dateSerial, splitRef, Workbook } from "./xlsx.js";
export class TemplateError extends Error {
}
const MONTH_PREFIX = new Map(MONTH_ABBR.map((m, i) => [m.toLowerCase(), i + 1]));
const SHEET_NAME = /^([A-Za-z]+)\s+(\d{4})$/;
const norm = (value) => String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
export function detectLayout(sheet) {
    const cells = [...sheet.cells(1, 400)];
    const header = cells.find((c) => c.col === 1 && c.row <= 30 && norm(c.value) === "date");
    if (!header)
        throw new TemplateError(`Sheet '${sheet.name}' has no 'Date' header in column A.`);
    const headerRow = header.row;
    const columns = new Map();
    for (const c of cells)
        if (c.row === headerRow && c.value !== null)
            columns.set(norm(c.value), c.col);
    const need = (label) => {
        const col = columns.get(label);
        if (col === undefined)
            throw new TemplateError(`Sheet '${sheet.name}' is missing the '${label}' column.`);
        return col;
    };
    const categoryCols = Object.fromEntries(CATEGORIES.map((c) => [c, need(norm(CATEGORY_HEADERS[c]))]));
    const totalCol = need("total");
    // Bill rows run until the totals row: the first row with a SUBTOTAL formula under "Hotel".
    const totalsRow = cells
        .filter((c) => c.col === categoryCols.hotel && c.row > headerRow && /SUBTOTAL/i.test(c.formula ?? ""))
        .map((c) => c.row)
        .sort((a, b) => a - b)[0];
    if (totalsRow === undefined || totalsRow <= headerRow + 1)
        throw new TemplateError(`Sheet '${sheet.name}' has no totals row.`);
    const advanceLabel = cells.find((c) => c.row > totalsRow && c.row <= totalsRow + 10 && norm(c.value).includes("less cash advance"));
    return {
        headerRow,
        firstRow: headerRow + 1,
        lastRow: totalsRow - 1,
        dateCol: need("date"),
        paidToCol: need("paid to"),
        projectCol: need("project / client name"),
        descriptionCol: need("description"),
        billsCol: columns.get("bills available") ?? null,
        categoryCols,
        totalCol,
        advanceRef: advanceLabel ? cellRef(totalCol, advanceLabel.row) : null,
    };
}
function labelCell(sheet, prefix) {
    return [...sheet.cells(1, 6)].find((c) => typeof c.value === "string" && norm(c.value).startsWith(prefix));
}
/** The first cell to the right of a label (after its merged range, if any). */
function valueRefAfter(sheet, label) {
    let endCol = label.col;
    for (const r of sheet.mergedRanges()) {
        if (label.row >= r.minRow && label.row <= r.maxRow && label.col >= r.minCol && label.col <= r.maxCol)
            endCol = r.maxCol;
    }
    return cellRef(endCol + 1, label.row);
}
function writeDate(sheet, ref, iso) {
    if (iso === null)
        sheet.write(ref, null);
    else if (sheet.isDateStyled(ref))
        sheet.write(ref, dateSerial(iso));
    else {
        const [y, m, d] = iso.split("-");
        sheet.write(ref, `${d ?? ""}-${MONTH_ABBR[Number(m) - 1] ?? ""}-${y ?? ""}`);
    }
}
function fillHeader(sheet, header, period, submitted) {
    for (const [prefix, value] of [
        ["employee", header.fullName],
        ["designation", header.designation],
        ["reporting manager", header.reportingManager],
    ]) {
        const label = labelCell(sheet, prefix);
        if (label && typeof label.value === "string") {
            const base = label.value.split(":")[0] ?? label.value;
            sheet.write(label.ref, `${base}:  ${value}`);
        }
    }
    const periodLabel = labelCell(sheet, "report period");
    if (periodLabel)
        sheet.write(valueRefAfter(sheet, periodLabel), period);
    const submittedLabel = labelCell(sheet, "date submitted");
    if (submittedLabel) {
        const ref = valueRefAfter(sheet, submittedLabel);
        writeDate(sheet, ref, submitted);
        // The template wraps this cell, which hid the year on a second line ("11-Dec-").
        sheet.mergeRight(ref, 2);
    }
}

/**
 * The template's totals ("INR 18,906.00" in bold 12 pt) are wider than its Total column, so Excel
 * showed ##### instead of the subtotal and total. The column is widened to fit, and the cash
 * advance cell, formatted in US dollars in the template, takes the subtotal's rupee format.
 */
function fitTotals(sheet, layout) {
    sheet.widenColumn(layout.totalCol, 21);
    if (!layout.advanceRef)
        return;
    const { row } = splitRef(layout.advanceRef);
    const subtotal = sheet.read(cellRef(layout.totalCol, row - 1));
    if (subtotal.formula !== null)
        sheet.restyle(layout.advanceRef, subtotal.style);
}
function monthSheets(book) {
    const sheets = new Map();
    for (const sheet of book.sheets) {
        const match = SHEET_NAME.exec(sheet.name.trim());
        const month = match ? MONTH_PREFIX.get((match[1] ?? "").toLowerCase().slice(0, 3)) : undefined;
        if (month)
            sheets.set(month, sheet);
    }
    if (sheets.size !== 12)
        throw new TemplateError(`Expected 12 monthly sheets, found ${sheets.size}.`);
    return sheets;
}
/** Renames 'Jan 2026'-style sheets to the export year and moves stored dates with them. */
async function retargetYear(book, sheets, year) {
    const first = sheets.get(1);
    const templateYear = Number(SHEET_NAME.exec(first?.name.trim() ?? "")?.[2]);
    if (!templateYear || templateYear === year)
        return;
    for (const sheet of sheets.values()) {
        await book.renameSheet(sheet.name, sheet.name.replace(String(templateYear), String(year)));
    }
    for (const sheet of book.sheets)
        sheet.shiftDateYears(templateYear, year);
}
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
function longDate(iso) {
    const [y, m, d] = iso.split("-");
    return `${String(Number(d))} ${MONTH_ABBR[Number(m) - 1] ?? ""} ${y ?? ""}`;
}
const fileStem = (vendor) => vendor.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "Bill";
/** One caption card per bill, in the order of the form's rows. */
function proofCards(rows, firstRow, proofs) {
    const cards = [];
    const total = rows.reduce((n, r) => n + r.members.length, 0);
    rows.forEach((row, offset) => {
        for (const line of row.members) {
            const proof = line.receiptId ? proofs.get(line.receiptId) : null;
            cards.push({
                title: `Row ${String(firstRow + offset)}  ·  Bill ${String(cards.length + 1)} of ${String(total)}`,
                details: [
                    `${longDate(line.billDate)}  ·  ${line.paidTo || "No vendor"}`,
                    `${inr.format(line.amountPaise / 100)}  ·  ${CATEGORY_HEADERS[line.category] ?? line.category}`,
                ],
                pages: proof?.pages ?? [],
                attachment: proof?.original
                    ? { data: proof.original.data, kind: proof.original.kind, fileName: `${fileStem(line.paidTo)}-${line.billDate}.${proof.original.ext}` }
                    : null,
                note: !line.receiptId
                    ? "No bill: entered by hand (Bills Available: No)."
                    : proof?.note ?? (proof?.more ? `${String(proof.more)} more page${proof.more === 1 ? "" : "s"}: open the original PDF below.` : null),
                check: line.receiptId ? proof?.checks?.get(line.id) ?? null : null,
                fingerprint: line.receiptId ? proof?.fingerprint ?? null : null,
                risk: line.receiptId ? proof?.risk ?? null : null,
            });
        }
    });
    return cards;
}
const STEP = { submitted: "Submitted", approved: "Approved", paid: "Paid", sent_back: "Sent back", rejected: "Rejected", reopened: "Reopened" };
const when = (event) => (event ? `${istTime(event.at)}  ·  ${event.by}` : "");
/** One line of the Approvals sheet. */
function historyEntry(month, year, row, line, proof, events) {
    const last = (to) => [...events].reverse().find((e) => e.to === to) ?? null;
    const paid = last("paid");
    const notes = events
        .filter((e) => e.note && e.to !== "paid")
        .map((e) => `${STEP[e.to] ?? e.to}: ${e.note}`);
    if (proof?.fingerprint && !proof.fingerprint.verified)
        notes.unshift("The stored file changed after upload. Do not accept it as proof.");
    return {
        month: `${MONTH_ABBR[month - 1] ?? ""} ${String(year)}`,
        row,
        billDate: longDate(line.billDate),
        paidTo: line.paidTo,
        amountInr: line.amountPaise / 100,
        file: !line.receiptId ? "No bill (entered by hand)" : proof?.fingerprint ? proof.fingerprint.code : "Missing on the server",
        check: line.receiptId ? proof?.checks?.get(line.id)?.text ?? "" : "",
        submitted: when(last("submitted")),
        approved: when(last("approved")),
        paid: paid ? `${when(paid)}${paid.note ? `  ·  ref ${paid.note}` : ""}` : "",
        notes: notes.join(" | "),
    };
}
/**
 * `proofs` (optional): receipt id -> pictures of that bill. When given, every month gets a
 * gallery of its bills beside the form, as proof of each expense.
 * `history` (optional): expense id -> status events. When given, an "Approvals" sheet lists
 * who submitted, approved and paid each bill.
 */
/** onlyMonth (1-12): a one-month claim, so the Consolidated sheet names that month, not the year. */
export async function buildWorkbook(templatePath, year, header, lines, advancesByMonth, proofs = null, history = null, { onlyMonth = null } = {}) {
    let data;
    try {
        data = await fs.readFile(templatePath);
    }
    catch {
        throw new TemplateError("The reimbursement template is missing on the server (backend/templates).");
    }
    const book = await Workbook.load(data);
    const sheets = monthSheets(book);
    await retargetYear(book, sheets, year);
    const byMonth = new Map();
    for (const line of lines) {
        if (Number(line.billDate.slice(0, 4)) !== year)
            continue;
        const month = Number(line.billDate.slice(5, 7));
        byMonth.set(month, [...(byMonth.get(month) ?? []), line]);
    }
    const warnings = [];
    const approvals = [];
    let latestSubmission = null;
    for (const [month, sheet] of sheets) {
        const layout = detectLayout(sheet);
        const monthLines = byMonth.get(month) ?? [];
        const capacity = layout.lastRow - layout.firstRow + 1;
        const { rows, level } = rowsForMonth(monthLines, capacity);
        if (level > 1) {
            warnings.push(`${MONTH_NAME[month - 1] ?? ""}: more than ${capacity} rows, so bills were combined ` +
                (level === 2 ? "by date and category." : "by category for the whole month."));
        }
        const writable = [
            layout.dateCol,
            layout.paidToCol,
            layout.projectCol,
            layout.descriptionCol,
            ...(layout.billsCol ? [layout.billsCol] : []),
            ...Object.values(layout.categoryCols),
        ];
        for (let r = layout.firstRow; r <= layout.lastRow; r++) {
            for (const c of writable)
                if (sheet.read(cellRef(c, r)).value !== null)
                    sheet.write(cellRef(c, r), null);
        }
        rows.forEach((row, offset) => {
            const r = layout.firstRow + offset;
            writeDate(sheet, cellRef(layout.dateCol, r), row.billDate);
            sheet.write(cellRef(layout.paidToCol, r), row.paidTo);
            sheet.write(cellRef(layout.projectCol, r), row.projectClient || null);
            sheet.write(cellRef(layout.descriptionCol, r), row.description);
            if (layout.billsCol)
                sheet.write(cellRef(layout.billsCol, r), row.billAvailable);
            sheet.write(cellRef(layout.categoryCols[row.category], r), row.amountPaise / 100);
        });
        const written = rows.reduce((sum, row) => sum + row.amountPaise, 0);
        const expected = monthLines.reduce((sum, line) => sum + line.amountPaise, 0);
        if (written !== expected)
            throw new CapacityError(`${MONTH_NAME[month - 1] ?? ""} total mismatch.`);
        const advance = advancesByMonth.get(month) ?? 0;
        if (layout.advanceRef)
            sheet.write(layout.advanceRef, advance ? advance / 100 : null);
        const submitted = monthLines
            .map((l) => l.submittedAt?.slice(0, 10) ?? null)
            .filter((d) => d !== null)
            .sort()
            .at(-1);
        if (submitted && (latestSubmission === null || submitted > latestSubmission))
            latestSubmission = submitted;
        const abbr = MONTH_ABBR[month - 1] ?? "";
        fillHeader(sheet, header, `1-${abbr}-${year} to ${daysInMonth(year, month)}-${abbr}-${year}`, submitted ?? null);
        fitTotals(sheet, layout);
        sheet.clearCachedFormulaValues();
        if (history) {
            rows.forEach((row, offset) => {
                for (const line of row.members)
                    approvals.push(historyEntry(month, year, layout.firstRow + offset, line, line.receiptId ? proofs?.get(line.receiptId) : null, history.get(line.id) ?? []));
            });
        }
        if (proofs && rows.length) {
            const cards = proofCards(rows, layout.firstRow, proofs);
            const attached = cards.filter((c) => c.pages.length).length;
            await addGallery(book, sheet, {
                startCol: galleryColumn(sheet, layout.headerRow),
                startRow: layout.headerRow,
                heading: `Bills for ${MONTH_NAME[month - 1] ?? ""} ${String(year)}`,
                subheading: `${String(cards.length)} ${cards.length === 1 ? "bill" : "bills"} · ${String(attached)} attached exactly as uploaded to XPNS`,
            }, cards);
        }
    }
    for (const sheet of book.sheets) {
        if ([...sheets.values()].includes(sheet) || !sheet.name.trim().toLowerCase().startsWith("consolidated"))
            continue;
        const abbr = onlyMonth ? (MONTH_ABBR[onlyMonth - 1] ?? "") : null;
        const period = abbr ? `1-${abbr}-${year} to ${daysInMonth(year, onlyMonth)}-${abbr}-${year}` : `1-Jan-${year} to 31-Dec-${year}`;
        fillHeader(sheet, header, period, latestSubmission);
        sheet.clearCachedFormulaValues();
    }
    if (history) {
        await addHistorySheet(book, {
            title: `Approval history  ·  ${header.fullName}  ·  ${String(year)}`,
            subtitle: `Every bill in this workbook, the form row it is on, its file fingerprint and who signed it off. Times are IST. Made by XPNS on ${istTime(new Date().toISOString())}.`,
        }, approvals);
    }
    await finishGalleries(book);
    return { content: await book.toBuffer(), warnings };
}
/** Where the form's bill rows start and how many it holds, read from the template itself. */
export async function formRows(templatePath) {
    let data;
    try {
        data = await fs.readFile(templatePath);
    }
    catch {
        throw new TemplateError("The reimbursement template is missing on the server (backend/templates).");
    }
    const sheets = monthSheets(await Workbook.load(data));
    const layout = detectLayout(sheets.get(1));
    return { firstRow: layout.firstRow, capacity: layout.lastRow - layout.firstRow + 1 };
}
export { CapacityError };
