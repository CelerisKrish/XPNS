/** Turns raw OCR text from a bill into structured fields. Rules, not AI: it only fills what it can find. */
import type { Category, Extraction, LineItem } from "../types";
import { gstinIsValid } from "./checks";

const AMOUNT = /(?<![\d.])(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+\.\d{1,2}|\d+)(?![\d%])/g;
const GSTIN_LIKE = /(?<![A-Z0-9])[0-9OISLDQ@]{2}[A-Z0-9]{5}[0-9OISBLDQ@]{4}[A-Z0-9][0-9A-Z][Z2][0-9A-Z](?![A-Z0-9])/g;
const ITEM_AMOUNT = /(\d[\d,]*\.\d{2})\s*$/;
// Tesseract also reads a bold zero as '@', 'D' or 'Q', and a one as 'L'.
const TO_DIGIT: Record<string, string> = { O: "0", D: "0", Q: "0", "@": "0", I: "1", L: "1", S: "5", B: "8", Z: "2" };
const TO_LETTER: Record<string, string> = { "0": "O", "1": "I", "5": "S", "8": "B", "2": "Z" };

/** Fixes common OCR swaps (O/0, I/1, S/5, B/8, Z/2) by GSTIN position; kept only if the check digit then passes. */
export function findGstin(text: string): string | null {
  for (const match of text.toUpperCase().matchAll(GSTIN_LIKE)) {
    const fixed = match[0]
      .split("")
      .map((c, i) => {
        if (i < 2 || (i >= 7 && i <= 10)) return TO_DIGIT[c] ?? c;
        if (i <= 6 || i === 11) return TO_LETTER[c] ?? c;
        if (i === 13) return "Z";
        return c;
      })
      .join("");
    if (gstinIsValid(fixed)) return fixed;
  }
  return null;
}
const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

const TOTAL_KEYS = [
  /grand\s*total/i,
  /net\s*(amount|payable|total)/i,
  /(total\s*amount|amount\s*payable|bill\s*amount|amount\s*due|to\s*pay)/i,
  /\btotal\b/i,
];
const SUBTOTAL_KEY = /(sub\s*-?\s*total|taxable\s*(value|amount)|net\s*value)/i;
const SKIP_ITEM = /(total|cgst|sgst|igst|gst|tax|round|discount|change|cash|upi|card|balance|paid|amount|qty|rate|phone|mob|gstin|invoice|bill\s*no|date|time|table)/i;

const CATEGORY_KEYWORDS: [Category, RegExp][] = [
  ["airfare", /(indigo|air\s*india|vistara|akasa|spicejet|airline|boarding\s*pass|flight|pnr)/i],
  ["hotel", /(hotel|room\s*(charge|rent|tariff)|lodge|resort|\binn\b|guest\s*house|check[\s-]*in|stay)/i],
  ["travel_domestic", /(uber|ola\b|rapido|taxi|cab|auto|railway|irctc|\bbus\b|metro|toll|parking|petrol|diesel|fuel)/i],
  ["internet_phone", /(airtel|jio|vodafone|\bvi\b|bsnl|broadband|recharge|wi-?fi)/i],
  ["office_supplies", /(stationery|xerox|printing|print\s*out|courier|pen\b|paper)/i],
  ["travel_meals", /(restaurant|cafe|caf[eé]|dhaba|food|meal|thali|biryani|bhojan|swiggy|zomato|kitchen|bakery|tea|coffee)/i],
];

function toNumber(text: string): number {
  return Number(text.replace(/,/g, ""));
}

function amountsIn(line: string): number[] {
  return [...line.matchAll(AMOUNT)].map((m) => toNumber(m[1] ?? "")).filter((n) => Number.isFinite(n));
}

