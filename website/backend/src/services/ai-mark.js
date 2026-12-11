/**
 * Finds the visible mark Google Gemini draws on the pictures it makes: a light four-pointed
 * sparkle near the bottom-right corner, blended semi-transparently over the picture. Unlike file
 * labels, it survives screenshots and re-saving, because it is part of the picture itself.
 *
 * Method: the bottom-right corner is searched at many sizes for the sparkle's exact shape, an
 * astroid (|x|^(2/3) + |y|^(2/3) <= 1: four sharp points, curved-in sides), lighter than the
 * gaps between its points. Each quarter of the star is matched on its own (normalized
 * cross-correlation), and three of the four must match: the bill's own paper edge touching one
 * point does not hide the mark, and a bright blob, a letter or a shadow does not pass for one.
 */
import sharp from "sharp";

/** Largest side the picture is scaled to before searching (keeps the search fast). */
const WORK = 768;
/** How far the comparison ring reaches out (in astroid units; 1 is the star's edge). */
const RING_FROM = 1.18;
const RING_TO = 1.6;
/**
 * What a Gemini sparkle physically is, before its shape is scored: points clearly brighter than
 * the gaps between them, and a light overlay of about a third white, even across the points.
 * Only spots like that compete in the search.
 */
const LIMITS = { pointed: 0.3, crisp: 0.7, lift: 6, alphaMin: 0.18, alphaMax: 0.5, alphaRatio: 1.5 };
const plausible = (m) => m.pointed >= LIMITS.pointed
    // Laid on with a sharp outline, unlike a patch of light that fades out.
    && m.crisp >= LIMITS.crisp
    && m.lift >= LIMITS.lift
    && m.alpha >= LIMITS.alphaMin && m.alpha <= LIMITS.alphaMax
    && m.alphaRatio <= LIMITS.alphaRatio;

const shapes = new Map();
/** Pixel offsets of the star and of the ring around it, per quarter, for a star `s` pixels wide. */
function shape(s) {
    const cached = shapes.get(s);
    if (cached)
        return cached;
    const pad = Math.ceil(s * 0.52);
    const w = s + 2 * pad;
    const half = s / 2;
    const quarters = Array.from({ length: 4 }, () => ({ inside: [], outside: [], core: [], innerEdge: [], outerEdge: [], far: [], axis: [], diagonal: [], arms: [], gaps: [] }));
    for (let y = 0; y < w; y++) {
        for (let x = 0; x < w; x++) {
            const dx = x + 0.5 - w / 2;
            const dy = y + 0.5 - w / 2;
            const r = Math.abs(dx / half) ** (2 / 3) + Math.abs(dy / half) ** (2 / 3);
            const q = quarters[(dx < 0 ? 0 : 1) + (dy < 0 ? 0 : 2)];
            // A thin band at the edge belongs to neither, so slight blur or misplacement is forgiven.
            const k = y * w + x;
            if (r <= 0.82)
                q.inside.push(k);
            else if (r >= RING_FROM && r <= RING_TO)
                q.outside.push(k);
            // Bands for edge sharpness: just inside and just outside the outline, and well away.
            if (r <= 0.5)
                q.core.push(k);
            else if (r >= 0.62 && r <= 0.82)
                q.innerEdge.push(k);
            // At the same distance from the centre, a star is bright toward its points and dark
            // between them; a round patch of light is the same all the way round.
            const rho = Math.hypot(dx, dy) / half;
            // Points against the gaps between them, at the same distance from the centre.
            if (r <= 0.82 && rho >= 0.4)
                q.arms.push(k);
            else if (r >= 1.18 && rho <= 1.05)
                q.gaps.push(k);
            if (rho >= 0.5 && rho <= 0.85) {
                const angle = Math.atan2(Math.abs(dy), Math.abs(dx)) * (180 / Math.PI);
                if (angle <= 12 || angle >= 78)
                    q.axis.push(k);
                else if (Math.abs(angle - 45) <= 20)
                    q.diagonal.push(k);
            }
            if (r >= 1.18 && r <= 1.32)
                q.outerEdge.push(k);
            else if (r >= 1.45 && r <= RING_TO)
                q.far.push(k);
        }
    }
    const made = { w, quarters };
    shapes.set(s, made);
    return made;
}

