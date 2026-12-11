/**
 * The proof gallery: every bill of the month, as uploaded, beside that month's form.
 *
 * Pictures float over empty cells to the right of the form, so the company's layout, formulas,
 * tables and print area are untouched. Each bill gets a caption naming the form row it was
 * entered on; bills without a picture (entered by hand) still get a card saying so.
 */
import { attachmentCard, packageObject } from "./ole.js";
import { encodeXml } from "./xlsx.js";

const EMU_PER_PX = 9525;
const CARD = 360; // px
const GAP = 24;
const COLUMNS = 2;
const MAX_PAGE_HEIGHT = 920;
const CAPTION_HEIGHT = 66;
const NS_DRAWING = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing";
const NS_IMAGE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image";
const DRAWING_TYPE = "application/vnd.openxmlformats-officedocument.drawing+xml";
const NS_OLE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/oleObject";
const NS_VML = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/vmlDrawing";
const ATTACHMENT_HEIGHT = 58;
const RISK_LOOK = {
    high: { fill: "FDECEC", line: "F2B8B5", color: "9B1C1C" },
    medium: { fill: "FFF6E8", line: "F4D3A1", color: "8A4B08" },
    low: { fill: "F4F6FA", line: "D5DCE6", color: "5B6B82" },
};
/** The founder's copy: how likely the bill file is AI-made, generated or edited, and why. */
export function riskText(risk) {
    return risk.level === "low"
        ? `Fake-bill risk ${String(risk.percent)}%: no real signs of a fake.`
        : `Fake-bill risk ${String(risk.percent)}%: ${risk.reasons[0]?.text ?? ""}`;
}
const CHECK_LOOK = {
    match: { fill: "EAF6EE", line: "B9DFC6", color: "1E6B3A" },
    mismatch: { fill: "FDECEC", line: "F2B8B5", color: "9B1C1C" },
    unchecked: { fill: "F4F6FA", line: "D5DCE6", color: "5B6B82" },
};

/** Pixel geometry of a sheet, from its own column widths and row heights. */
function geometry(xml) {
    const defaultWidth = Number(/<sheetFormatPr\b[^>]*\sdefaultColWidth="([\d.]+)"/.exec(xml)?.[1] ?? 8.43);
    const defaultHeight = Number(/<sheetFormatPr\b[^>]*\sdefaultRowHeight="([\d.]+)"/.exec(xml)?.[1] ?? 15);
    const widths = new Map();
    for (const m of xml.matchAll(/<col\b[^>]*>/g)) {
        const min = Number(/\smin="(\d+)"/.exec(m[0])?.[1]);
        const max = Number(/\smax="(\d+)"/.exec(m[0])?.[1]);
        const width = Number(/\swidth="([\d.]+)"/.exec(m[0])?.[1]);
        const hidden = /\shidden="(1|true)"/.test(m[0]);
        for (let c = min; c <= Math.min(max, 200); c++)
            widths.set(c, hidden ? 0 : width);
    }
    const heights = new Map();
    for (const m of xml.matchAll(/<row\b[^>]*>/g)) {
        const r = Number(/\sr="(\d+)"/.exec(m[0])?.[1]);
        const ht = /\sht="([\d.]+)"/.exec(m[0])?.[1];
        if (/\shidden="(1|true)"/.test(m[0]))
            heights.set(r, 0);
        else if (ht)
            heights.set(r, Number(ht));
    }
    // Excel's column width is in characters of the default font (7 px wide for Calibri 11).
    const colPx = (c) => Math.round((widths.get(c) ?? defaultWidth) * 7 + 5);
    const rowPx = (r) => ((heights.get(r) ?? defaultHeight) * 96) / 72;
    return {
        colLeft(col) {
            let x = 0;
            for (let c = 1; c < col; c++)
                x += colPx(c);
            return x;
        },
        rowTop(row) {
            let y = 0;
            for (let r = 1; r < row; r++)
                y += rowPx(r);
            return y;
        },
        /** Absolute pixels to a cell anchor (0-based col/row plus EMU offsets). */
        anchor(x, y) {
            let col = 1;
            let left = 0;
            while (left + colPx(col) <= x) {
                left += colPx(col);
                col++;
            }
            let row = 1;
            let top = 0;
            while (top + rowPx(row) <= y) {
                top += rowPx(row);
                row++;
            }
            return { col: col - 1, colOff: Math.round((x - left) * EMU_PER_PX), row: row - 1, rowOff: Math.round((y - top) * EMU_PER_PX) };
        },
    };
}

