/**
 * Turns whatever an employee uploads into something the bill reader understands.
 *
 * - iPhone photos (HEIC/HEIF) become JPEG, so preview, OCR and the AI reader all work on them.
 * - An email (.eml) with a bill attached becomes that attachment; without one, its text is read.
 * - A Word file that is only a pasted photo becomes that photo; otherwise its text is read.
 * - An Excel file is read cell by cell, row by row.
 *
 * The type is decided from the file's own bytes, never from its name or the browser's label.
 */
import convertHeic from "heic-convert";
import JSZip from "jszip";
import PostalMime from "postal-mime";
import { pdfOpens, photoOpens } from "./bill-quality.js";

export const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const EML = "message/rfc822";
/** Kept as uploaded and read for their text. */
export const TEXT_DOCUMENTS = [DOCX, XLSX, EML];

const MAX_UNZIPPED = 25 * 1024 * 1024;
const MAX_TEXT = 20_000;
const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"]);

function startsWith(data, bytes) {
    return bytes.every((b, i) => data[i] === b);
}
function isHeic(data) {
    return data.length > 12 && data.subarray(4, 8).toString("latin1") === "ftyp" && HEIC_BRANDS.has(data.subarray(8, 12).toString("latin1"));
}
/** Headers an email starts with; a binary file never looks like this. */
function isEmail(data) {
    const head = data.subarray(0, 4096).toString("latin1");
    if (head.includes("\0"))
        return false;
    const headers = head.split(/\r?\n\r?\n/)[0] ?? "";
    const names = headers.match(/^(from|to|subject|date|received|return-path|mime-version|message-id|delivered-to|content-type):/gim) ?? [];
    return new Set(names.map((n) => n.toLowerCase())).size >= 3;
}
async function openZip(data) {
    const zip = await JSZip.loadAsync(data);
    let total = 0;
    zip.forEach((_, entry) => {
        total += entry._data?.uncompressedSize ?? 0;
    });
    if (total > MAX_UNZIPPED)
        throw new Error("Archive too large once unpacked");
    return zip;
}

/** A bill file that is damaged and cannot be opened, so it would be useless as proof. */
export class DamagedDocument extends Error {
    constructor(kind) {
        const fix = kind === "photo" ? "Take the photo again and upload it." : "Open the bill, save it again, and upload the new copy.";
        super(`This ${kind} is damaged and cannot be opened. ${fix}`);
        this.kind = kind;
    }
}

/**
 * Whether Word or Excel can open the package: it must declare its main part in
 * [Content_Types].xml and point to it from _rels/.rels, as every file Office saves does.
 */
async function officeOpens(zip, mainPart) {
    const types = await zip.file("[Content_Types].xml")?.async("string");
    const rels = await zip.file("_rels/.rels")?.async("string");
    if (!types || !rels)
        return false;
    const declared = types.includes(`PartName="/${mainPart}"`);
    const linked = rels.includes(`Target="${mainPart}"`) || rels.includes(`Target="/${mainPart}"`);
    return declared && linked;
}

