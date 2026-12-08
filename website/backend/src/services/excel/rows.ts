/**
 * Combining bills into the form's rows. The template's monthly sheets have a fixed number of
 * bill rows (16 in the 2026 form). Bills are combined to fit:
 *
 * 1. same date + category + vendor  ->  "Lunch + Dinner (2 bills)"
 * 2. if still too many: same date + category (vendor shown as "Various")
 * 3. if still too many: same category for the whole month
 *
 * Totals never change, and every individual bill is kept in the JSON export.
 */
import { CATEGORY_HEADERS, categoryIndex, type Category } from "../../categories.js";
import { normaliseVendor } from "../checks.js";

export interface BillLine {
  billDate: string;
  paidTo: string;
  projectClient: string;
  description: string;
  category: Category;
  amountPaise: number;
  billAvailable: boolean;
  submittedAt: string | null;
}

export interface FormRow {
  billDate: string;
  paidTo: string;
  projectClient: string;
  description: string;
  category: Category;
  amountPaise: number;
  billAvailable: "Yes" | "No";
  billCount: number;
}

export class CapacityError extends Error {}

const unique = (values: string[]) => [...new Set(values.map((v) => v.trim()).filter(Boolean))];

function group(lines: readonly BillLine[], level: 1 | 2 | 3): FormRow[] {
  const sorted = [...lines].sort(
    (a, b) =>
      a.billDate.localeCompare(b.billDate) ||
      categoryIndex(a.category) - categoryIndex(b.category) ||
      a.paidTo.toLowerCase().localeCompare(b.paidTo.toLowerCase()),
  );
  const groups = new Map<string, BillLine[]>();
  for (const line of sorted) {
    const key =
      level === 1
        ? `${line.billDate}|${line.category}|${normaliseVendor(line.paidTo)}`
        : level === 2
          ? `${line.billDate}|${line.category}`
          : line.category;
    const members = groups.get(key);
    if (members) members.push(line);
    else groups.set(key, [line]);
  }

  const rows: FormRow[] = [];
  for (const members of groups.values()) {
    const first = members[0];
    if (!first) continue;
    const vendors = unique(members.map((m) => m.paidTo));
    const descriptions = unique(members.map((m) => m.description));
    const count = members.length;
    const missing = members.filter((m) => !m.billAvailable).length;
    let description = descriptions.length ? descriptions.join(" + ") : CATEGORY_HEADERS[first.category];
    if (count > 1) description = `${description} (${count} bills)`;
    if (missing && count > 1) description = `${description}; ${missing} without bill`;
    rows.push({
      billDate: members.reduce((latest, m) => (m.billDate > latest ? m.billDate : latest), first.billDate),
      paidTo: vendors.length === 1 ? (vendors[0] ?? "") : `Various (${vendors.length} vendors)`,
      projectClient: unique(members.map((m) => m.projectClient)).join("; "),
      description: description.slice(0, 250),
      category: first.category,
      amountPaise: members.reduce((sum, m) => sum + m.amountPaise, 0),
      billAvailable: missing ? "No" : "Yes",
      billCount: count,
    });
  }
  return rows.sort((a, b) => a.billDate.localeCompare(b.billDate) || categoryIndex(a.category) - categoryIndex(b.category));
}

/** The rows to write, and the combining level used (1 = normal). */
export function rowsForMonth(lines: readonly BillLine[], capacity: number): { rows: FormRow[]; level: 1 | 2 | 3 } {
  let rows: FormRow[] = [];
  for (const level of [1, 2, 3] as const) {
    rows = group(lines, level);
    if (rows.length <= capacity) return { rows, level };
  }
  throw new CapacityError(`${rows.length} rows needed but the sheet holds ${capacity}.`);
}

/** Rows a month needs with normal combining (used for the 16-row warning). */
export function countRows(lines: readonly BillLine[]): number {
  return group(lines, 1).length;
}
