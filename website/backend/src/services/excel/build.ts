/** Fills the company's reimbursement workbook: one per employee per year. */
import fs from "node:fs/promises";

import { CATEGORIES, CATEGORY_HEADERS, type Category } from "../../categories.js";
import { MONTH_ABBR, MONTH_NAME, daysInMonth } from "../../lib/dates.js";
import { CapacityError, rowsForMonth, type BillLine } from "./rows.js";
import { cellRef, dateSerial, type Sheet, Workbook } from "./xlsx.js";

export class TemplateError extends Error {}

export interface EmployeeHeader {
  fullName: string;
  designation: string;
  reportingManager: string;
}

export interface SheetLayout {
  headerRow: number;
  firstRow: number;
  lastRow: number;
  dateCol: number;
  paidToCol: number;
  projectCol: number;
  descriptionCol: number;
  billsCol: number | null;
  categoryCols: Record<Category, number>;
  totalCol: number;
  advanceRef: string | null;
}

const MONTH_PREFIX = new Map(MONTH_ABBR.map((m, i) => [m.toLowerCase(), i + 1]));
const SHEET_NAME = /^([A-Za-z]+)\s+(\d{4})$/;

const norm = (value: string | number | null | undefined): string =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

export function detectLayout(sheet: Sheet): SheetLayout {
  const cells = [...sheet.cells(1, 400)];
  const header = cells.find((c) => c.col === 1 && c.row <= 30 && norm(c.value) === "date");
  if (!header) throw new TemplateError(`Sheet '${sheet.name}' has no 'Date' header in column A.`);
  const headerRow = header.row;

  const columns = new Map<string, number>();
  for (const c of cells) if (c.row === headerRow && c.value !== null) columns.set(norm(c.value), c.col);
  const need = (label: string): number => {
    const col = columns.get(label);
    if (col === undefined) throw new TemplateError(`Sheet '${sheet.name}' is missing the '${label}' column.`);
    return col;
  };

  const categoryCols = Object.fromEntries(CATEGORIES.map((c) => [c, need(norm(CATEGORY_HEADERS[c]))])) as Record<Category, number>;
  const totalCol = need("total");

  // Bill rows run until the totals row: the first row with a SUBTOTAL formula under "Hotel".
  const totalsRow = cells
    .filter((c) => c.col === categoryCols.hotel && c.row > headerRow && /SUBTOTAL/i.test(c.formula ?? ""))
    .map((c) => c.row)
    .sort((a, b) => a - b)[0];
  if (totalsRow === undefined || totalsRow <= headerRow + 1) throw new TemplateError(`Sheet '${sheet.name}' has no totals row.`);

  const advanceLabel = cells.find((c) => c.row > totalsRow && c.row <= totalsRow + 10 && norm(c.value).includes("less cash advance"));

  return {
    headerRow,
    firstRow: headerRow + 1,
    lastRow: totalsRow - 1,
    dateCol: need("date"),
    paidToCol: need("paid to"),
    projectCol: need("project / client name"),
    descriptionCol: need("description"),
    billsCol: columns.get("bills available") ?? null,
    categoryCols,
    totalCol,
    advanceRef: advanceLabel ? cellRef(totalCol, advanceLabel.row) : null,
  };
}

function labelCell(sheet: Sheet, prefix: string) {
  return [...sheet.cells(1, 6)].find((c) => typeof c.value === "string" && norm(c.value).startsWith(prefix));
}

/** The first cell to the right of a label (after its merged range, if any). */
function valueRefAfter(sheet: Sheet, label: { col: number; row: number }): string {
  let endCol = label.col;
  for (const r of sheet.mergedRanges()) {
    if (label.row >= r.minRow && label.row <= r.maxRow && label.col >= r.minCol && label.col <= r.maxCol) endCol = r.maxCol;
  }
  return cellRef(endCol + 1, label.row);
}

function writeDate(sheet: Sheet, ref: string, iso: string | null): void {
  if (iso === null) sheet.write(ref, null);
  else if (sheet.isDateStyled(ref)) sheet.write(ref, dateSerial(iso));
  else {
    const [y, m, d] = iso.split("-");
    sheet.write(ref, `${d ?? ""}-${MONTH_ABBR[Number(m) - 1] ?? ""}-${y ?? ""}`);
  }
}

function fillHeader(sheet: Sheet, header: EmployeeHeader, period: string, submitted: string | null): void {
  for (const [prefix, value] of [
    ["employee", header.fullName],
    ["designation", header.designation],
    ["reporting manager", header.reportingManager],
  ] as const) {
    const label = labelCell(sheet, prefix);
    if (label && typeof label.value === "string") {
      const base = label.value.split(":")[0] ?? label.value;
      sheet.write(label.ref, `${base}:  ${value}`);
    }
  }
  const periodLabel = labelCell(sheet, "report period");
  if (periodLabel) sheet.write(valueRefAfter(sheet, periodLabel), period);
  const submittedLabel = labelCell(sheet, "date submitted");
  if (submittedLabel) writeDate(sheet, valueRefAfter(sheet, submittedLabel), submitted);
}