/** One quarter: correlation with the star (-1..1) and how much lighter the star is. */
/** Correlation of a two-valued pattern (a bright set against a dark set) with the picture. */
function twoValued(grey, width, base, w, bright, dark) {
    let s1 = 0;
    let q1 = 0;
    for (const k of bright) {
        const p = grey[base + Math.floor(k / w) * width + (k % w)];
        s1 += p;
        q1 += p * p;
    }
    let s0 = 0;
    let q0 = 0;
    for (const k of dark) {
        const p = grey[base + Math.floor(k / w) * width + (k % w)];
        s0 += p;
        q0 += p * p;
    }
    const n1 = bright.length;
    const n0 = dark.length;
    const n = n1 + n0;
    if (!n1 || !n0)
        return 0;
    const avg = (s1 + s0) / n;
    const variance = (q1 + q0) / n - avg * avg;
    if (variance < 2)
        return 0;
    return ((s1 / n1 - s0 / n0) * Math.sqrt(n1 * n0)) / (n * Math.sqrt(variance));
}

function quarterMatch(grey, width, base, w, { inside, outside, core, innerEdge, outerEdge, far, axis, diagonal, arms, gaps }) {
    const armNcc = twoValued(grey, width, base, w, arms, gaps);
    const mean = (list) => {
        let sum = 0;
        for (const k of list)
            sum += grey[base + Math.floor(k / w) * width + (k % w)];
        return list.length ? sum / list.length : 0;
    };
    // A mark laid over the picture has a crisp outline: nearly all of its lift happens across the
    // outline. A patch of light fades out, so little of it does.
    const across = mean(innerEdge) - mean(outerEdge);
    const overall = mean(core) - mean(far);
    const crisp = overall > 1 ? across / overall : 0;
    // Only meaningful where the star really stands out; kept within -1..1.
    const pointed = overall >= 6 ? Math.max(-1, Math.min(1, (mean(axis) - mean(diagonal)) / overall)) : 0;
    let sumIn = 0;
    let sqIn = 0;
    for (const k of inside) {
        const p = grey[base + Math.floor(k / w) * width + (k % w)];
        sumIn += p;
        sqIn += p * p;
    }
    let sumOut = 0;
    let sqOut = 0;
    for (const k of outside) {
        const p = grey[base + Math.floor(k / w) * width + (k % w)];
        sumOut += p;
        sqOut += p * p;
    }
    const n1 = inside.length;
    const n0 = outside.length;
    const n = n1 + n0;
    const avg = (sumIn + sumOut) / n;
    const variance = (sqIn + sqOut) / n - avg * avg;
    const lift = sumIn / n1 - sumOut / n0;
    const out = sumOut / n0;
    // How opaque a white overlay would have to be to lift the ring's brightness to the star's.
    const alpha = out < 250 ? lift / (255 - out) : 0;
    // How even the star is inside, relative to how much it stands out.
    const spread = Math.sqrt(Math.max(0, sqIn / n1 - (sumIn / n1) ** 2));
    if (variance < 2)
        return { ncc: 0, outline: 0, armNcc, lift, alpha, spread, crisp, pointed };
    // NCC with a two-valued template: (difference of means) * sqrt(n1 n0) / (n * sigma).
    const outline = (lift * Math.sqrt(n1 * n0)) / (n * Math.sqrt(variance));
    // Both must hold: the star's outline, and points brighter than the gaps between them.
    return { ncc: Math.min(outline, armNcc), outline, armNcc, lift, alpha, spread, crisp, pointed };
}

