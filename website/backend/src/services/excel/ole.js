/**
 * An original file carried inside the workbook: an OLE "Package" object, the same thing Excel
 * makes with Insert > Object > Create from file. Double-clicking its card in Excel opens the
 * very file the employee uploaded (Word, Excel or email).
 */
import CFB from "cfb";
import sharp from "sharp";

// {0003000C-0000-0000-C000-000000000046}: the Windows Packager class.
const PACKAGE_CLSID = Buffer.from([0x0c, 0x00, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0xc0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46]);

const u16 = (n) => {
    const b = Buffer.alloc(2);
    b.writeUInt16LE(n);
    return b;
};
const u32 = (n) => {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(n);
    return b;
};
const ansi = (s) => Buffer.concat([Buffer.from(s, "latin1"), Buffer.from([0])]);
const wide = (s) => Buffer.concat([u32(s.length), Buffer.from(s, "utf16le")]);
const lengthPrefixed = (s) => Buffer.concat([u32(s.length + 1), ansi(s)]);

/** The Packager's own stream: file name, paths, then the file itself. */
function ole10Native(data, fileName) {
    const temp = `C:\\XPNS\\${fileName}`;
    const body = Buffer.concat([
        u16(2),
        ansi(fileName),
        ansi(temp),
        u16(0),
        u16(3),
        u32(temp.length + 1),
        ansi(temp),
        u32(data.length),
        data,
        wide(temp),
        wide(fileName),
        wide(temp),
    ]);
    return Buffer.concat([u32(body.length), body]);
}
/** Names the object's class so Excel and Windows know it is a package. */
function compObj() {
    return Buffer.concat([
        u16(1), u16(0xfffe), u32(0x00000a03), u32(0xffffffff),
        PACKAGE_CLSID,
        lengthPrefixed("OLE Package"),
        u32(0),
        lengthPrefixed("Package"),
        u32(0x71b239f4),
        u32(0), u32(0), u32(0),
    ]);
}

/** The bytes of xl/embeddings/oleObjectN.bin for one original file. */
export function packageObject(data, fileName) {
    const doc = CFB.utils.cfb_new();
    CFB.utils.cfb_add(doc, "\u0001Ole10Native", ole10Native(data, fileName));
    CFB.utils.cfb_add(doc, "\u0001CompObj", compObj());
    // The library also keeps a tiny marker stream of its own; Windows ignores streams it does not know.
    doc.FileIndex[0].clsid = PACKAGE_CLSID.toString("hex");
    return Buffer.from(CFB.write(doc, { type: "buffer", fileType: "cfb" }));
}

const escapeSvg = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** The card shown for the attached file: what it is, and that a double-click opens it. */
export async function attachmentCard(fileName, kind, width = 720, height = 116) {
    const badge = { "Word file": "DOCX", "Excel file": "XLSX", Email: "EML", PDF: "PDF" }[kind] ?? "FILE";
    const colour = { DOCX: "#2b579a", XLSX: "#217346", EML: "#0f6cbd", PDF: "#b3261e" }[badge] ?? "#14305e";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}">
  <rect x="1" y="1" width="${String(width - 2)}" height="${String(height - 2)}" rx="10" fill="#ffffff" stroke="#c9d3e0" stroke-width="2"/>
  <rect x="24" y="22" width="60" height="72" rx="8" fill="${colour}"/>
  <text x="54" y="66" text-anchor="middle" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="17" font-weight="700" fill="#ffffff">${badge}</text>
  <text x="108" y="50" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="25" font-weight="600" fill="#14305e">${escapeSvg(fileName)}</text>
  <text x="108" y="84" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="20" fill="#5b6b82">Original ${escapeSvg(kind === "PDF" ? kind : kind.toLowerCase())}, as uploaded. Double-click to open.</text>
</svg>`;
    return sharp(Buffer.from(svg)).png().toBuffer();
}
