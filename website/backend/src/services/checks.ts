/** Checks on bill data. The same GSTIN rule runs in the browser's OCR gate. */

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const GSTIN_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Format plus the official mod-36 check digit. */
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

export function normaliseVendor(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function taxWarnings(gstin: string, cgst: number | null, sgst: number | null, igst: number | null): string[] {
  const warnings: string[] = [];
  if (gstin && !gstinIsValid(gstin)) warnings.push("The GSTIN does not pass its check digit. Please compare it with the bill.");
  if (cgst !== null && sgst !== null && cgst !== sgst) warnings.push("CGST and SGST are usually equal. Please check both amounts.");
  if (igst && (cgst || sgst)) warnings.push("A bill normally has either IGST or CGST + SGST, not both.");
  return warnings;
}
