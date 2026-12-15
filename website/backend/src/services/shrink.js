/**
 * Bill photos are stored at a size that still reads clearly, not at the phone camera's full size:
 * a 4 MB photo becomes a few hundred KB, so the free 512 MB database holds years of bills instead
 * of months. The upload's own checks (fake-bill signs, blur, the Gemini mark) run on the photo as
 * it arrived, before this.
 */
import sharp from "sharp";

/** Short side up to 1600 px and long side up to 4000 px: tall till slips keep their width. */
const SHORT_SIDE = 1600;
const LONG_SIDE = 4000;
/** Photos already this small are kept exactly as they are. */
const SMALL_ENOUGH = 400 * 1024;

/** { data, mime } to store. Anything that is not a photo, or would not get smaller, is kept as it is. */
export async function shrinkPhoto(data, mime) {
    if (!["image/jpeg", "image/webp", "image/png"].includes(mime) || data.length <= SMALL_ENOUGH)
        return { data, mime };
    try {
        // rotate() turns the picture upright by its camera orientation, which is not kept after.
        const upright = sharp(data, { failOn: "none" }).rotate();
        const { width = 0, height = 0 } = await sharp(await upright.clone().toBuffer()).metadata();
        if (!width || !height)
            return { data, mime };
        const scale = Math.min(1, SHORT_SIDE / Math.min(width, height), LONG_SIDE / Math.max(width, height));
        let pipeline = upright.resize(Math.round(width * scale), Math.round(height * scale));
        // A PNG is usually a screenshot: sharp text, few colours, so it stays a PNG.
        pipeline = mime === "image/png" ? pipeline.png({ compressionLevel: 9, effort: 7 }) : pipeline.jpeg({ quality: 82, mozjpeg: true });
        const smaller = await pipeline.toBuffer();
        if (smaller.length >= data.length)
            return { data, mime };
        return { data: smaller, mime: mime === "image/png" ? "image/png" : "image/jpeg" };
    }
    catch {
        return { data, mime };
    }
}
