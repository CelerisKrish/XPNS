/**
 * Minimal, template-preserving .xlsx editing.
 *
 * Only the cells XPNS writes are touched; everything else in the package (styles, tables,
 * data validation, merged cells, formulas, column widths) stays exactly as in the template.
 */
import JSZip from "jszip";
const XML_ENTITIES = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'", "&amp;": "&" };
export function decodeXml(text) {
    return text
        .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
        .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
        .replace(/&(lt|gt|quot|apos|amp);/g, (m) => XML_ENTITIES[m] ?? m);
}
export function encodeXml(text) {
    return text
        // eslint-disable-next-line no-control-regex -- strips characters XML 1.0 forbids
        .replace(/[^\x09\x0A\x0D\x20-퟿-�\u{10000}-\u{10FFFF}]/gu, "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}
function attr(tag, name) {
    const match = new RegExp(`\\s${name.replace(":", "\\:")}="([^"]*)"`).exec(tag);
    return match ? decodeXml(match[1] ?? "") : null;
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function columnIndex(letters) {
    let n = 0;
    for (const ch of letters)
        n = n * 26 + (ch.charCodeAt(0) - 64);
    return n;
}
export function columnLetters(index) {
    let s = "";
    let n = index;
    while (n > 0) {
        const r = (n - 1) % 26;
        s = String.fromCharCode(65 + r) + s;
        n = Math.floor((n - 1) / 26);
    }
    return s;
}
export function splitRef(ref) {
    const match = /^([A-Z]+)(\d+)$/.exec(ref);
    if (!match)
        throw new Error(`Bad cell reference ${ref}`);
    return { col: columnIndex(match[1] ?? ""), row: Number(match[2]) };
}
export const cellRef = (col, row) => `${columnLetters(col)}${row}`;
/** Excel serial date (1900 system) for an ISO date. */
export function dateSerial(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000;
}
export function serialToISO(serial) {
    return new Date(Date.UTC(1899, 11, 30) + Math.round(serial) * 86_400_000).toISOString().slice(0, 10);
}
const ROW_RE = (row) => new RegExp(`<row\\b[^>]*?\\sr="${row}"[^>]*?(?:/>|>[\\s\\S]*?</row>)`);
const CELL_RE = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
export class Sheet {
    name;
    path;
    xml;
    book;
    constructor(name, path, xml, book) {
        this.name = name;
        this.path = path;
        this.xml = xml;
        this.book = book;
    }
    cellXml(ref) {
        const { row } = splitRef(ref);
        const rowMatch = ROW_RE(row).exec(this.xml);
        if (!rowMatch)
            return null;
        const re = new RegExp(`<c\\b([^>]*?\\sr="${ref}"[^>]*?)(?:/>|>([\\s\\S]*?)</c>)`);
        const match = re.exec(rowMatch[0]);
        if (!match)
            return null;
        return { match: match[0], attrs: match[1] ?? "", inner: match[2] ?? "" };
    }
    read(ref) {
        const cell = this.cellXml(ref);
        if (!cell)
            return { value: null, formula: null, style: 0 };
        return this.parseCell(` ${cell.attrs}`, cell.inner);
    }
    parseCell(attrs, inner) {
        const style = Number(attr(attrs, "s") ?? 0);
        const type = attr(attrs, "t");
        const formulaMatch = /<f\b[^>]*?(?:\/>|>([\s\S]*?)<\/f>)/.exec(inner);
        const formula = formulaMatch ? decodeXml(formulaMatch[1] ?? "") : null;
        const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
        let value = null;
        if (type === "s" && v !== undefined)
            value = this.book.sharedString(Number(v));
        else if (type === "inlineStr")
            value = textOf(inner);
        else if (type === "str" && v !== undefined)
            value = decodeXml(v);
        else if (v !== undefined && v !== "")
            value = Number(v);
        return { value, formula, style };
    }
    /** Every non-empty cell, for scanning headers and labels. */
    *cells(minRow = 1, maxRow = Number.MAX_SAFE_INTEGER) {
        for (const rowMatch of this.xml.matchAll(/<row\b[^>]*?\sr="(\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
            const rowNumber = Number(rowMatch[1]);
            if (rowNumber < minRow || rowNumber > maxRow)
                continue;
            for (const c of (rowMatch[2] ?? "").matchAll(CELL_RE)) {
                const attrs = ` ${c[1] ?? ""}`;
                const ref = attr(attrs, "r");
                if (!ref)
                    continue;
                const info = this.parseCell(attrs, c[2] ?? "");
                if (info.value === null && info.formula === null)
                    continue;
                yield { ref, ...splitRef(ref), ...info };
            }
        }
    }
    mergedRanges() {
        return [...this.xml.matchAll(/<mergeCell\b[^>]*\sref="([A-Z]+\d+):([A-Z]+\d+)"/g)].map((m) => {
            const a = splitRef(m[1] ?? "A1");
            const b = splitRef(m[2] ?? "A1");
            return { minCol: a.col, maxCol: b.col, minRow: a.row, maxRow: b.row };
        });
    }
    isDateStyled(ref) {
        return this.book.isDateStyle(this.read(ref).style);
    }
    /** Writes a value, keeping the cell's style. Refuses to overwrite formulas. */
    write(ref, value) {
        const { col, row } = splitRef(ref);
        const existing = this.cellXml(ref);
        const style = existing ? attr(` ${existing.attrs}`, "s") : null;
        if (existing && /<f\b/.test(existing.inner))
            throw new Error(`Refusing to overwrite the formula in ${this.name}!${ref}`);
        const s = style !== null ? ` s="${style}"` : "";
        let cell;
        if (value === null)
            cell = `<c r="${ref}"${s}/>`;
        else if (typeof value === "number")
            cell = `<c r="${ref}"${s}><v>${String(value)}</v></c>`;
        else
            cell = `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${encodeXml(value)}</t></is></c>`;
        if (existing) {
            const rowRe = ROW_RE(row);
            this.xml = this.xml.replace(rowRe, (rowXml) => rowXml.replace(existing.match, cell));
            return;
        }
        const rowMatch = ROW_RE(row).exec(this.xml);
        if (!rowMatch) {
            this.insertRow(row, `<row r="${row}">${cell}</row>`);
            return;
        }
        const rowXml = rowMatch[0];
        let updated;
        if (rowXml.endsWith("/>")) {
            updated = `${rowXml.slice(0, -2).replace(/\sspans="[^"]*"/, "")}>${cell}</row>`;
        }
        else {
            const open = rowXml.slice(0, rowXml.indexOf(">") + 1).replace(/\sspans="[^"]*"/, "");
            const inner = rowXml.slice(rowXml.indexOf(">") + 1, -"</row>".length);
            let insertAt = inner.length;
            for (const c of inner.matchAll(CELL_RE)) {
                const cRef = attr(` ${c[1] ?? ""}`, "r");
                if (cRef && splitRef(cRef).col > col) {
                    insertAt = c.index;
                    break;
                }
            }
            updated = `${open}${inner.slice(0, insertAt)}${cell}${inner.slice(insertAt)}</row>`;
        }
        this.xml = this.xml.replace(rowXml, updated);
    }
    insertRow(row, rowXml) {
        if (/<sheetData\s*\/>/.test(this.xml)) {
            this.xml = this.xml.replace(/<sheetData\s*\/>/, `<sheetData>${rowXml}</sheetData>`);
            return;
        }
        for (const m of this.xml.matchAll(/<row\b[^>]*?\sr="(\d+)"/g)) {
            if (Number(m[1]) > row) {
                this.xml = this.xml.slice(0, m.index) + rowXml + this.xml.slice(m.index);
                return;
            }
        }
        this.xml = this.xml.replace("</sheetData>", `${rowXml}</sheetData>`);
    }
    /** Makes a column at least `width` characters wide, splitting a shared <col> range if needed. */
    widenColumn(col, width) {
        const ranges = [...this.xml.matchAll(/<col\b[^>]*\/>/g)];
        for (const m of ranges) {
            const min = Number(attr(` ${m[0]}`, "min"));
            const max = Number(attr(` ${m[0]}`, "max"));
            if (col < min || col > max)
                continue;
            const current = Number(attr(` ${m[0]}`, "width") ?? 0);
            if (current >= width)
                return;
            const piece = (a, b, w) => m[0].replace(/\smin="\d+"/, ` min="${String(a)}"`).replace(/\smax="\d+"/, ` max="${String(b)}"`).replace(/\swidth="[^"]*"/, ` width="${String(w)}"`).replace(/(\scustomWidth="[^"]*")?\s*\/>$/, ' customWidth="1"/>');
            const parts = [];
            if (min < col)
                parts.push(piece(min, col - 1, current));
            parts.push(piece(col, col, width));
            if (col < max)
                parts.push(piece(col + 1, max, current));
            this.xml = this.xml.replace(m[0], parts.join(""));
            return;
        }
        const own = `<col min="${String(col)}" max="${String(col)}" width="${String(width)}" customWidth="1"/>`;
        this.xml = /<cols>/.test(this.xml) ? this.xml.replace("</cols>", `${own}</cols>`) : this.xml.replace("<sheetData", `<cols>${own}</cols><sheetData`);
    }
    /** Gives a cell another style (by index), keeping its content. */
    restyle(ref, style) {
        const existing = this.cellXml(ref);
        if (!existing)
            return;
        const attrs = / s="\d+"/.test(existing.attrs) ? existing.attrs.replace(/ s="\d+"/, ` s="${String(style)}"`) : `${existing.attrs} s="${String(style)}"`;
        const { row } = splitRef(ref);
        this.xml = this.xml.replace(ROW_RE(row), (rowXml) => rowXml.replace(existing.match, existing.match.replace(existing.attrs, attrs)));
    }
    /** Merges a cell with the `count` empty, unmerged cells to its right, so its text fits on one line. */
    mergeRight(ref, count) {
        const { col, row } = splitRef(ref);
        const taken = this.mergedRanges().some((r) => row >= r.minRow && row <= r.maxRow && r.maxCol >= col && r.minCol <= col + count);
        if (taken)
            return false;
        for (let c = col + 1; c <= col + count; c++) {
            const info = this.read(cellRef(c, row));
            if (info.value !== null || info.formula !== null)
                return false;
        }
        const range = `<mergeCell ref="${ref}:${cellRef(col + count, row)}"/>`;
        if (/<mergeCells\b/.test(this.xml))
            this.xml = this.xml.replace(/<mergeCells\b[^>]*count="(\d+)"[^>]*>/, (open, n) => open.replace(`count="${n}"`, `count="${String(Number(n) + 1)}"`)).replace("</mergeCells>", `${range}</mergeCells>`);
        else
            this.xml = this.xml.replace("</sheetData>", `</sheetData><mergeCells count="1">${range}</mergeCells>`);
        return true;
    }
    /** Drops cached formula results so no viewer shows stale totals; Excel recalculates on open. */
    clearCachedFormulaValues() {
        this.xml = this.xml.replace(/(<c\b[^>]*>)(<f\b[^>]*?(?:\/>|>[\s\S]*?<\/f>))<v>[\s\S]*?<\/v>/g, "$1$2");
    }
    replaceInFormulas(from, to) {
        // (?<!\/) skips self-closing <f .../> (shared-formula children), which have no body.
        this.xml = this.xml.replace(/(<f\b[^>]*(?<!\/)>)([\s\S]*?)(<\/f>)/g, (_, open, body, close) => {
            const plain = decodeXml(body).split(from).join(to);
            return `${open}${encodeXml(plain).replace(/&quot;/g, '"')}${close}`;
        });
    }
    /** Moves stored dates from one year to another (used when filling a template for a different year). */
    shiftDateYears(fromYear, toYear) {
        for (const cell of [...this.cells()]) {
            if (cell.formula !== null || typeof cell.value !== "number" || !this.book.isDateStyle(cell.style))
                continue;
            const iso = serialToISO(cell.value);
            if (Number(iso.slice(0, 4)) !== fromYear)
                continue;
            const shifted = `${toYear}${iso.slice(4)}`.replace(/-02-29$/, "-02-28");
            this.write(cell.ref, dateSerial(shifted));
        }
    }
}
function textOf(xml) {
    return [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)]
        .map((m) => decodeXml(m[1] ?? ""))
        .join("");
}
const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57]);
export class Workbook {
    zip;
    workbookXml;
    sharedStrings = [];
    dateStyles = new Set();
    sheets = [];
    constructor(zip, workbookXml) {
        this.zip = zip;
        this.workbookXml = workbookXml;
    }
    static async load(data) {
        const zip = await JSZip.loadAsync(data);
        const workbookXml = await zip.file("xl/workbook.xml")?.async("string");
        if (!workbookXml)
            throw new Error("Not an Excel workbook.");
        const book = new Workbook(zip, workbookXml);
        await book.init();
        return book;
    }
    async init() {
        const shared = await this.zip.file("xl/sharedStrings.xml")?.async("string");
        if (shared)
            this.sharedStrings = [...shared.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1] ?? ""));
        const styles = (await this.zip.file("xl/styles.xml")?.async("string")) ?? "";
        const customFormats = new Map();
        for (const m of styles.matchAll(/<numFmt\b[^>]*>/g)) {
            customFormats.set(Number(attr(m[0], "numFmtId")), attr(m[0], "formatCode") ?? "");
        }
        const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles)?.[1] ?? "";
        [...xfs.matchAll(/<xf\b[^>]*>/g)].forEach((m, index) => {
            const id = Number(attr(m[0], "numFmtId") ?? 0);
            const code = customFormats.get(id);
            const isDate = BUILTIN_DATE_FORMATS.has(id) ||
                (code !== undefined && /[dmy]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, "")) && !/^general$/i.test(code));
            if (isDate)
                this.dateStyles.add(index);
        });
        const rels = (await this.zip.file("xl/_rels/workbook.xml.rels")?.async("string")) ?? "";
        const targets = new Map();
        for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
            const id = attr(m[0], "Id");
            const target = attr(m[0], "Target");
            if (id && target)
                targets.set(id, target.startsWith("/") ? target.slice(1) : `xl/${target}`);
        }
        for (const m of this.workbookXml.matchAll(/<sheet\b[^>]*>/g)) {
            const name = attr(m[0], "name");
            const path = targets.get(attr(m[0], "r:id") ?? "");
            if (!name || !path)
                continue;
            const xml = await this.zip.file(path)?.async("string");
            if (xml)
                this.sheets.push(new Sheet(name, path, xml, this));
        }
    }
    sharedString(index) {
        return this.sharedStrings[index] ?? "";
    }
    isDateStyle(style) {
        return this.dateStyles.has(style);
    }
    sheet(name) {
        return this.sheets.find((s) => s.name === name);
    }
    /** Renames a sheet everywhere it is referenced: tab name, formulas, defined names, document properties. */
    async renameSheet(from, to) {
        const sheet = this.sheet(from);
        if (!sheet)
            return;
        const quotedFrom = `'${from.replace(/'/g, "''")}'!`;
        const quotedTo = `'${to.replace(/'/g, "''")}'!`;
        this.workbookXml = this.workbookXml.replace(new RegExp(`(<sheet\\b[^>]*\\sname=")${escapeRe(encodeXml(from))}(")`), `$1${encodeXml(to)}$2`);
        this.workbookXml = this.workbookXml.replace(/(<definedName\b[^>]*>)([\s\S]*?)(<\/definedName>)/g, (_, o, b, c) => {
            return `${o}${encodeXml(decodeXml(b).split(quotedFrom).join(quotedTo))}${c}`;
        });
        for (const s of this.sheets)
            s.replaceInFormulas(quotedFrom, quotedTo);
        sheet.name = to;
        const app = await this.zip.file("docProps/app.xml")?.async("string");
        if (app) {
            this.zip.file("docProps/app.xml", app.split(`<vt:lpstr>${encodeXml(from)}</vt:lpstr>`).join(`<vt:lpstr>${encodeXml(to)}</vt:lpstr>`));
        }
    }
    async toBuffer() {
        // Ask Excel to recalculate every formula when the file is opened.
        if (/<calcPr\b/.test(this.workbookXml)) {
            this.workbookXml = this.workbookXml.replace(/<calcPr\b([^>]*?)(\/?)>/, (_, attrs, slash) => {
                const cleaned = attrs.replace(/\sfullCalcOnLoad="[^"]*"/, "");
                return `<calcPr${cleaned} fullCalcOnLoad="1"${slash}>`;
            });
        }
        else {
            // calcPr must follow definedNames (if any) in the workbook part's element order.
            const anchor = this.workbookXml.includes("</definedNames>") ? "</definedNames>" : "</sheets>";
            this.workbookXml = this.workbookXml.replace(anchor, `${anchor}<calcPr fullCalcOnLoad="1"/>`);
        }
        this.zip.file("xl/workbook.xml", this.workbookXml);
        for (const sheet of this.sheets)
            this.zip.file(sheet.path, sheet.xml);
        return this.zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });
    }
}
