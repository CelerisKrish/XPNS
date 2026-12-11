/**
 * Fake-bill risk: how likely a bill file is AI-generated, made with a receipt generator, or edited,
 * judged from what the file itself carries: the "made by AI" labels AI tools now embed (C2PA content
 * credentials, the IPTC "trained algorithmic media" tag, Stable Diffusion / ComfyUI settings), the
 * app named as its maker or editor, camera details, PDF creation and edit history, and a few
 * content tells (a GSTIN that fails its check digit).
 *
 * The result is a risk score, not proof. An AI image that was screenshotted or re-saved loses its
 * labels and can look clean; a genuine bill typed in Word looks a little risky. The founder sees the
 * score with the reasons behind it and decides.
 */
import { PDFDocument } from "pdf-lib";
import JSZip from "jszip";
import sharp from "sharp";
import { inflateSync } from "node:zlib";
import { findGeminiMark, hasGeminiMark } from "./ai-mark.js";
import { gstinIsValid } from "./checks.js";

/** AI image and text tools, as they name themselves in file metadata. */
const AI_TOOL = /\b(midjourney|dall[\s·-]?e|stable[\s-]?diffusion|sdxl|comfyui|automatic1111|a1111|invokeai|novelai|dreamstudio|firefly|imagen|gemini|nano[\s-]?banana|chatgpt|openai|gpt[\s-]?(?:4o|image|5)|leonardo\.?ai|ideogram|flux(?:\.1)?|playground\s?ai|bing\s?image\s?creator|copilot\s?designer|grok|recraft|krea|runway)\b/i;
/** Sites and apps that produce receipts or invoices on demand. */
const RECEIPT_GENERATOR = /(receipt\s?maker|receiptmakerly|make\s?receipt|fake\s?receipt|receipt\s?generator|bill\s?generator|invoice\s?generator|invoice-generator\.com|invoicehome|expensefast|receiptfaker|billmaker|free\s?invoice\s?maker)/i;
/** Photo editors: a bill photo opened and saved in one of these may have been changed. */
const PHOTO_EDITOR = /(photoshop|gimp|lightroom|snapseed|picsart|pixlr|affinity\s?photo|paint\.net|photopea|fotor|befunky|canva|facetune|meitu|polarr|remini)/i;
/** Word processors and design tools: anyone can type a bill in these. */
const DOCUMENT_MAKER = /(microsoft[\s®]*(office\s*)?word|libreoffice\s?writer|libreoffice|openoffice|google\s?docs|wps\s?(writer|office)|pages|canva|microsoft[\s®]*powerpoint|keynote)/i;
/** PDF editors: a bill PDF saved again in one of these may have been changed. */
const PDF_EDITOR = /(ilovepdf|smallpdf|sejda|pdfescape|pdf-xchange|nitro|foxit\s?phantompdf|pdffiller|dochub|pdf\s?candy|soda\s?pdf|pdfelement|wondershare|adobe\s?acrobat\s?pro|acrobat\s?pro)/i;
/** Sizes AI image tools produce, exactly. Cameras and phone screens rarely land on these. */
const AI_SIZES = new Set(["512x512", "768x768", "1024x1024", "2048x2048", "1024x1792", "1792x1024", "1024x1536", "1536x1024", "896x1152", "1152x896", "832x1216", "1216x832", "768x1344", "1344x768"]);

const sign = (weight, text, kind = "risk") => ({ weight, text, kind });

