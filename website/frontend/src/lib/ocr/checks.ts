/**
 * The gate for the hybrid OCR: a local reading is kept only if every check passes.
 * Otherwise the bill is sent to the cloud reader (when it is switched on).
 */
import type { Extraction } from "../types";

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const GSTIN_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const MIN_CONFIDENCE = 70;

/** GSTIN format plus its mod-36 check digit (same rule as the API). */
export function gstinIsValid(value: string): boolean {
  const gstin = value.trim().toUpperCase();
  if (!GSTIN_PATTERN.test(gstin)) return false;
  let total = 0;
  for (let i = 0; i < 14; i++) {
    const product = GSTIN_CHARS.indexOf(gstin.charAt(i)) * (i % 2 === 0 ? 1 : 2);
    total += Math.floor(product / 36) + (product % 36);
  }
  return GSTIN_CHARS.charAt((36 - (total % 36)) % 36) === gstin.charAt(14);
}

export const toCents = (value: string | null | undefined): number | null =>
  value === null || value === undefined || value === "" || Number.isNaN(Number(value))
    ? null
    : Math.round(Number(value) * 100);

export interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
}

export interface GateResult {
  passed: boolean;
  checks: CheckResult[];
}

export function runChecks(extraction: Extraction, confidence: number, today: string): GateResult {
  const checks: CheckResult[] = [];
  const total = toCents(extraction.total);
  checks.push({
    name: "Total found",
    ok: total !== null && total > 0,
    detail: total ? "A total amount was read." : "No total amount could be read.",
  });

  const date = extraction.bill_date;
  const oldest = new Date(new Date(today).getTime() - 400 * 86400000).toISOString().slice(0, 10);
  const dateOk = !!date && date <= today && date >= oldest;
  checks.push({
    name: "Valid date",
    ok: dateOk,
    detail: dateOk
      ? "The bill date looks right."
      : !date
        ? "No bill date could be read."
        : date > today
          ? `The date read (${date}) is in the future.`
          : `The date read (${date}) is more than 400 days old.`,
  });

  const taxes = [extraction.cgst, extraction.sgst, extraction.igst, extraction.other_charges].reduce((sum, t) => sum + (toCents(t) ?? 0), 0);
  const subtotal = toCents(extraction.subtotal);
  const itemsSum = extraction.line_items.reduce((sum, item) => sum + (toCents(item.amount) ?? 0), 0);
  const near = (a: number) => total !== null && Math.abs(a - total) <= 100; // within ₹1 for round-off
  const sumOk =
    total !== null &&
    ((subtotal !== null && near(subtotal + taxes)) ||
      (extraction.line_items.length > 0 && (near(itemsSum + taxes) || near(itemsSum))));
  checks.push({
    name: "Amounts add up",
    ok: sumOk,
    detail: sumOk ? "Items and taxes add up to the total." : "Could not confirm that items and taxes add up to the total.",
  });

  // A bill that shows a GSTIN must yield a valid one, or the reading is not trusted.
  const mentionsGstin = /GSTIN|GST\s*No/i.test(extraction.raw_text ?? "");
  if (extraction.gstin || mentionsGstin) {
    const ok = Boolean(extraction.gstin) && gstinIsValid(extraction.gstin ?? "");
    checks.push({
      name: "GSTIN valid",
      ok,
      detail: ok ? "The GSTIN check digit is correct." : "The bill shows a GSTIN that could not be read correctly.",
    });
  }

  if (extraction.cgst || extraction.sgst) {
    const ok = toCents(extraction.cgst) === toCents(extraction.sgst);
    checks.push({ name: "CGST equals SGST", ok, detail: ok ? "CGST and SGST match." : "CGST and SGST differ." });
  }

  const confident = confidence >= MIN_CONFIDENCE;
  checks.push({
    name: "Clear reading",
    ok: confident,
    detail: `Text confidence ${Math.round(confidence)}% (needs ${MIN_CONFIDENCE}%).`,
  });

  return { passed: checks.every((c) => c.ok), checks };
}