const run = (text, { size = 1000, bold = false, color = "1C2738" } = {}) => `<a:r><a:rPr lang="en-IN" sz="${String(size)}"${bold ? ' b="1"' : ""}><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="Calibri"/><a:cs typeface="Calibri"/></a:rPr><a:t>${encodeXml(text)}</a:t></a:r>`;
const paragraph = (runs) => `<a:p><a:pPr><a:spcBef><a:spcPts val="0"/></a:spcBef></a:pPr>${runs}</a:p>`;

/**
 * Adds the gallery to one month sheet.
 * `cards`: [{ title, details: string[], pages: [{ data, ext, width, height }], note, attachment,
 *   check, fingerprint }]
 * where `attachment` ({ data, fileName, kind }) is an original file to carry inside the workbook,
 * `check` ({ state, text }) says whether the claim matches the bill, and `fingerprint`
 * ({ code, verified, uploadedBy, uploadedAt }) identifies the exact file that was uploaded.
 */
export async function addGallery(book, sheet, { startCol, startRow, heading, subheading }, cards) {
    if (!cards.length)
        return;
    const geo = geometry(sheet.xml);
    const x0 = geo.colLeft(startCol);
    const y0 = geo.rowTop(startRow);
    const anchors = [];
    const media = [];
    const attachments = [];
    let shapeId = 1;

    const place = (x, y, w, h, body) => {
        const a = geo.anchor(x, y);
        anchors.push(`<xdr:oneCellAnchor><xdr:from><xdr:col>${String(a.col)}</xdr:col><xdr:colOff>${String(a.colOff)}</xdr:colOff><xdr:row>${String(a.row)}</xdr:row><xdr:rowOff>${String(a.rowOff)}</xdr:rowOff></xdr:from><xdr:ext cx="${String(Math.round(w * EMU_PER_PX))}" cy="${String(Math.round(h * EMU_PER_PX))}"/>${body(Math.round(w * EMU_PER_PX), Math.round(h * EMU_PER_PX))}<xdr:clientData/></xdr:oneCellAnchor>`);
    };
    const box = (x, y, w, h, paragraphs, { fill = "FFFFFF", line = "D5DCE6", inset = 120000, anchor = "t" } = {}) => {
        const id = shapeId++;
        place(x, y, w, h, (cx, cy) => `<xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="${String(id)}" name="XPNS caption ${String(id)}"/><xdr:cNvSpPr txBox="1"/></xdr:nvSpPr><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${String(cx)}" cy="${String(cy)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${fill}"/></a:solidFill>${line ? `<a:ln w="9525"><a:solidFill><a:srgbClr val="${line}"/></a:solidFill></a:ln>` : "<a:ln><a:noFill/></a:ln>"}</xdr:spPr><xdr:txBody><a:bodyPr vertOverflow="clip" horzOverflow="clip" wrap="square" lIns="${String(inset)}" tIns="${String(inset * 0.7)}" rIns="${String(inset)}" bIns="${String(inset * 0.7)}" anchor="${anchor}" rtlCol="0"/><a:lstStyle/>${paragraphs.join("")}</xdr:txBody></xdr:sp>`);
    };
    const picture = (x, y, w, h, page, description) => {
        const id = shapeId++;
        const rel = `rIdXpns${String(media.length + 1)}`;
        media.push({ rel, page });
        place(x, y, w, h, (cx, cy) => `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${String(id)}" name="XPNS bill ${String(id)}" descr="${encodeXml(description)}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="${rel}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${String(cx)}" cy="${String(cy)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:ln w="9525"><a:solidFill><a:srgbClr val="D5DCE6"/></a:solidFill></a:ln></xdr:spPr></xdr:pic>`);
    };

    // Heading across both columns.
    const fullWidth = COLUMNS * CARD + (COLUMNS - 1) * GAP;
    box(x0, y0, fullWidth, 64, [paragraph(run(heading, { size: 1300, bold: true, color: "FFFFFF" })), paragraph(run(subheading, { size: 950, color: "C9D6EA" }))], { fill: "14305E", line: null, anchor: "ctr" });

    // Cards flow into whichever column is shorter, so the gallery stays compact.
    const bottoms = Array.from({ length: COLUMNS }, () => y0 + 64 + GAP);
    for (const card of cards) {
        const column = bottoms.indexOf(Math.min(...bottoms));
        const x = x0 + column * (CARD + GAP);
        let y = bottoms[column];
        const caption = [paragraph(run(card.title, { size: 1050, bold: true, color: "14305E" })), ...card.details.map((d) => paragraph(run(d, { size: 950, color: "5B6B82" })))];
        let captionHeight = CAPTION_HEIGHT;
        if (card.fingerprint) {
            const f = card.fingerprint;
            caption.push(paragraph(run(`File ${f.code}  ·  uploaded ${f.uploadedAt} by ${f.uploadedBy}`, { size: 850, color: "7A8699" })));
            captionHeight += 16;
        }
        box(x, y, CARD, captionHeight, caption, { fill: "F4F6FA" });
        y += captionHeight;
        if (card.fingerprint && !card.fingerprint.verified) {
            box(x, y, CARD, 46, [paragraph(run("This file changed after it was uploaded. Do not accept it as proof.", { size: 950, bold: true, color: "9B1C1C" }))], { fill: "FDECEC", line: "F2B8B5", anchor: "ctr" });
            y += 46;
        }
        if (card.check) {
            const look = CHECK_LOOK[card.check.state] ?? CHECK_LOOK.unchecked;
            const lines = Math.ceil(card.check.text.length / 58);
            const h = 24 + lines * 15;
            box(x, y, CARD, h, [paragraph(run(card.check.text, { size: 950, bold: card.check.state === "mismatch", color: look.color }))], { fill: look.fill, line: look.line, anchor: "ctr" });
            y += h;
        }
        if (card.risk) {
            const look = RISK_LOOK[card.risk.level] ?? RISK_LOOK.low;
            const text = riskText(card.risk);
            const h = 24 + Math.ceil(text.length / 58) * 15;
            box(x, y, CARD, h, [paragraph(run(text, { size: 950, bold: card.risk.level === "high", color: look.color }))], { fill: look.fill, line: look.line, anchor: "ctr" });
            y += h;
        }
        for (const page of card.pages) {
            const scale = Math.min(CARD / page.width, MAX_PAGE_HEIGHT / page.height);
            const w = page.width * scale;
            const h = page.height * scale;
            picture(x + (CARD - w) / 2, y, w, h, page, card.title);
            y += h;
        }
        if (card.note) {
            box(x, y, CARD, 46, [paragraph(run(card.note, { size: 950, color: "8A5A00" }))], { fill: "FFF7E6", line: "F3D9A4", anchor: "ctr" });
            y += 46;
        }
        if (card.attachment) {
            y += 8;
            attachments.push({ x, y, w: CARD, h: ATTACHMENT_HEIGHT, ...card.attachment });
            y += ATTACHMENT_HEIGHT;
        }
        bottoms[column] = y + GAP;
    }

    // Package parts: the drawing, its pictures, and the links between them.
    const zip = book.zip;
    const drawingNo = Object.keys(zip.files).filter((n) => /^xl\/drawings\/drawing\d+\.xml$/.test(n)).length + 1;
    let imageNo = Object.keys(zip.files).filter((n) => /^xl\/media\/[^/]+$/.test(n)).length;
    const drawingRels = media.map(({ rel, page }) => {
        imageNo++;
        const name = `xpns-bill-${String(imageNo)}.${page.ext}`;
        zip.file(`xl/media/${name}`, page.data);
        return `<Relationship Id="${rel}" Type="${NS_IMAGE}" Target="../media/${name}"/>`;
    });
    zip.file(`xl/drawings/drawing${String(drawingNo)}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">${anchors.join("")}</xdr:wsDr>`);
    zip.file(`xl/drawings/_rels/drawing${String(drawingNo)}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${drawingRels.join("")}</Relationships>`);

    const relsPath = sheet.path.replace(/([^/]+)$/, "_rels/$1.rels");
    const sheetRels = [{ id: "rIdXpnsDrawing", type: NS_DRAWING, target: `../drawings/drawing${String(drawingNo)}.xml` }];
    const elements = [`<drawing r:id="rIdXpnsDrawing"/>`];
    book.pendingTypes ??= new Set();
    book.pendingTypes.add(`/xl/drawings/drawing${String(drawingNo)}.xml`);

    // Original files: an embedded package each, shown through a legacy (VML) picture of its card.
    if (attachments.length) {
        book.oleCount = book.oleCount ?? 0;
        const vmlNo = drawingNo;
        const idBlock = vmlNo; // each VML part owns shape ids vmlNo*1024 + 1 ...
        const vmlRels = [];
        const shapes = [];
        const oleTags = [];
        for (const [i, att] of attachments.entries()) {
            book.oleCount++;
            const oleName = `oleObject${String(book.oleCount)}.bin`;
            zip.file(`xl/embeddings/${oleName}`, packageObject(att.data, att.fileName));
            book.pendingOleParts ??= [];
            book.pendingOleParts.push(`/xl/embeddings/${oleName}`);
            imageNo++;
            const iconName = `xpns-file-${String(imageNo)}.png`;
            zip.file(`xl/media/${iconName}`, await attachmentCard(att.fileName, att.kind));
            const iconRel = `rIdXpnsIcon${String(i + 1)}`;
            vmlRels.push(`<Relationship Id="${iconRel}" Type="${NS_IMAGE}" Target="../media/${iconName}"/>`);
            const shape = idBlock * 1024 + i + 1;
            const from = geo.anchor(att.x, att.y);
            const to = geo.anchor(att.x + att.w, att.y + att.h);
            const px = (emu) => String(Math.round(emu / EMU_PER_PX));
            shapes.push(`<v:shape id="_x0000_s${String(shape)}" type="#_x0000_t75" style="position:absolute;margin-left:0;margin-top:0;width:${String(Math.round(att.w * 0.75))}pt;height:${String(Math.round(att.h * 0.75))}pt;z-index:${String(i + 1)}" filled="t" fillcolor="window [65]" stroked="t" strokecolor="windowText [64]" o:insetmode="auto"><v:fill color2="window [65]"/><v:imagedata o:relid="${iconRel}" o:title="${encodeXml(att.fileName)}"/><x:ClientData ObjectType="Pict"><x:SizeWithCells/><x:Anchor>${String(from.col)}, ${px(from.colOff)}, ${String(from.row)}, ${px(from.rowOff)}, ${String(to.col)}, ${px(to.colOff)}, ${String(to.row)}, ${px(to.rowOff)}</x:Anchor><x:CF>Pict</x:CF><x:AutoPict/></x:ClientData></v:shape>`);
            const oleRel = `rIdXpnsOle${String(i + 1)}`;
            sheetRels.push({ id: oleRel, type: NS_OLE, target: `../embeddings/${oleName}` });
            oleTags.push(`<oleObject progId="Packager Shell Object" dvAspect="DVASPECT_ICON" shapeId="${String(shape)}" r:id="${oleRel}"/>`);
        }
        const vmlName = `vmlDrawingXpns${String(vmlNo)}.vml`;
        zip.file(`xl/drawings/${vmlName}`, `<xml xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
 <o:shapelayout v:ext="edit"><o:idmap v:ext="edit" data="${String(idBlock)}"/></o:shapelayout>
 <v:shapetype id="_x0000_t75" coordsize="21600,21600" o:spt="75" o:preferrelative="t" path="m@4@5l@4@11@9@11@9@5xe" filled="f" stroked="f"><v:stroke joinstyle="miter"/><v:formulas><v:f eqn="if lineDrawn pixelLineWidth 0"/><v:f eqn="sum @0 1 0"/><v:f eqn="sum 0 0 @1"/><v:f eqn="prod @2 1 2"/><v:f eqn="prod @3 21600 pixelWidth"/><v:f eqn="prod @3 21600 pixelHeight"/><v:f eqn="sum @0 0 1"/><v:f eqn="prod @6 1 2"/><v:f eqn="prod @7 21600 pixelWidth"/><v:f eqn="sum @8 21600 0"/><v:f eqn="prod @7 21600 pixelHeight"/><v:f eqn="sum @10 21600 0"/></v:formulas><v:path o:extrusionok="f" gradientshapeok="t" o:connecttype="rect"/><o:lock v:ext="edit" aspectratio="t"/></v:shapetype>
 ${shapes.join("\n ")}
</xml>`);
        zip.file(`xl/drawings/_rels/${vmlName}.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${vmlRels.join("")}</Relationships>`);
        sheetRels.push({ id: "rIdXpnsVml", type: NS_VML, target: `../drawings/${vmlName}` });
        elements.push(`<legacyDrawing r:id="rIdXpnsVml"/>`, `<oleObjects>${oleTags.join("")}</oleObjects>`);
        book.pendingOle = true;
    }

    book.pendingRels ??= new Map();
    book.pendingRels.set(relsPath, sheetRels);
    // These come, in this order, before controls, web publishing, tables and extensions.
    const later = /<(legacyDrawing|legacyDrawingHF|drawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst)\b/.exec(sheet.xml);
    const tag = elements.join("");
    sheet.xml = later ? sheet.xml.slice(0, later.index) + tag + sheet.xml.slice(later.index) : sheet.xml.replace("</worksheet>", `${tag}</worksheet>`);
    if (!/<worksheet\b[^>]*\sxmlns:r=/.test(sheet.xml))
        sheet.xml = sheet.xml.replace(/<worksheet\b/, '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"');
}