/** Reads the few EXIF fields that matter from sharp's raw EXIF block (a small TIFF). */
export function readExif(block) {
    const out = {};
    if (!block || block.length < 14)
        return out;
    const start = block.subarray(0, 6).toString("latin1") === "Exif\0\0" ? 6 : 0;
    const tiff = block.subarray(start);
    if (tiff.length < 8)
        return out;
    const little = tiff.subarray(0, 2).toString("latin1") === "II";
    const u16 = (o) => (o + 2 <= tiff.length ? (little ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o)) : 0);
    const u32 = (o) => (o + 4 <= tiff.length ? (little ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o)) : 0);
    const names = { 0x010f: "make", 0x0110: "model", 0x0131: "software", 0x0132: "modified", 0x9003: "taken", 0x8827: "iso", 0x829a: "exposure", 0x920a: "focal" };
    const readIfd = (offset, depth) => {
        if (depth > 2 || offset <= 0 || offset + 2 > tiff.length)
            return;
        const count = Math.min(u16(offset), 300);
        for (let i = 0; i < count; i++) {
            const entry = offset + 2 + i * 12;
            if (entry + 12 > tiff.length)
                return;
            const tag = u16(entry);
            const type = u16(entry + 2);
            const n = u32(entry + 4);
            if (tag === 0x8769) {
                readIfd(u32(entry + 8), depth + 1);
                continue;
            }
            const name = names[tag];
            if (!name)
                continue;
            if (type === 2) {
                const at = n <= 4 ? entry + 8 : u32(entry + 8);
                out[name] = tiff.subarray(at, Math.min(at + n, tiff.length)).toString("latin1").replace(/\0+$/, "").trim();
            }
            else {
                out[name] = true;
            }
        }
    };
    readIfd(u32(4), 0);
    return out;
}

/**
 * Text that AI and editing tools leave in a file: C2PA manifests, XMP packets, PNG text, EXIF.
 * text: the raw bytes as Latin-1 plus the metadata blocks the image library unpacked (a PNG's XMP
 * is often compressed, so its AI label is invisible in the raw bytes).
 */
