import { gstinIsValid } from "./checks.js";
const AMOUNT = /(?<![\d.,])(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?![\d%])/g;
const GSTIN_LIKE = /(?<![A-Z0-9])[0-9OISLDQ@]{2}[A-Z0-9]{5}[0-9OISBLDQ@]{4}[A-Z0-9][0-9A-Z][Z2][0-9A-Z](?![A-Z0-9])/g;
// An item or charge line ends with an amount that has paise, e.g. "MASALA COKE   200.00".
const LINE_AMOUNT = /(\d[\d,]*\.\d{2})\s*$/;
// Tesseract also reads a bold zero as '@', 'D' or 'Q', and a one as 'L'.
const TO_DIGIT = { O: "0", D: "0", Q: "0", "@": "0", I: "1", L: "1", S: "5", B: "8", Z: "2" };
const TO_LETTER = { "0": "O", "1": "I", "5": "S", "8": "B", "2": "Z" };
/** Fixes common OCR swaps (O/D/Q/@→0, I/L→1, S/5, B/8, Z/2) by GSTIN position; kept only if the check digit then passes. */
export function findGstin(text) {
    for (const match of text.toUpperCase().matchAll(GSTIN_LIKE)) {
        const fixed = match[0]
            .split("")
            .map((c, i) => {
            if (i < 2 || (i >= 7 && i <= 10))
                return TO_DIGIT[c] ?? c;
            if (i <= 6 || i === 11)
                return TO_LETTER[c] ?? c;
            if (i === 13)
                return "Z";
            return c;
        })
            .join("");
        if (gstinIsValid(fixed))
            return fixed;
    }
    return null;
}
const MONTHS = {
    jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
// Strongest wording first. "Sub total" never counts as the total.
const TOTAL_KEYS = [
    /(grand\s*total|gross\s*amount|net\s*payable|total\s*payable|amount\s*payable|invoice\s*total|bill\s*total)/i,
    /(net\s*amount|bill\s*amount|total\s*amount|amount\s*paid|total\s*paid|amount\s*due|total\s*due|to\s*pay|net\s*total)/i,
    /\btotal\b/i,
];
const SUBTOTAL_KEY = /(sub\s*-?\s*tot[a-z]?l\b|\bsub\b(?=\s*[₹:]?\s*\d)|taxable\s*(value|amount)|net\s*value|item\s*total|total\s*before\s*tax|amount\s*before\s*tax)/i;
const CGST_KEY = /(?:\bC\.?\s*GST\b|\bCENTRAL\s*G[SE]?T\b)/i;
const SGST_KEY = /(?:\b(?:S|U|UT)\.?\s*GST\b|\bSTATE\s*G[SE]?T\b)/i;
const IGST_KEY = /\bI\.?\s*GST\b/i;
const DISCOUNT_KEY = /(discount|\bless\b|(?<!round\s*)\boff\b|coupon|promo)/i;
const NOT_ITEM = /(\btot[a-z]?l\b|\b(?:[csiu]|ut)?gst|(?:central|state)\s*g[se]?t|\btax|\bvat\b|\bcess\b|service\s*charge|round|adjust|discount|change\b|\bcash\b|\bupi\b|\bcard\b|balance|\bpaid\b|amount|\bqty\b|phone|\bmob|gstin|invoice|bill\s*(no|date|time)|\bdate\b|\btime\b|\btable\b|covers|shift)/i;
const NOT_VENDOR = /(\bgst\b|reprint|duplicate|\bcopy\b|tax\s*invoice|invoice|receipt|bill\s*(no|date|time)|gstin|\bcin\b|\bpan\b|fssai|\btel\b|phone|\bph\b|\bmob|\bfax\b|www|http|@|facebook|twitter|instagram|powered\s*by|invoicing|payments?\b|welcome|thank|\bdate\b|\btime\b|\btable\b|cashier|order\b|^\W*$)/i;
const BUSINESS = /(private\s*limited|\bpvt\b|\bltd\b|limited|\bllp\b|restaurant|canteen|\bcaf[eé]\b|hotel|\bbar\b|dhaba|kitchen|\bstores?\b|\bmart\b|enterprises?|traders?|services|solutions|travels?|airlines?|airways|publications?|hospital|pharmacy|medical|bakery|sweets|motors|petroleum|fuels?)/i;
const ADDRESS_HINT = /(\bapartments?\b|\bbldg\b|\bbuilding\b|\bfloor\b|\bflr\b|\bshop\b|\bsector\b|\broad\b|\brd\b|\bstreet\b|\bnagar\b|\bcolony\b|\bphase\b|\bplot\b|\bpin\b|\bnavi\s*mumbai\b|\bmumbai\b|\bpune\b|\bdelhi\b|\bbengaluru\b|\bbangalore\b|\bchennai\b|\bhyderabad\b|,\s*$)/i;
const LEGAL_SUFFIX = /^(private\s*limited|pvt\.?\s*ltd\.?|limited|ltd\.?|llp)$/i;
const CATEGORY_KEYWORDS = [
    ["airfare", /(indigo|air\s*india|vistara|akasa|spicejet|\bairlines?\b|boarding\s*pass|\bflight\b|\bpnr\b)/i],
    ["hotel", /(\bhotel\b|room\s*(charge|rent|tariff)|\blodge\b|\bresort\b|\binn\b|guest\s*house|check[\s-]*in|\bstay\b)/i],
    ["travel_domestic", /(\buber\b|\bola\b|rapido|\btaxi\b|\bcabs?\b|\bauto\b|railway|irctc|\bbus\b|\bmetro\b|\btoll\b|parking|petrol|diesel|\bfuel\b)/i],
    ["internet_phone", /(airtel|\bjio\b|vodafone|\bvi\b|bsnl|broadband|recharge|wi-?fi)/i],
    ["office_supplies", /(stationery|xerox|printing|print\s*out|courier|\bpens?\b|\bream\b|\btoner\b)/i],
    ["marketing_conference", /(conference|\bsummit\b|\bseminar\b|\bexpo\b|exhibition|registration\s*fee)/i],
    ["travel_meals", /(restaurant|canteen|\bcaf[eé]\b|dhaba|\bfood\b|\bmeals?\b|thali|biryani|bhojan|swiggy|zomato|kitchen|bakery|\btea\b|coffee)/i],
];
function toNumber(text) {
    return Number(text.replace(/,/g, ""));
}
const money = (n) => n.toFixed(2);
/** Drops margin noise after the last amount, e.g. "MASALA COKE 200.00 ns" → "MASALA COKE 200.00". */
function cleanLine(line) {
    const trimmed = line.replace(/\s+/g, " ").trim();
    const noise = /^(.*\d\.\d{2})(\s+[^\d\s]{1,6})+$/.exec(trimmed);
    return noise?.[1] ?? trimmed;
}
function amountsIn(line) {
    const withoutRates = line.replace(/\d+(\.\d+)?\s*%/g, " ");
    return [...withoutRates.matchAll(AMOUNT)].map((m) => toNumber(m[1] ?? "")).filter((n) => Number.isFinite(n));
}
function lastAmount(line) {
    return amountsIn(line).at(-1) ?? null;
}
function pad(n) {
    return String(n).padStart(2, "0");
}
function validDate(y, m, d) {
    if (y < 100)
        y += 2000;
    const date = new Date(y, m - 1, d);
    if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d)
        return null;
    return `${y}-${pad(m)}-${pad(d)}`;
}
/** Indian bills put the day first: 05/12/2026 is 5 December. */
export function findDate(text) {
    const iso = /\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/.exec(text);
    if (iso)
        return validDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    const numeric = /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/.exec(text);
    if (numeric)
        return validDate(Number(numeric[3]), Number(numeric[2]), Number(numeric[1]));
    const named = /\b(\d{1,2})[\s-]*([A-Za-z]{3})[A-Za-z]*[\s,-]*(\d{2,4})\b/.exec(text);
    const month = named ? MONTHS[(named[2] ?? "").toLowerCase()] : undefined;
    if (named && month)
        return validDate(Number(named[3]), month, Number(named[1]));
    return null;
}
function findCurrency(text) {
    if (/(₹|\bRs\.?|\bINR\b)/i.test(text))
        return "INR";
    if (/\bAED\b|dirham/i.test(text))
        return "AED";
    if (/€|\bEUR\b/.test(text))
        return "EUR";
    if (/£|\bGBP\b/.test(text))
        return "GBP";
    if (/\bSGD\b|S\$/.test(text))
        return "SGD";
    if (/\$|\bUSD\b/.test(text))
        return "USD";
    return "INR";
}
/** How a payment word on a bill maps to the form's "Paid by" choices. */
const PAYMENT_WORDS = [
    ["upi", /^(upi|g\s*pay|google\s*pay|phone\s*pe|paytm|bhim)/i],
    ["bank_transfer", /^(neft|imps|rtgs|bank\s*transfer|net\s*banking|online\s*transfer)/i],
    ["card", /^(card|credit\s*card|debit\s*card|visa|master\s*card|rupay|amex|american\s*express|maestro|swipe)/i],
    ["cash", /^cash\b/i],
];
function paymentFromWord(word) {
    for (const [mode, pattern] of PAYMENT_WORDS)
        if (pattern.test(word))
            return mode;
    return null;
}
export function findPaymentMode(text) {
    // 1. An explicit statement wins: "Paid by card", "Payment mode: UPI", "Tendered: Cash", "paid via NEFT".
    const stated = /\b(?:paid|payment(?:\s*mode|\s*method|\s*type)?|mode\s*of\s*payment|pay\s*mode|tender(?:ed)?(?:\s*type)?|settled)\s*(?:by|via|using|through|with|in|as)?\s*[:-]?\s*([a-z][a-z ]{1,20})/gi;
    for (const match of text.matchAll(stated)) {
        const mode = paymentFromWord(match[1].trim());
        if (mode)
            return mode;
    }
    // 2. Otherwise, the clues a bill leaves behind, strongest first.
    if (/(\bupi\b|gpay|google\s*pay|phonepe|paytm|bhim)/i.test(text))
        return "upi";
    if (/(visa|mastercard|rupay|\bamex\b|maestro|card\s*(no|number|payment|ending)|credit\s*card|debit\s*card|x{4,}\s*\d{4})/i.test(text))
        return "card";
    if (/\b(neft|imps|rtgs)\b|bank\s*transfer|net\s*banking/i.test(text))
        return "bank_transfer";
    if (/\bcash\b/i.test(text))
        return "cash";
    return null;
}
export function suggestCategory(text) {
    for (const [category, pattern] of CATEGORY_KEYWORDS)
        if (pattern.test(text))
            return category;
    return null;
}
/** The business name: an early line that reads like a name, not a phone, handle or heading. */
export function findVendor(lines) {
    let index = -1;
    let bestScore = -Infinity;
    for (const [i, raw] of lines.slice(0, 10).entries()) {
        const line = raw.trim();
        const letters = (line.match(/[A-Za-z]/g) ?? []).length;
        const digits = (line.match(/\d/g) ?? []).length;
        if (letters < 4 || digits > letters || NOT_VENDOR.test(line) || LEGAL_SUFFIX.test(line))
            continue;
        // Mostly-letter lines with few stray symbols read like names; OCR noise does not.
        const noise = (line.match(/[^A-Za-z0-9\s&.,'()/-]/g) ?? []).length;
        if (noise > 2)
            continue;
        let score = 1 - i / 10;
        if (BUSINESS.test(line))
            score += 3;
        if (ADDRESS_HINT.test(line))
            score -= 2;
        if (line === line.toUpperCase())
            score += 0.5;
        // Penalize lines starting with a stray border digit or containing multiple 1-2 letter uppercase fragments.
        if (/^\d{1,2}\s+/.test(line))
            score -= 1.5;
        if ((line.match(/\b[A-Z]{1,2}\b/g) ?? []).length >= 2)
            score -= 1.5;
        if (score > bestScore) {
            bestScore = score;
            index = i;
        }
    }
    if (index < 0)
        return null;
    let name = (lines[index] ?? "").trim();
    // Strip a stray 1-2 letter margin artifact before a multi-word business name (e.g. "La Vrindavan Veg Restaurant").
    name = name.replace(/^[A-Za-z]{1,2}\s+(?=[A-Z][a-z]{2,}\s+[A-Z])/, "");
    // "THE BOMBAY CANTEEN Bran": a capitals name followed by a short stray word from the photo margin.
    name = name.replace(/^([A-Z0-9&.,'() -]{4,}?)\s+[A-Za-z][a-z]{0,4}$/, "$1");
    const next = (lines[index + 1] ?? "").trim();
    if (LEGAL_SUFFIX.test(next))
        name = `${name} ${next}`;
    return name.replace(/\s+/g, " ").replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9.)]+$/g, "").slice(0, 120) || null;
}
function findInvoiceNumber(text) {
    const patterns = [
        /(?:invoice|inv|bill|receipt|order)\s*(?:no|number|#|id)\.?\s*[:-]?\s*((?=[A-Z_/-]*\d)[A-Z0-9][A-Z0-9/_-]{1,30})/i,
        /(?:transaction\s*(?:reference|ref|id)|txn\s*(?:id|ref)|reference\s*(?:no|id)|\butr\b)\s*(?:no)?\.?\s*[:-]?\s*((?=[A-Z_/-]*\d)[A-Z0-9][A-Z0-9/_-]{3,40})/i,
    ];
    for (const pattern of patterns) {
        const match = pattern.exec(text);
        if (match?.[1])
            return match[1];
    }
    return null;
}
/**
 * OCR sometimes reads a decimal point as a digit: "159.18" becomes "159718".
 * Offer the repaired reading too; it is only used if it makes the bill add up exactly.
 */
function chargeCandidates(line) {
    const values = [];
    const last = lastAmount(line);
    if (last !== null)
        values.push(last);
    const bare = /(\d{4,7})\s*$/.exec(line.replace(/\d+(\.\d+)?\s*%/g, " "));
    if (bare?.[1]) {
        const token = bare[1];
        values.push(Number(`${token.slice(0, -3)}.${token.slice(-2)}`));
    }
    return values;
}
/** Finds the reading of the tax and charge lines under which subtotal + charges = total: exactly if possible, else within ₹1. */
function reconcile(subtotal, total, charges) {
    if (charges.length > 12)
        return null;
    return reconcileWithin(subtotal, total, charges, 0.005) ?? reconcileWithin(subtotal, total, charges, 1);
}
function reconcileWithin(subtotal, total, charges, tolerance) {
    const pick = new Array(charges.length).fill(0);
    const search = (i, sum) => {
        if (i === charges.length)
            return Math.abs(sum - total) <= tolerance;
        for (const value of charges[i]?.candidates ?? []) {
            pick[i] = value;
            if (search(i + 1, sum + value))
                return true;
        }
        return false;
    };
    return search(0, subtotal) ? pick : null;
}
export function parseBillText(raw) {
    const text = raw.replace(/\r/g, "");
    const lines = text.split("\n").map(cleanLine).filter(Boolean);
    // Total: the strongest wording wins; among equal wording, the largest amount.
    // A repeated total (summary at the top, again under the items) counts at its last place.
    let totalIndex = -1;
    let total = null;
    for (const key of TOTAL_KEYS) {
        for (const [i, line] of lines.entries()) {
            if (!key.test(line) || SUBTOTAL_KEY.test(line))
                continue;
            const value = lastAmount(line);
            if (value !== null && value > 0 && (total === null || value >= total)) {
                total = value;
                totalIndex = i;
            }
        }
        if (total !== null)
            break;
    }
    const subtotalIndex = lines.findIndex((l) => SUBTOTAL_KEY.test(l) && lastAmount(l) !== null);
    const subtotal = subtotalIndex >= 0 ? lastAmount(lines[subtotalIndex] ?? "") : null;
    // Taxes and charges sit between the subtotal and the total.
    let cgst = null;
    let sgst = null;
    let igst = null;
    let other = null;
    if (subtotal !== null && total !== null && subtotalIndex < totalIndex) {
        const charges = [];
        for (const line of lines.slice(subtotalIndex + 1, totalIndex)) {
            const candidates = chargeCandidates(line);
            if (!candidates.length)
                continue;
            const kind = IGST_KEY.test(line) ? "igst" : CGST_KEY.test(line) ? "cgst" : SGST_KEY.test(line) ? "sgst" : "other";
            const sign = DISCOUNT_KEY.test(line) ? -1 : 1;
            charges.push({ kind, candidates: candidates.map((c) => c * sign) });
        }
        const chosen = reconcile(subtotal, total, charges) ?? charges.map((c) => c.candidates[0] ?? 0);
        for (const [i, charge] of charges.entries()) {
            const value = chosen[i] ?? 0;
            if (charge.kind === "cgst")
                cgst = (cgst ?? 0) + value;
            else if (charge.kind === "sgst")
                sgst = (sgst ?? 0) + value;
            else if (charge.kind === "igst")
                igst = (igst ?? 0) + value;
            else
                other = (other ?? 0) + value;
        }
    }
    else {
        const taxOn = (key) => {
            const line = lines.find((l) => key.test(l) && !/gstin/i.test(l));
            return line ? lastAmount(line) : null;
        };
        cgst = taxOn(CGST_KEY);
        sgst = taxOn(SGST_KEY);
        igst = taxOn(IGST_KEY);
    }
    // If the printed total line was illegible, fall back to subtotal + taxes when available.
    if (total === null && subtotal !== null && subtotal > 0) {
        const computed = subtotal + (cgst ?? 0) + (sgst ?? 0) + (igst ?? 0) + (other ?? 0);
        if (computed > 0)
            total = Number(computed.toFixed(2));
    }
    const vendor = findVendor(lines);
    // Line items: a description followed by an amount with paise at the end of the line.
    // Addresses, PIN codes and phone numbers have no paise, so they are skipped.
    const items = [];
    const itemsEnd = subtotalIndex >= 0 ? subtotalIndex : totalIndex >= 0 ? totalIndex : lines.length;
    let lastItemAt = -2;
    lines.slice(0, itemsEnd).forEach((line, i) => {
        if (line === vendor || NOT_ITEM.test(line) || !/[A-Za-z]{3,}/.test(line))
            return;
        const match = LINE_AMOUNT.exec(line);
        const amount = match ? toNumber(match[1] ?? "") : 0;
        // "Amritsari Paneer 249.00" then "Tikka Kathi Roll": a short, number-free line right under an item finishes its name.
        if (!match && lastItemAt === i - 1 && !/\d/.test(line) && line.split(" ").length <= 5) {
            const last = items[items.length - 1];
            const rest = line.replace(/^[^A-Za-z]+/, "").replace(/[^A-Za-z)]+$/, "");
            if (last && rest)
                last.description = `${last.description} ${rest}`.slice(0, 200);
            return;
        }
        if (!match || amount <= 0)
            return;
        lastItemAt = i;
        const description = line
            .slice(0, match.index)
            .replace(/[₹~|*_=]+/g, " ")
            .replace(/(\s+(?:\d[\d,]*(?:\.\d{1,2})?|x\s*\d+))+\s*$/i, "") // unit price and quantity columns
            .replace(/^[^A-Za-z0-9]+/, "") // stray marks from the paper edge: "} Jeera Rice"
            .replace(/^[a-z]\s+(?=[A-Z])/, "") // a stray letter: "i Aloo Pyaaz"
            .replace(/^\d{1,3}\s+(?=[A-Za-z])/, "") // leading quantity
            .replace(/\s+/g, " ")
            .trim();
        items.push({ description, amount: money(amount) });
    });
    const fmt = (n) => (n === null ? null : money(n));
    return {
        vendor,
        bill_date: findDate(text),
        invoice_number: findInvoiceNumber(text),
        currency: findCurrency(text),
        total: fmt(total),
        subtotal: fmt(subtotal),
        gstin: findGstin(text),
        cgst: fmt(cgst),
        sgst: fmt(sgst),
        igst: fmt(igst),
        other_charges: fmt(other),
        payment_mode: findPaymentMode(text),
        line_items: items.slice(0, 30),
        language: /[ऀ-ॿ]/.test(text) ? "hi" : /[઀-૿]/.test(text) ? "gu" : "en",
        suggested_category: suggestCategory(text),
        is_handwritten: null,
        raw_text: text.slice(0, 4000),
    };
}