function lastAmount(line: string): string | null {
  const amounts = amountsIn(line);
  const last = amounts.at(-1);
  return last === undefined ? null : last.toFixed(2);
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function validDate(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Indian bills put the day first: 05/12/2026 is 5 December. */
export function findDate(text: string): string | null {
  const iso = /\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/.exec(text);
  if (iso) return validDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const numeric = /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/.exec(text);
  if (numeric) return validDate(Number(numeric[3]), Number(numeric[2]), Number(numeric[1]));
  const named = /\b(\d{1,2})[\s-]*([A-Za-z]{3})[A-Za-z]*[\s,-]*(\d{2,4})\b/.exec(text);
  const month = named ? MONTHS[(named[2] ?? "").toLowerCase()] : undefined;
  if (named && month) return validDate(Number(named[3]), month, Number(named[1]));
  return null;
}

function findCurrency(text: string): string {
  if (/(₹|\bRs\.?|\bINR\b)/i.test(text)) return "INR";
  if (/\bAED\b|dirham/i.test(text)) return "AED";
  if (/€|\bEUR\b/.test(text)) return "EUR";
  if (/£|\bGBP\b/.test(text)) return "GBP";
  if (/\bSGD\b|S\$/.test(text)) return "SGD";
  if (/\$|\bUSD\b/.test(text)) return "USD";
  return "INR";
}

function findPaymentMode(text: string): string | null {
  if (/(upi|gpay|google\s*pay|phonepe|paytm|bhim)/i.test(text)) return "upi";
  if (/(visa|mastercard|rupay|card\s*(no|payment)|credit\s*card|debit\s*card)/i.test(text)) return "card";
  if (/\bcash\b/i.test(text)) return "cash";
  return null;
}

export function suggestCategory(text: string): Category | null {
  for (const [category, pattern] of CATEGORY_KEYWORDS) if (pattern.test(text)) return category;
  return null;
}

function taxAmount(lines: string[], key: RegExp): string | null {
  for (const line of lines) {
    if (key.test(line)) {
      const withoutRates = line.replace(/\d+(\.\d+)?\s*%/g, " ");
      const value = lastAmount(withoutRates);
      if (value) return value;
    }
  }
  return null;
}

export function parseBillText(raw: string): Extraction {
  const text = raw.replace(/\r/g, "");
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);

  let total: string | null = null;
  for (const key of TOTAL_KEYS) {
    const matches = lines.filter((l) => key.test(l) && !SUBTOTAL_KEY.test(l));
    const amounts = matches.map(lastAmount).filter((a): a is string => a !== null);
    if (amounts.length) {
      total = amounts.reduce((a, b) => (Number(b) > Number(a) ? b : a));
      break;
    }
  }

  const subtotalLine = lines.find((l) => SUBTOTAL_KEY.test(l));
  const vendor =
    lines.find((l) => /[A-Za-z]{3,}/.test(l) && !/(tax\s*invoice|gstin|invoice|bill|receipt|phone|mob|www|@|^date)/i.test(l)) ??
    null;
  const invoice = /(?:invoice|inv|bill|receipt)\s*(?:no|number|#)\.?\s*[:-]?\s*([A-Z0-9][A-Z0-9/-]{1,30})/i.exec(text);

  // Line items: a description followed by an amount with paise at the end of the line.
  // Addresses, PIN codes and phone numbers have no paise, so they are skipped.
  const items: LineItem[] = [];
  for (const line of lines) {
    if (line === vendor || SKIP_ITEM.test(line) || !/[A-Za-z]{3,}/.test(line)) continue;
    const match = ITEM_AMOUNT.exec(line);
    const amount = match ? toNumber(match[1] ?? "") : 0;
    if (!match || amount <= 0) continue;
    const description = line
      .slice(0, match.index)
      .replace(/[₹~|*_=]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    items.push({ description, amount: amount.toFixed(2) });
  }

  return {
    vendor: vendor ? vendor.replace(/\s+/g, " ").slice(0, 120) : null,
    bill_date: findDate(text),
    invoice_number: invoice?.[1] ?? null,
    currency: findCurrency(text),
    total,
    subtotal: subtotalLine ? lastAmount(subtotalLine) : null,
    gstin: findGstin(text),
    cgst: taxAmount(lines, /\bC\.?\s*GST\b/i),
    sgst: taxAmount(lines, /\b(S|U)\.?\s*GST\b/i),
    igst: taxAmount(lines, /\bI\.?\s*GST\b/i),
    payment_mode: findPaymentMode(text),
    line_items: items.slice(0, 30),
    language: /[ऀ-ॿ]/.test(text) ? "hi" : /[઀-૿]/.test(text) ? "gu" : "en",
    suggested_category: suggestCategory(text),
    is_handwritten: null,
    raw_text: text.slice(0, 4000),
  };
}
