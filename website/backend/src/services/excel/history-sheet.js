/**
 * The "Approvals" sheet: one line per bill in the workbook, with the form row it sits on, its
 * file fingerprint, the check against the bill, and who submitted, approved and paid it, when.
 * It is added after the company's own sheets, which stay exactly as they were.
 */
import { columnLetters, encodeXml } from "./xlsx.js";

const NS_SHEET = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet";
const SHEET_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml";
const HEADERS = ["Month", "Form row", "Bill date", "Paid to", "Amount (INR)", "Bill file", "Check against the bill", "Submitted", "Approved", "Paid", "Notes"];
const WIDTHS = [11, 11, 12, 26, 15, 18, 44, 26, 26, 30, 36];

/** Adds cell styles for the sheet to styles.xml; returns their indexes. */
async function addStyles(zip) {
    let styles = await zip.file("xl/styles.xml").async("string");
    const append = (tag, item) => {
        const re = new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)</${tag}>`);
        const m = re.exec(styles);
        if (!m)
            throw new Error(`styles.xml has no <${tag}>`);
        const child = { fonts: "font", fills: "fill", borders: "border", cellXfs: "xf" }[tag];
        const count = (m[2].match(new RegExp(`<${child}\\b`, "g")) ?? []).length;
        const attrs = m[1].replace(/\scount="\d+"/, "") + ` count="${String(count + 1)}"`;
        styles = styles.replace(m[0], `<${tag}${attrs}>${m[2]}${item}</${tag}>`);
        return count;
    };
    const boldWhite = append("fonts", '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>');
    const title = append("fonts", '<font><b/><sz val="14"/><color rgb="FF14305E"/><name val="Calibri"/><family val="2"/></font>');
    const muted = append("fonts", '<font><sz val="10"/><color rgb="FF5B6B82"/><name val="Calibri"/><family val="2"/></font>');
    const navy = append("fills", '<fill><patternFill patternType="solid"><fgColor rgb="FF14305E"/><bgColor indexed="64"/></patternFill></fill>');
    const thin = append("borders", '<border><left/><right/><top/><bottom style="thin"><color rgb="FFD5DCE6"/></bottom><diagonal/></border>');
    const xf = (attrs, inner = "") => append("cellXfs", `<xf numFmtId="${attrs.numFmt ?? 0}" fontId="${String(attrs.font ?? 0)}" fillId="${String(attrs.fill ?? 0)}" borderId="${String(attrs.border ?? 0)}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"${attrs.numFmt ? ' applyNumberFormat="1"' : ""}><alignment vertical="top"${attrs.wrap === false ? "" : ' wrapText="1"'}${inner}/></xf>`);
    const result = {
        title: xf({ font: title, wrap: false }),
        note: xf({ font: muted, wrap: false }),
        header: xf({ font: boldWhite, fill: navy }),
        text: xf({ border: thin }),
        money: xf({ border: thin, numFmt: 4 }),
    };
    zip.file("xl/styles.xml", styles);
    return result;
}

const cell = (col, row, value, style) => {
    const ref = `${columnLetters(col)}${String(row)}`;
    if (value === null || value === undefined || value === "")
        return `<c r="${ref}" s="${String(style)}"/>`;
    if (typeof value === "number")
        return `<c r="${ref}" s="${String(style)}"><v>${String(value)}</v></c>`;
    return `<c r="${ref}" s="${String(style)}" t="inlineStr"><is><t xml:space="preserve">${encodeXml(value)}</t></is></c>`;
};

/**
 * entries: [{ month, row, billDate, paidTo, amountInr, file, check, submitted, approved, paid, notes }]
 */
export async function addHistorySheet(book, { title, subtitle }, entries) {
    const zip = book.zip;
    const s = await addStyles(zip);
    const rowsXml = [
        `<row r="1" ht="22" customHeight="1">${cell(1, 1, title, s.title)}</row>`,
        `<row r="2">${cell(1, 2, subtitle, s.note)}</row>`,
        `<row r="4" ht="20" customHeight="1">${HEADERS.map((h, i) => cell(i + 1, 4, h, s.header)).join("")}</row>`,
    ];
    entries.forEach((e, i) => {
        const r = 5 + i;
        const values = [e.month, e.row, e.billDate, e.paidTo, e.amountInr, e.file, e.check, e.submitted, e.approved, e.paid, e.notes];
        rowsXml.push(`<row r="${String(r)}">${values.map((v, c) => cell(c + 1, r, v, c === 4 ? s.money : s.text)).join("")}</row>`);
    });
    const lastCol = columnLetters(HEADERS.length);
    const lastRow = Math.max(5, 4 + entries.length);
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><tabColor rgb="FF14305E"/></sheetPr><dimension ref="A1:${lastCol}${String(lastRow)}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${WIDTHS.map((w, i) => `<col min="${String(i + 1)}" max="${String(i + 1)}" width="${String(w)}" customWidth="1"/>`).join("")}</cols><sheetData>${rowsXml.join("")}</sheetData><autoFilter ref="A4:${lastCol}${String(lastRow)}"/><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToHeight="0"/></worksheet>`;

    const sheetNo = Object.keys(zip.files).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).map((n) => Number(/(\d+)\.xml$/.exec(n)?.[1])).reduce((a, b) => Math.max(a, b), 0) + 1;
    const path = `xl/worksheets/sheet${String(sheetNo)}.xml`;
    zip.file(path, xml);
    const rels = await zip.file("xl/_rels/workbook.xml.rels").async("string");
    zip.file("xl/_rels/workbook.xml.rels", rels.replace("</Relationships>", `<Relationship Id="rIdXpnsApprovals" Type="${NS_SHEET}" Target="worksheets/sheet${String(sheetNo)}.xml"/></Relationships>`));
    const sheetId = [...book.workbookXml.matchAll(/<sheet\b[^>]*\ssheetId="(\d+)"/g)].map((m) => Number(m[1])).reduce((a, b) => Math.max(a, b), 0) + 1;
    const ns = /\sxmlns:r="/.test(book.workbookXml) ? "" : ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
    book.workbookXml = book.workbookXml.replace("</sheets>", `<sheet name="Approvals" sheetId="${String(sheetId)}"${ns} r:id="rIdXpnsApprovals"/></sheets>`);
    // A filter needs its hidden defined name, as Excel writes it.
    const index = (book.workbookXml.match(/<sheet\b/g) ?? []).length - 1;
    const name = `<definedName name="_xlnm._FilterDatabase" localSheetId="${String(index)}" hidden="1">Approvals!$A$4:$${lastCol}$${String(lastRow)}</definedName>`;
    book.workbookXml = book.workbookXml.includes("</definedNames>")
        ? book.workbookXml.replace("</definedNames>", `${name}</definedNames>`)
        : book.workbookXml.replace("</sheets>", `</sheets><definedNames>${name}</definedNames>`);
    const types = await zip.file("[Content_Types].xml").async("string");
    zip.file("[Content_Types].xml", types.replace("</Types>", `<Override PartName="/${path}" ContentType="${SHEET_TYPE}"/></Types>`));
}