/** Writes the sheet links and content types the galleries need. Call once, before saving. */
export async function finishGalleries(book) {
    const zip = book.zip;
    for (const [relsPath, list] of book.pendingRels ?? []) {
        const existing = await zip.file(relsPath)?.async("string");
        const rel = list.map(({ id, type, target }) => `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`).join("");
        zip.file(relsPath, existing
            ? existing.replace("</Relationships>", `${rel}</Relationships>`)
            : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel}</Relationships>`);
    }
    if (!book.pendingTypes?.size)
        return;
    let types = await zip.file("[Content_Types].xml").async("string");
    const defaults = [["jpeg", "image/jpeg"], ["png", "image/png"]];
    if (book.pendingOle)
        defaults.push(["vml", "application/vnd.openxmlformats-officedocument.vmlDrawing"]);
    for (const [ext, type] of defaults) {
        if (!new RegExp(`<Default\\b[^>]*Extension="${ext}"`, "i").test(types))
            types = types.replace("</Types>", `<Default Extension="${ext}" ContentType="${type}"/></Types>`);
    }
    // Each embedded file names its own type: the template may already map .bin to printer settings.
    for (const part of book.pendingOleParts ?? [])
        types = types.replace("</Types>", `<Override PartName="${part}" ContentType="application/vnd.openxmlformats-officedocument.oleObject"/></Types>`);
    for (const part of book.pendingTypes)
        types = types.replace("</Types>", `<Override PartName="${part}" ContentType="${DRAWING_TYPE}"/></Types>`);
    zip.file("[Content_Types].xml", types);
}

/** The first free column to the right of everything the form uses from `fromRow` down. */
export function galleryColumn(sheet, fromRow) {
    let maxCol = 1;
    for (const cell of sheet.cells(fromRow))
        maxCol = Math.max(maxCol, cell.col);
    for (const r of sheet.mergedRanges())
        if (r.maxRow >= fromRow)
            maxCol = Math.max(maxCol, r.maxCol);
    return maxCol + 2;
}