function monthSheets(book: Workbook): Map<number, Sheet> {
  const sheets = new Map<number, Sheet>();
  for (const sheet of book.sheets) {
    const match = SHEET_NAME.exec(sheet.name.trim());
    const month = match ? MONTH_PREFIX.get((match[1] ?? "").toLowerCase().slice(0, 3)) : undefined;
    if (month) sheets.set(month, sheet);
  }
  if (sheets.size !== 12) throw new TemplateError(`Expected 12 monthly sheets, found ${sheets.size}.`);
  return sheets;
}

/** Renames 'Jan 2026'-style sheets to the export year and moves stored dates with them. */
async function retargetYear(book: Workbook, sheets: Map<number, Sheet>, year: number): Promise<void> {
  const first = sheets.get(1);
  const templateYear = Number(SHEET_NAME.exec(first?.name.trim() ?? "")?.[2]);
  if (!templateYear || templateYear === year) return;
  for (const sheet of sheets.values()) {
    await book.renameSheet(sheet.name, sheet.name.replace(String(templateYear), String(year)));
  }
  for (const sheet of book.sheets) sheet.shiftDateYears(templateYear, year);
}

export interface ExportResult {
  content: Buffer;
  warnings: string[];
}

export async function buildWorkbook(
  templatePath: string,
  year: number,
  header: EmployeeHeader,
  lines: readonly BillLine[],
  advancesByMonth: Map<number, number>,
): Promise<ExportResult> {
  let data: Buffer;
  try {
    data = await fs.readFile(templatePath);
  } catch {
    throw new TemplateError("The reimbursement template is missing on the server (backend/templates).");
  }
  const book = await Workbook.load(data);
  const sheets = monthSheets(book);
  await retargetYear(book, sheets, year);

  const byMonth = new Map<number, BillLine[]>();
  for (const line of lines) {
    if (Number(line.billDate.slice(0, 4)) !== year) continue;
    const month = Number(line.billDate.slice(5, 7));
    byMonth.set(month, [...(byMonth.get(month) ?? []), line]);
  }

  const warnings: string[] = [];
  let latestSubmission: string | null = null;
  for (const [month, sheet] of sheets) {
    const layout = detectLayout(sheet);
    const monthLines = byMonth.get(month) ?? [];
    const capacity = layout.lastRow - layout.firstRow + 1;
    const { rows, level } = rowsForMonth(monthLines, capacity);
    if (level > 1) {
      warnings.push(
        `${MONTH_NAME[month - 1] ?? ""}: more than ${capacity} rows, so bills were combined ` +
          (level === 2 ? "by date and category." : "by category for the whole month."),
      );
    }

    const writable = [
      layout.dateCol,
      layout.paidToCol,
      layout.projectCol,
      layout.descriptionCol,
      ...(layout.billsCol ? [layout.billsCol] : []),
      ...Object.values(layout.categoryCols),
    ];
    for (let r = layout.firstRow; r <= layout.lastRow; r++) {
      for (const c of writable) if (sheet.read(cellRef(c, r)).value !== null) sheet.write(cellRef(c, r), null);
    }

    rows.forEach((row, offset) => {
      const r = layout.firstRow + offset;
      writeDate(sheet, cellRef(layout.dateCol, r), row.billDate);
      sheet.write(cellRef(layout.paidToCol, r), row.paidTo);
      sheet.write(cellRef(layout.projectCol, r), row.projectClient || null);
      sheet.write(cellRef(layout.descriptionCol, r), row.description);
      if (layout.billsCol) sheet.write(cellRef(layout.billsCol, r), row.billAvailable);
      sheet.write(cellRef(layout.categoryCols[row.category], r), row.amountPaise / 100);
    });

    const written = rows.reduce((sum, row) => sum + row.amountPaise, 0);
    const expected = monthLines.reduce((sum, line) => sum + line.amountPaise, 0);
    if (written !== expected) throw new CapacityError(`${MONTH_NAME[month - 1] ?? ""} total mismatch.`);

    const advance = advancesByMonth.get(month) ?? 0;
    if (layout.advanceRef) sheet.write(layout.advanceRef, advance ? advance / 100 : null);

    const submitted = monthLines
      .map((l) => l.submittedAt?.slice(0, 10) ?? null)
      .filter((d): d is string => d !== null)
      .sort()
      .at(-1);
    if (submitted && (latestSubmission === null || submitted > latestSubmission)) latestSubmission = submitted;
    const abbr = MONTH_ABBR[month - 1] ?? "";
    fillHeader(sheet, header, `1-${abbr}-${year} to ${daysInMonth(year, month)}-${abbr}-${year}`, submitted ?? null);
    sheet.clearCachedFormulaValues();
  }

  for (const sheet of book.sheets) {
    if ([...sheets.values()].includes(sheet) || !sheet.name.trim().toLowerCase().startsWith("consolidated")) continue;
    fillHeader(sheet, header, `1-Jan-${year} to 31-Dec-${year}`, latestSubmission);
    sheet.clearCachedFormulaValues();
  }

  return { content: await book.toBuffer(), warnings };
}

export { CapacityError };
