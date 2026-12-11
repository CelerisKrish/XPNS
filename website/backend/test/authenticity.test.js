import { crc32 } from "node:zlib";
import { PDFDocument, StandardFonts } from "pdf-lib";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { assessFile, readExif, riskScore } from "../src/services/authenticity.js";

/** A plain receipt-like picture, made fresh for each case. */
const picture = (width = 900, height = 1400) => sharp({ create: { width, height, channels: 3, background: "#f4f1ea" } });
const judge = async (data, mime, claim) => riskScore(await assessFile(data, { data, mime }), claim);

/** Adds a PNG tEXt chunk, the way Stable Diffusion tools store their settings. */
function withPngText(png, keyword, text) {
    const body = Buffer.concat([Buffer.from(keyword, "latin1"), Buffer.from([0]), Buffer.from(text, "latin1")]);
    const type = Buffer.from("tEXt", "latin1");
    const length = Buffer.alloc(4);
    length.writeUInt32BE(body.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([type, body])) >>> 0);
    const end = png.length - 12; // before IEND
    return Buffer.concat([png.subarray(0, end), length, type, body, crc, png.subarray(end)]);
}
const xmp = (inner) => `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" xmlns:xmp="http://ns.adobe.com/xap/1.0/">${inner}</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;

async function pdfMadeBy({ producer = "", creator = "", created = new Date("2026-12-05T10:00:00Z"), modified = created }) {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([300, 400]);
    page.drawText("Meru Cabs  Total 850", { x: 20, y: 360, size: 12, font: await pdf.embedFont(StandardFonts.Helvetica) });
    pdf.setProducer(producer);
    pdf.setCreator(creator);
    pdf.setCreationDate(created);
    pdf.setModificationDate(modified);
    return Buffer.from(await pdf.save({ updateFieldAppearances: false }));
}

describe("fake-bill risk from a photo's own details", () => {
    it("is near certain for a picture that carries a Stable Diffusion prompt", async () => {
        const png = withPngText(await picture(1024, 1024).png().toBuffer(), "parameters", "a restaurant bill from Pune, photo\nNegative prompt: blurry\nSteps: 30, Sampler: DPM++ 2M, CFG scale: 7");
        const risk = await judge(png, "image/png");
        expect(risk.percent).toBeGreaterThanOrEqual(95);
        expect(risk.level).toBe("high");
        expect(risk.reasons[0].text).toContain("prompt and settings of an AI image generator");
    });
    it("is near certain for a picture labelled as AI-made (IPTC / C2PA digital source type)", async () => {
        const jpeg = await picture().jpeg().withXmp(xmp("<Iptc4xmpExt:DigitalSourceType>http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia</Iptc4xmpExt:DigitalSourceType>")).toBuffer();
        const risk = await judge(jpeg, "image/jpeg");
        expect(risk.percent).toBeGreaterThanOrEqual(95);
        expect(risk.reasons[0].text).toContain("labelled as made by AI");
    });
    it("is near certain when the file names an AI tool as its maker", async () => {
        const jpeg = await picture().jpeg().withExif({ IFD0: { Software: "Adobe Firefly" } }).toBuffer();
        const risk = await judge(jpeg, "image/jpeg");
        expect(risk.percent).toBeGreaterThanOrEqual(95);
        expect(risk.reasons[0].text).toContain("Firefly");
        const xmpTool = await picture().jpeg().withXmp(xmp("<xmp:CreatorTool>ChatGPT</xmp:CreatorTool>")).toBuffer();
        expect((await judge(xmpTool, "image/jpeg")).percent).toBeGreaterThanOrEqual(95);
    });
    it("stays low for a genuine phone photo with its camera details", async () => {
        const jpeg = await picture(3024, 4032).jpeg().withExif({ IFD0: { Make: "Apple", Model: "iPhone 15", DateTime: "2026:12:05 13:42:10" }, IFD2: { DateTimeOriginal: "2026:12:05 13:42:10", ISOSpeedRatings: "64" } }).toBuffer();
        const exif = readExif((await sharp(jpeg).metadata()).exif);
        expect(exif).toMatchObject({ make: "Apple", model: "iPhone 15", taken: "2026:12:05 13:42:10" });
        const risk = await judge(jpeg, "image/jpeg", { billDate: "2026-12-05" });
        expect(risk.percent).toBeLessThanOrEqual(5);
        expect(risk.level).toBe("low");
        expect(risk.reasons.some((r) => r.kind === "good" && r.text.includes("Apple iPhone 15"))).toBe(true);
    });
    it("asks for a careful look at a photo saved in an editing app", async () => {
        const jpeg = await picture().jpeg().withExif({ IFD0: { Software: "Adobe Photoshop 25.1 (Windows)" } }).toBuffer();
        const risk = await judge(jpeg, "image/jpeg");
        expect(risk.level).toBe("medium");
        expect(risk.reasons[0].text).toContain("Photoshop");
    });
    it("weighs an exact AI image size without camera details, but only a little for a plain screenshot", async () => {
        const square = await judge(await picture(1024, 1024).png().toBuffer(), "image/png");
        expect(square.percent).toBeGreaterThanOrEqual(35);
        expect(square.reasons[0].text).toContain("a size AI image tools produce");
        const screenshot = await judge(await picture(1080, 2340).png().toBuffer(), "image/png");
        expect(screenshot.level).toBe("low");
        expect(screenshot.percent).toBeLessThanOrEqual(15);
    });
    it("adds the bill's own tells: an invented GSTIN", async () => {
        const jpeg = await picture().jpeg().toBuffer();
        const plain = await judge(jpeg, "image/jpeg", { gstin: "27AAPFU0939F1ZV" });
        const invented = await judge(jpeg, "image/jpeg", { gstin: "27ABCDE1234F1Z9" });
        expect(invented.percent).toBeGreaterThan(plain.percent + 25);
        expect(invented.reasons[0].text).toContain("GSTIN");
    });
});

describe("fake-bill risk from a PDF's own details", () => {
    it("is low for a PDF from a billing system, made on the bill's day", async () => {
        const risk = await judge(await pdfMadeBy({ producer: "Zoho Invoice", creator: "Zoho" }), "application/pdf", { billDate: "2026-12-05" });
        expect(risk.level).toBe("low");
    });
    it("is near certain for a PDF made by an AI tool, and high for a receipt generator", async () => {
        expect((await judge(await pdfMadeBy({ creator: "ChatGPT" }), "application/pdf")).percent).toBeGreaterThanOrEqual(95);
        const generated = await judge(await pdfMadeBy({ producer: "ReceiptMakerly PDF" }), "application/pdf");
        expect(generated.level).toBe("high");
        expect(generated.reasons[0].text).toContain("receipt or invoice generator");
    });
    it("flags a PDF changed in an editor days after it was made", async () => {
        const risk = await judge(await pdfMadeBy({ producer: "iLovePDF", created: new Date("2026-12-05T10:00:00Z"), modified: new Date("2026-12-08T18:00:00Z") }), "application/pdf");
        expect(risk.level).not.toBe("low");
        expect(risk.reasons.map((r) => r.text).join(" ")).toMatch(/iLovePDF.*|changed after it was made/);
    });
    it("flags a PDF made days before the date printed on the bill", async () => {
        const risk = await judge(await pdfMadeBy({ producer: "Zoho Invoice", created: new Date("2026-11-20T10:00:00Z") }), "application/pdf", { billDate: "2026-12-05" });
        expect(risk.reasons[0].text).toContain("15 days before the date printed on the bill");
        expect(risk.level).toBe("medium");
    });
    it("notes a bill typed in Word without calling it fake", async () => {
        const risk = await judge(await pdfMadeBy({ producer: "Microsoft® Word for Microsoft 365", creator: "Microsoft® Word for Microsoft 365" }), "application/pdf");
        expect(risk.level).toBe("low");
        expect(risk.reasons[0].text).toContain("typed in Microsoft");
    });
});

/**
 * A photo-like picture: a receipt (light paper) on a textured dark table, with the bottom-right
 * corner showing table. Optionally with Gemini's sparkle drawn the way Gemini draws it (a four-point
 * astroid, about a third white, 5.6% of the width, twice its size in from the right and bottom),
 * or with a soft round patch of light in the same place.
 */
async function tablePhoto({ mark = false, glow = false, width = 864, height = 1152, seed = 7 } = {}) {
    const px = Buffer.alloc(width * height * 3);
    let state = seed;
    const noise = () => ((state = (state * 1103515245 + 12345) % 2147483648) / 2147483648) - 0.5;
    const s = Math.round(width * 0.0556);
    const cx = width - 2 * s - s / 2;
    const cy = height - 2 * s - s / 2;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const paper = x > width * 0.12 && x < width * 0.68 && y > height * 0.08 && y < height * 0.8;
            // Wood: dark brown with grain along x and grainy noise.
            let v = paper ? 235 + noise() * 10 : 55 + 14 * Math.sin(y / 7 + Math.sin(x / 40)) + noise() * 18;
            if (glow) {
                const d = Math.hypot(x - cx, y - cy) / s;
                v += 60 * Math.exp(-d * d * 2);
            }
            if (mark) {
                const u = Math.abs((x + 0.5 - cx) / (s / 2));
                const w = Math.abs((y + 0.5 - cy) / (s / 2));
                if (u ** (2 / 3) + w ** (2 / 3) <= 1)
                    v = 0.33 * 255 + 0.67 * v;
            }
            const i = (y * width + x) * 3;
            px[i] = Math.max(0, Math.min(255, v + 18));
            px[i + 1] = Math.max(0, Math.min(255, v));
            px[i + 2] = Math.max(0, Math.min(255, v - 12));
        }
    }
    return sharp(px, { raw: { width, height, channels: 3 } }).jpeg({ quality: 88 }).toBuffer();
}

describe("Gemini's visible AI mark", () => {
    it("finds the sparkle on a picture with no labels at all, and calls the bill high risk", async () => {
        const risk = await judge(await tablePhoto({ mark: true }), "image/jpeg");
        expect(risk.level).toBe("high");
        expect(risk.percent).toBeGreaterThanOrEqual(85);
        expect(risk.reasons[0].text).toContain("Gemini's visible AI mark");
    });
    it("still finds it after the picture is shrunk and re-saved (a screenshot or WhatsApp copy)", async () => {
        const copy = await sharp(await tablePhoto({ mark: true })).resize({ width: 540 }).jpeg({ quality: 70 }).toBuffer();
        expect((await judge(copy, "image/jpeg")).reasons[0].text).toContain("Gemini's visible AI mark");
    });
    it("does not mistake the same photo without the mark, or a soft patch of light, for it", async () => {
        for (const data of [await tablePhoto(), await tablePhoto({ glow: true }), await tablePhoto({ seed: 99 })]) {
            const risk = await judge(data, "image/jpeg");
            expect(risk.reasons.map((r) => r.text).join(" ")).not.toContain("Gemini");
            expect(risk.level).toBe("low");
        }
    });
    it("keeps the mark decisive even when the picture has real camera details", async () => {
        const photo = await sharp(await tablePhoto({ mark: true })).withExif({ IFD0: { Make: "Apple", Model: "iPhone 15" }, IFD2: { ExposureTime: "1/60", ISOSpeedRatings: "100", DateTimeOriginal: "2026:12:08 09:12:00" } }).jpeg().toBuffer();
        expect((await judge(photo, "image/jpeg")).level).toBe("high");
    });
});