function rawMarkers(text) {
    return {
        c2pa: /c2pa|jumbf/i.test(text),
        // IPTC digital source type, in C2PA and XMP: made wholly by AI ...
        aiMade: /(?<![A-Za-z])trainedAlgorithmicMedia/.test(text),
        // ... or a real picture changed with AI (Google's Magic Editor, Photoshop generative fill).
        aiEdited: /compositeWithTrainedAlgorithmicMedia|compositeSynthetic/i.test(text),
        // Google records its invisible SynthID watermark in the picture's content credential.
        synthId: /synth[\s_-]?id/i.test(text),
        // Labels written for people: "Made with Google AI", "AI generated", Meta's "Imagined with AI".
        aiCredit: /\b(?:made|created|generated|imagined) (?:with|by|using) (?:google |meta )?ai\b|\bai[\s-]generated\b/i.exec(text)?.[0] ?? null,
        aiEditCredit: /\bedited (?:with|by|using) (?:google )?ai\b/i.exec(text)?.[0] ?? null,
        // Midjourney writes its job id into the picture.
        midjourney: /Job ID:\s*[0-9a-f]{8}-[0-9a-f]{4}/i.test(text),
        googleAi: /google (?:c2pa|ai)|gemini|imagen|nano[\s-]?banana/i.test(text),
        aiNamed: AI_TOOL.exec(text.match(/(?:CreatorTool|softwareAgent|claim_generator|Software|generator|"name")[^\n]{0,160}/gi)?.join(" ") ?? "")?.[0] ?? null,
        // A Stable Diffusion / ComfyUI image carries its prompt and sampler settings.
        diffusionSettings: /(?:Steps: \d+, Sampler:|"class_type"\s*:\s*"KSampler|negative_prompt|\bCFG scale:)/.test(text),
        editor: PHOTO_EDITOR.exec(text.match(/(?:CreatorTool|Software|HistorySoftwareAgent|softwareAgent)[^\n]{0,120}/gi)?.join(" ") ?? "")?.[0] ?? null,
    };
}

/**
 * The text blocks of a PNG, unpacked: exporters often compress their XMP (iTXt) or notes (zTXt),
 * which hides an AI label from a plain byte search and from the image library.
 */
export function pngTexts(raw) {
    const out = [];
    if (raw.length < 8 || raw.readUInt32BE(0) !== 0x89504e47)
        return out;
    let at = 8;
    while (at + 12 <= raw.length && out.length < 64) {
        const length = raw.readUInt32BE(at);
        const type = raw.subarray(at + 4, at + 8).toString("latin1");
        const body = raw.subarray(at + 8, Math.min(at + 8 + length, raw.length));
        at += 12 + length;
        if (type === "IEND")
            break;
        try {
            const keyEnd = body.indexOf(0);
            if (keyEnd < 0)
                continue;
            if (type === "zTXt")
                out.push(inflateSync(body.subarray(keyEnd + 2), { maxOutputLength: 2_000_000 }).toString("latin1"));
            else if (type === "iTXt" && body[keyEnd + 1] === 1) {
                // keyword \0 flag method language \0 translated keyword \0 text
                const lang = body.indexOf(0, keyEnd + 3);
                const translated = lang < 0 ? -1 : body.indexOf(0, lang + 1);
                if (translated >= 0)
                    out.push(inflateSync(body.subarray(translated + 1), { maxOutputLength: 2_000_000 }).toString("utf8"));
            }
        }
        catch {
            // A damaged block hides nothing more than it did before.
        }
    }
    return out;
}

async function photoSigns(raw, data) {
    const signs = [];
    let meta = {};
    try {
        meta = await sharp(data).metadata();
    }
    catch {
        // An iPhone HEIC photo sharp cannot open: its camera details are still read from the bytes.
        const at = raw.indexOf("Exif\0\0");
        if (at >= 0)
            meta = { exif: raw.subarray(at, at + 65_536) };
    }
    const exif = readExif(meta.exif);
    const pngText = (meta.comments ?? []).map((c) => `${c.keyword}: ${c.text}`).join("\n");
    const xmp = meta.xmp ? Buffer.from(meta.xmp).toString("utf8") : "";
    const markers = rawMarkers([raw.toString("latin1"), xmp, pngText, ...pngTexts(raw)].join("\n"));
    const software = [exif.software, pngText].filter(Boolean).join(" ");
    const aiTool = AI_TOOL.exec(software)?.[0] ?? markers.aiNamed;
    // Who made it, for the founder's note: the tool the file names, else Google when the labels are Google's.
    const maker = aiTool ?? (markers.googleAi ? "Google AI (Gemini)" : markers.midjourney ? "Midjourney" : null);
    const by = maker ? ` by ${maker}` : "";
    if (markers.aiMade)
        signs.push(sign(0.97, `The file's content credential says it was made${by} with AI ("trained algorithmic media").`, "ai-made"));
    if (markers.synthId)
        signs.push(sign(0.97, "The file's content credential records Google's SynthID AI watermark.", "ai-made"));
    if (markers.aiCredit)
        signs.push(sign(0.95, `The file is labelled "${markers.aiCredit}".`, "ai-made"));
    if (markers.diffusionSettings || markers.midjourney || /Steps: \d+, Sampler:|"prompt"|KSampler/.test(pngText))
        signs.push(sign(0.97, `The file holds the record of an AI image generator${by} (its prompt, settings or job id).`, "ai-made"));
    if (aiTool)
        signs.push(sign(0.95, `The file names an AI tool as its maker: ${aiTool}.`, "ai-made"));
    if (markers.aiEdited || markers.aiEditCredit)
        signs.push(sign(0.9, `The picture was changed with AI${by} after it was taken (${markers.aiEditCredit ? `labelled "${markers.aiEditCredit}"` : "content credential: composite with AI"}).`, "ai-edited"));
    if (RECEIPT_GENERATOR.test(software))
        signs.push(sign(0.9, `The file was made with a receipt generator (${RECEIPT_GENERATOR.exec(software)?.[0] ?? ""}).`));
    if (markers.c2pa && !markers.aiMade && !markers.aiEdited && !markers.synthId && !aiTool)
        signs.push(sign(0, "The file carries a content credential (C2PA) with no AI label.", "info"));
    const editor = PHOTO_EDITOR.exec(software)?.[0] ?? markers.editor;
    if (editor)
        signs.push(sign(/canva/i.test(editor) ? 0.6 : 0.45, `The picture was saved in an editing app: ${editor}.`));
    const camera = exif.make || exif.model ? [exif.make, exif.model].filter(Boolean).join(" ").replace(/\s+/g, " ") : null;
    const size = meta.width && meta.height ? `${String(meta.width)}x${String(meta.height)}` : "";
    if (!camera) {
        if (AI_SIZES.has(size))
            signs.push(sign(0.35, `No camera details, and it is exactly ${size.replace("x", " × ")} pixels, a size AI image tools produce.`));
        else
            signs.push(sign(0.12, "No camera details (normal for screenshots and photos sent over WhatsApp)."));
    }
    else {
        const when = exif.taken ? ` on ${exif.taken.slice(0, 10).replace(/:/g, "-")}` : "";
        signs.push(sign(0, `Taken with a camera: ${camera}${when}.`, "camera"));
    }
    return { signs, maker, camera: Boolean(camera && (exif.taken || exif.exposure || exif.iso || exif.focal)), created: exif.taken ? exif.taken.slice(0, 10).replace(/:/g, "-") : null };
}

const isoDay = (date) => (date instanceof Date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : null);

async function pdfSigns(raw) {
    const signs = [];
    const markers = rawMarkers(raw.toString("latin1"));
    let producer = "";
    let creator = "";
    let created = null;
    let modified = null;
    try {
        const pdf = await PDFDocument.load(raw, { ignoreEncryption: true, updateMetadata: false });
        producer = pdf.getProducer() ?? "";
        creator = pdf.getCreator() ?? "";
        created = pdf.getCreationDate() ?? null;
        modified = pdf.getModificationDate() ?? null;
    }
    catch {
        // Damaged PDFs are refused at upload.
    }
    const makers = `${producer} ${creator}`.trim();
    if (markers.aiMade || markers.synthId)
        signs.push(sign(0.97, "The PDF is labelled as made by AI (content credential).", "ai-made"));
    const aiTool = AI_TOOL.exec(makers)?.[0];
    if (aiTool)
        signs.push(sign(0.95, `The PDF names an AI tool as its maker: ${aiTool}.`, "ai-made"));
    if (RECEIPT_GENERATOR.test(makers) || RECEIPT_GENERATOR.test(raw.toString("latin1").slice(0, 400_000)))
        signs.push(sign(0.9, "The PDF was made with an online receipt or invoice generator."));
    const docMaker = DOCUMENT_MAKER.exec(makers)?.[0];
    if (docMaker)
        signs.push(sign(/canva/i.test(docMaker) ? 0.6 : 0.3, `The PDF was typed in ${docMaker}, not issued by a billing system.`));
    const editor = PDF_EDITOR.exec(makers)?.[0];
    if (editor)
        signs.push(sign(0.45, `The PDF was saved in a PDF editor: ${editor}.`));
    // Each save after the first adds another end-of-file marker.
    const saves = (raw.toString("latin1").match(/%%EOF/g) ?? []).length;
    const editedLater = created && modified && modified.getTime() - created.getTime() > 60 * 60 * 1000;
    if (editedLater)
        signs.push(sign(0.35, `The PDF was changed after it was made (made ${isoDay(created) ?? "?"}, changed ${isoDay(modified) ?? "?"}).`));
    else if (saves > 1)
        signs.push(sign(0.25, `The PDF was saved ${String(saves)} times; it may have been changed after it was made.`));
    if (makers)
        signs.push(sign(0, `Made by: ${makers.slice(0, 120)}.`, "info"));
    return { signs, maker: aiTool ?? null, camera: false, created: isoDay(created) };
}

async function officeSigns(raw) {
    const signs = [];
    let app = "";
    let created = null;
    try {
        const zip = await JSZip.loadAsync(raw);
        app = (await zip.file("docProps/app.xml")?.async("string"))?.match(/<Application>([^<]*)<\/Application>/)?.[1] ?? "";
        const core = (await zip.file("docProps/core.xml")?.async("string")) ?? "";
        created = core.match(/<dcterms:created[^>]*>([^<]{10})/)?.[1] ?? null;
    }
    catch {
        // Damaged files are refused at upload.
    }
    const aiTool = AI_TOOL.exec(app)?.[0];
    if (aiTool)
        signs.push(sign(0.95, `The file names an AI tool as its maker: ${aiTool}.`));
    signs.push(sign(0.3, `A bill typed in ${app || "Word or Excel"} rather than issued by a billing system; anyone can type one.`));
    return { signs, camera: false, created };
}

/**
 * Judges one uploaded file. raw: the bytes exactly as uploaded (labels survive here even when the
 * kept copy was converted); kept: { data, mime } as stored.
 */
/** Bumped when the checks change, so bills judged by older checks are judged again. */
export const ASSESSMENT_VERSION = 3;

export async function assessFile(raw, kept) {
    // The uploaded bytes are judged when they are the bill itself (an iPhone photo before it was
    // converted keeps its camera details); for an email or a Word file holding a photo, the bill
    // inside is judged.
    const heic = /^ftyp(heic|heix|hevc|mif1|msf1)/.test(raw.subarray(4, 12).toString("latin1"));
    const source = kept.data.equals(raw) || heic ? raw : kept.data;
    let found;
    if (kept.mime.startsWith("image/")) {
        found = await photoSigns(source, heic ? source : kept.data);
        // Gemini's visible sparkle is part of the picture, so it survives screenshots and
        // re-saving that strip every file label.
        if (hasGeminiMark(await findGeminiMark(kept.data).catch(() => null)))
            found.signs.unshift(sign(0.9, "The picture carries Gemini's visible AI mark: the four-point sparkle Google draws in the bottom-right corner of pictures it makes.", "ai-mark"));
        found.maker = found.signs.some((s) => s.kind === "ai-mark") && !found.maker ? "Google AI (Gemini)" : found.maker;
    }
    else if (kept.mime === "application/pdf")
        found = await pdfSigns(kept.data);
    else if (kept.mime.includes("officedocument"))
        found = await officeSigns(kept.data);
    else
        found = { signs: [], camera: false, created: null };
    return { version: ASSESSMENT_VERSION, ...found };
}

/**
 * Turns the file's signs plus what the claim says into a risk %, 0-100. Signs combine like
 * independent evidence; real camera details halve what remains unless an AI label was found.
 */
export function riskScore(assessment, claim = {}) {
    if (!assessment)
        return null;
    const signs = [...assessment.signs];
    if (claim.gstin && !gstinIsValid(claim.gstin))
        signs.push(sign(0.4, "The GSTIN on the bill fails its check digit; made-up bills often have invented GSTINs."));
    if (assessment.created && claim.billDate && assessment.created < claim.billDate) {
        const days = Math.round((Date.parse(claim.billDate) - Date.parse(assessment.created)) / 86_400_000);
        if (days >= 2)
            signs.push(sign(0.5, `The file was made ${String(days)} days before the date printed on the bill.`));
    }
    let clean = 1;
    for (const s of signs)
        clean *= 1 - s.weight;
    let risk = 1 - clean;
    // An AI label or the visible AI mark outweighs camera details (a photo of an AI picture).
    const labelled = signs.some((s) => s.weight >= 0.95 || AI_KINDS.has(s.kind));
    if (assessment.camera && !labelled)
        risk *= 0.5;
    const percent = Math.max(1, Math.min(99, Math.round(risk * 100)));
    const level = percent >= 70 ? "high" : percent >= 35 ? "medium" : "low";
    const reasons = signs
        .sort((a, b) => b.weight - a.weight)
        .map((s) => ({ text: s.text, kind: s.weight >= 0.7 ? "strong" : s.weight >= 0.3 ? "some" : s.kind === "camera" ? "good" : s.weight > 0 ? "weak" : "info" }));
    // A verdict the founder can act on, not just a %: the file itself says AI made (or changed) it.
    const made = signs.find((s) => s.kind === "ai-made" || s.kind === "ai-mark");
    const edited = signs.find((s) => s.kind === "ai-edited");
    const ai = made
        ? { verdict: "generated", tool: assessment.maker ?? null, evidence: made.text }
        : edited
            ? { verdict: "edited", tool: assessment.maker ?? null, evidence: edited.text }
            : null;
    return { percent, level, reasons, ai, ai_generated: ai?.verdict === "generated" };
}
const AI_KINDS = new Set(["ai-made", "ai-edited", "ai-mark"]);