/** The star at (x0, y0): the third-best quarter decides, so three of four must match. */
function match(grey, width, x0, y0, s) {
    const { w, quarters } = shape(s);
    const base = y0 * width + x0;
    const each = quarters.map((q) => quarterMatch(grey, width, base, w, q)).sort((a, b) => b.ncc - a.ncc);
    const top = each.slice(0, 3);
    const alphas = top.map((q) => q.alpha);
    return {
        ncc: each[2].ncc,
        lift: Math.min(...top.map((q) => q.lift)),
        // One overlay strength across the matching quarters (max/min ratio), and its level.
        alpha: alphas.reduce((a, b) => a + b, 0) / 3,
        alphaRatio: Math.max(...alphas) / Math.max(1e-6, Math.min(...alphas)),
        evenness: Math.max(...top.map((q) => q.spread)) / Math.max(1, Math.min(...top.map((q) => q.lift))),
        crisp: top.map((q) => q.crisp).sort((a, b) => a - b)[1],
        pointed: top.map((q) => q.pointed).sort((a, b) => a - b)[1],
    };
}

/**
 * Looks for the Gemini sparkle. Returns the best match { ncc, lift, size, x, y } (size and place
 * in the searched picture, at most 768 px on its longer side), or null if it cannot be read.
 */
export async function findGeminiMark(data) {
    let grey;
    let info;
    try {
        ({ data: grey, info } = await sharp(data).rotate().resize({ width: WORK, height: WORK, fit: "inside", withoutEnlargement: true }).greyscale().raw().toBuffer({ resolveWithObject: true }));
    }
    catch {
        return null;
    }
    const { width, height } = info;
    const short = Math.min(width, height);
    let best = { score: -9, ncc: 0, pointed: 0, lift: 0, alphaRatio: 0, size: 0, x: 0, y: 0, right: 0, bottom: 0 };
    for (let s = Math.max(10, Math.round(short * 0.025)); s <= Math.round(short * 0.13); s = Math.max(s + 1, Math.round(s * 1.08))) {
        const { w } = shape(s);
        const pad = (w - s) / 2;
        // Gemini places the mark on the corner's diagonal: as far from the right edge as from the
        // bottom. Only spots near that diagonal are tried; a little slack allows for cropping.
        const slack = Math.max(2, Math.round(s * 0.15));
        const step = Math.max(1, Math.round(s / 10));
        const at = (right, bottom) => {
            const x = Math.round(width - right - s - pad);
            const y = Math.round(height - bottom - s - pad);
            if (x < 0 || y < 0 || x + w > width || y + w > height)
                return null;
            const m = match(grey, width, x, y, s);
            return { ...m, score: plausible(m) ? m.ncc : -1, x, y, right, bottom };
        };
        const candidates = [];
        for (let margin = Math.round(s * 0.3); margin <= Math.round(s * 3); margin += step) {
            for (let d = -slack; d <= slack; d += step) {
                const m = at(margin + d, margin);
                if (m && m.score > 0)
                    candidates.push(m);
            }
        }
        if (!candidates.length)
            continue;
        // The match peak is only a pixel or two wide: refine around the best few spots.
        candidates.sort((a, b) => b.score - a.score);
        let local = candidates[0];
        for (const c of candidates.slice(0, 3)) {
            for (let r = c.right - step; r <= c.right + step; r++) {
                for (let b = c.bottom - step; b <= c.bottom + step; b++) {
                    if (Math.abs(r - b) > slack)
                        continue;
                    const m = at(r, b);
                    if (m && m.score > local.score)
                        local = m;
                }
            }
        }
        if (local.score > best.score)
            best = { ...local, size: s };
    }
    return best;
}

/** Present when the best plausible spot also has the star's shape, calibrated on real bills. */
export const MARK_NCC = 0.45;
export const hasGeminiMark = (found) => Boolean(found && plausible(found) && found.ncc >= MARK_NCC);