/** The real type of the file, or null when it is not one XPNS reads. */
export async function detectType(data) {
    if (startsWith(data, [0xff, 0xd8, 0xff]))
        return "image/jpeg";
    if (startsWith(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
        return "image/png";
    if (data.subarray(0, 4).toString("latin1") === "RIFF" && data.subarray(8, 12).toString("latin1") === "WEBP")
        return "image/webp";
    if (data.subarray(0, 5).toString("latin1") === "%PDF-")
        return "application/pdf";
    if (isHeic(data))
        return "image/heic";
    if (startsWith(data, [0x50, 0x4b, 0x03, 0x04])) {
        let zip;
        try {
            zip = await openZip(data);
        }
        catch {
            return null;
        }
        if (zip.file("word/document.xml")) {
            if (!(await officeOpens(zip, "word/document.xml")))
                throw new DamagedDocument("Word file");
            return DOCX;
        }
        if (zip.file("xl/workbook.xml")) {
            if (!(await officeOpens(zip, "xl/workbook.xml")))
                throw new DamagedDocument("Excel file");
            return XLSX;
        }
        return null;
    }
    if (isEmail(data))
        return EML;
    return null;
}

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

/**
 * The file to keep as the bill: { data, mime } in a type the app can store and read,
 * or null when the upload is not a bill XPNS can take.
 */
export async function normalizeUpload(data, depth = 0) {
    const mime = await detectType(data);
    if (!mime)
        return null;
    if (mime === "application/pdf" && !(await pdfOpens(data)))
        throw new DamagedDocument("PDF");
    if (mime.startsWith("image/") && mime !== "image/heic" && !(await photoOpens(data)))
        throw new DamagedDocument("photo");
    if (IMAGE_TYPES.includes(mime))
        return { data, mime };
    if (mime === "image/heic") {
        const jpeg = await convertHeic({ buffer: data, format: "JPEG", quality: 0.9 });
        return { data: Buffer.from(jpeg), mime: "image/jpeg" };
    }
    if (mime === EML && depth === 0) {
        const email = await PostalMime.parse(data);
        // The bill itself is usually attached: prefer a PDF, then the largest image.
        const attachments = (email.attachments ?? [])
            .map((a) => Buffer.from(a.content))
            .filter((b) => b.length > 2048);
        const candidates = [];
        for (const a of attachments) {
            const inner = await normalizeUpload(a, depth + 1).catch(() => null);
            if (inner && IMAGE_TYPES.includes(inner.mime))
                candidates.push(inner);
        }
        candidates.sort((a, b) => Number(b.mime === "application/pdf") - Number(a.mime === "application/pdf") || b.data.length - a.data.length);
        if (candidates[0])
            return candidates[0];
        return { data, mime };
    }
    if (mime === DOCX) {
        const zip = await openZip(data);
        const text = docxText(await zip.file("word/document.xml").async("string"));
        if (text.replace(/\s/g, "").length < 30) {
            // A photo of the bill pasted into Word: read the photo.
            const media = zip.file(/^word\/media\//);
            const images = [];
            for (const entry of media) {
                const bytes = await entry.async("nodebuffer");
                const inner = await normalizeUpload(bytes, depth + 1).catch(() => null);
                if (inner && inner.mime.startsWith("image/"))
                    images.push(inner);
            }
            images.sort((a, b) => b.data.length - a.data.length);
            if (images[0])
                return images[0];
        }
        return { data, mime };
    }
    return { data, mime };
}

function decodeXml(s) {
    return s
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, "\"")
        .replace(/&apos;/g, "'")
        .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
        .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
        .replace(/&amp;/g, "&");
}
/** The text of one stretch of Word XML: text runs, with tabs as two spaces. */
function runsText(xml) {
    return [...xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br\/>/g)]
        .map((m) => m[1] ?? (m[0] === "<w:br/>" ? "\n" : "  "))
        .join("");
}
/** Paragraphs become lines; the cells of a table row share one line, like a printed bill. */
function docxText(xml) {
    const flat = xml.replace(/<w:tr[\s>][\s\S]*?<\/w:tr>/g, (row) => {
        const cells = row.split("</w:tc>").map((c) => runsText(c.replace(/<\/w:p>/g, " ")).trim()).filter(Boolean);
        return `<w:p><w:t>${cells.join("  ")}</w:t></w:p>`;
    });
    const lines = [];
    for (const para of flat.split("</w:p>")) {
        for (const line of runsText(para).split("\n")) {
            if (line.trim())
                lines.push(decodeXml(line.replace(/\s+$/, "")));
        }
    }
    return lines.join("\n");
}
function columnIndex(ref) {
    let n = 0;
    for (const ch of ref.replace(/\d+$/, ""))
        n = n * 26 + (ch.charCodeAt(0) - 64);
    return n;
}
async function xlsxText(data) {
    const zip = await openZip(data);
    const shared = [];
    const sharedXml = await zip.file("xl/sharedStrings.xml")?.async("string");
    if (sharedXml) {
        for (const si of sharedXml.split("</si>")) {
            const parts = [...si.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((m) => m[1]);
            if (si.includes("<si"))
                shared.push(decodeXml(parts.join("")));
        }
    }
    const sheets = zip.file(/^xl\/worksheets\/sheet\d+\.xml$/).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).slice(0, 3);
    const lines = [];
    for (const sheet of sheets) {
        const xml = await sheet.async("string");
        for (const row of xml.split("</row>")) {
            const cells = [];
            for (const m of row.matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
                const attrs = m[1];
                const body = m[2] ?? "";
                const ref = /r="([A-Z]+\d+)"/.exec(attrs)?.[1];
                const type = /t="(\w+)"/.exec(attrs)?.[1];
                const raw = /<v>([^<]*)<\/v>/.exec(body)?.[1] ?? /<t(?:\s[^>]*)?>([^<]*)<\/t>/.exec(body)?.[1];
                if (raw === undefined)
                    continue;
                const value = type === "s" ? shared[Number(raw)] ?? "" : decodeXml(raw);
                if (value.trim())
                    cells.push({ col: ref ? columnIndex(ref) : cells.length, value: value.trim() });
            }
            if (cells.length)
                lines.push(cells.sort((a, b) => a.col - b.col).map((c) => c.value).join("  "));
        }
    }
    return lines.join("\n");
}
function htmlToText(html) {
    return decodeXml(html
        .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
        .replace(/<\/(td|th)>/gi, "  ")
        .replace(/<(br|\/p|\/div|\/tr|\/li|\/h\d)[^>]*>/gi, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/&nbsp;/g, " "))
        .split("\n")
        .map((l) => l.replace(/[ \t]+$/, ""))
        .filter((l) => l.trim())
        .join("\n");
}
async function emailText(data) {
    const email = await PostalMime.parse(data);
    const body = email.text?.trim() ? email.text : htmlToText(email.html ?? "");
    // A shop's e-receipt comes from the shop; a forwarded one comes from the employee, so skip it.
    const forwarded = /^\s*(fwd?|fw)\s*:/i.test(email.subject ?? "");
    const sender = forwarded ? "" : email.from?.name || email.from?.address || "";
    return [sender, body].filter(Boolean).join("\n");
}

/** The readable text of a Word, Excel or email bill, or null when there is none. */
export async function documentText(data, mime) {
    try {
        let text = "";
        if (mime === DOCX) {
            const zip = await openZip(data);
            text = docxText(await zip.file("word/document.xml").async("string"));
        }
        else if (mime === XLSX)
            text = await xlsxText(data);
        else if (mime === EML)
            text = await emailText(data);
        text = text.slice(0, MAX_TEXT);
        return /[A-Za-z0-9]{3,}/.test(text) ? text : null;
    }
    catch {
        return null; // damaged file: the employee fills it in by hand
    }
}
