"""Fills the company's reimbursement workbook (one per employee per year).

The template is used as-is: rows are never added and formulas are never touched. Each monthly
sheet has a fixed number of bill rows (16 in the 2026 form). Bills are combined to fit:

1. same date + category + vendor  ->  "Lunch + Dinner (2 bills)"
2. if still too many: same date + category (vendor shown as "Various")
3. if still too many: same category for the month

Every individual bill is always kept in the JSON export.
"""

import calendar
import io
import re
from collections import OrderedDict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

from openpyxl import load_workbook
from openpyxl.cell.cell import Cell
from openpyxl.workbook.workbook import Workbook
from openpyxl.worksheet.worksheet import Worksheet

from app.categories import CATEGORY_HEADERS, Category
from app.services.checks import normalise_vendor

_MONTH_PREFIX = {name.lower()[:3]: i for i, name in enumerate(calendar.month_abbr) if name}
_SHEET_NAME = re.compile(r"^([A-Za-z]+)\s+(\d{4})$")


class TemplateError(Exception):
    """The template does not have the layout XPNS expects."""


class CapacityError(Exception):
    """A month has more distinct rows than the sheet can hold, even after combining."""


@dataclass(frozen=True)
class BillLine:
    """One approved expense, already converted to INR."""

    bill_date: date
    paid_to: str
    project_client: str
    description: str
    category: Category
    amount_inr: Decimal
    bill_available: bool
    submitted_at: datetime | None


@dataclass
class FormRow:
    bill_date: date
    paid_to: str
    project_client: str
    description: str
    category: Category
    amount_inr: Decimal
    bill_available: str
    bill_count: int


@dataclass
class EmployeeHeader:
    full_name: str
    designation: str
    reporting_manager: str


@dataclass
class SheetLayout:
    header_row: int
    first_row: int
    last_row: int
    date_col: int
    paid_to_col: int
    project_col: int
    description_col: int
    bills_col: int | None
    category_cols: dict[Category, int]
    total_col: int
    advance_cell: tuple[int, int] | None

    @property
    def capacity(self) -> int:
        return self.last_row - self.first_row + 1


@dataclass
class ExportResult:
    content: bytes
    warnings: list[str] = field(default_factory=list)


# ---------- combining bills into form rows ----------


def _group(lines: Sequence[BillLine], level: int) -> list[FormRow]:
    groups: OrderedDict[tuple[object, ...], list[BillLine]] = OrderedDict()
    for line in sorted(lines, key=lambda b: (b.bill_date, list(Category).index(b.category), b.paid_to.lower())):
        if level == 1:
            key: tuple[object, ...] = (line.bill_date, line.category, normalise_vendor(line.paid_to))
        elif level == 2:
            key = (line.bill_date, line.category)
        else:
            key = (line.category,)
        groups.setdefault(key, []).append(line)

    rows: list[FormRow] = []
    for members in groups.values():
        vendors = list(OrderedDict.fromkeys(m.paid_to.strip() for m in members))
        projects = list(OrderedDict.fromkeys(m.project_client.strip() for m in members if m.project_client.strip()))
        descriptions = list(OrderedDict.fromkeys(m.description.strip() for m in members if m.description.strip()))
        count = len(members)
        missing = sum(1 for m in members if not m.bill_available)

        description = " + ".join(descriptions) if descriptions else CATEGORY_HEADERS[members[0].category]
        if count > 1:
            description = f"{description} ({count} bills)"
        if missing and count > 1:
            description = f"{description}; {missing} without bill"
        rows.append(
            FormRow(
                bill_date=max(m.bill_date for m in members),
                paid_to=vendors[0] if len(vendors) == 1 else f"Various ({len(vendors)} vendors)",
                project_client="; ".join(projects),
                description=description[:250],
                category=members[0].category,
                amount_inr=sum((m.amount_inr for m in members), Decimal("0")),
                bill_available="No" if missing else "Yes",
                bill_count=count,
            )
        )
    rows.sort(key=lambda r: (r.bill_date, list(Category).index(r.category)))
    return rows


def rows_for_month(lines: Sequence[BillLine], capacity: int) -> tuple[list[FormRow], int]:
    """Returns the rows to write and the combining level used (1 = normal)."""
    for level in (1, 2, 3):
        rows = _group(lines, level)
        if len(rows) <= capacity:
            return rows, level
    raise CapacityError(f"{len(rows)} rows needed but the sheet holds {capacity}.")


def count_rows(lines: Sequence[BillLine]) -> int:
    """How many rows a month needs with normal combining (used for the 16-row warning)."""
    return len(_group(lines, 1))


# ---------- reading the template layout ----------


def _norm(value: object) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip().lower()


def detect_layout(ws: Worksheet) -> SheetLayout:
    header_row = None
    for row in ws.iter_rows(min_row=1, max_row=30):
        if _norm(row[0].value) == "date":
            header_row = row[0].row
            break
    if header_row is None:
        raise TemplateError(f"Sheet '{ws.title}' has no 'Date' header in column A.")

    columns: dict[str, int] = {}
    for cell in ws[header_row]:
        if cell.value is not None:
            columns[_norm(cell.value)] = cell.column

    def need(label: str) -> int:
        if label not in columns:
            raise TemplateError(f"Sheet '{ws.title}' is missing the '{label}' column.")
        return columns[label]

    category_cols = {cat: need(_norm(header)) for cat, header in CATEGORY_HEADERS.items()}
    total_col = need("total")

    # Bill rows run until the totals row (the first row with a SUBTOTAL formula).
    last_row = None
    for r in range(header_row + 1, header_row + 200):
        value = ws.cell(r, category_cols[Category.HOTEL]).value
        if isinstance(value, str) and "SUBTOTAL" in value.upper():
            last_row = r - 1
            break
    if last_row is None or last_row <= header_row:
        raise TemplateError(f"Sheet '{ws.title}' has no totals row.")

    advance_cell = None
    for row in ws.iter_rows(min_row=last_row + 1, max_row=last_row + 10):
        for cell in row:
            if "less cash advance" in _norm(cell.value) and cell.row is not None:
                advance_cell = (cell.row, total_col)

    return SheetLayout(
        header_row=header_row,
        first_row=header_row + 1,
        last_row=last_row,
        date_col=need("date"),
        paid_to_col=need("paid to"),
        project_col=need("project / client name"),
        description_col=need("description"),
        bills_col=columns.get("bills available"),
        category_cols=category_cols,
        total_col=total_col,
        advance_cell=advance_cell,
    )


def _label_cell(ws: Worksheet, prefix: str) -> Cell | None:
    for row in ws.iter_rows(min_row=1, max_row=6):
        for cell in row:
            if isinstance(cell, Cell) and _norm(cell.value).startswith(prefix):
                return cell
    return None


def _value_cell_after(ws: Worksheet, label: Cell) -> Cell:
    """The first cell to the right of a label (after its merged range, if any)."""
    end_col = label.column
    for merged in ws.merged_cells.ranges:
        if label.coordinate in merged:
            end_col = merged.max_col
    cell = ws.cell(label.row, end_col + 1)
    assert isinstance(cell, Cell)
    return cell


def _fill_header(ws: Worksheet, header: EmployeeHeader, period: str, submitted: date | None) -> None:
    for prefix, value in (
        ("employee", header.full_name),
        ("designation", header.designation),
        ("reporting manager", header.reporting_manager),
    ):
        label = _label_cell(ws, prefix)
        if label is not None:
            base = str(label.value).split(":")[0]
            label.value = f"{base}:  {value}" if value else f"{base}:  "
    period_label = _label_cell(ws, "report period")
    if period_label is not None:
        _value_cell_after(ws, period_label).value = period
    submitted_label = _label_cell(ws, "date submitted")
    if submitted_label is not None:
        cell = _value_cell_after(ws, submitted_label)
        cell.value = submitted
        if submitted is not None:
            cell.number_format = "d-mmm-yy"


# ---------- year handling ----------


def _month_sheets(wb: Workbook) -> dict[int, Worksheet]:
    sheets: dict[int, Worksheet] = {}
    for ws in wb.worksheets:
        match = _SHEET_NAME.match(ws.title.strip())
        if match and match.group(1).lower()[:3] in _MONTH_PREFIX:
            sheets[_MONTH_PREFIX[match.group(1).lower()[:3]]] = ws
    if len(sheets) != 12:
        raise TemplateError(f"Expected 12 monthly sheets, found {len(sheets)}.")
    return sheets


def _retarget_year(wb: Workbook, sheets: dict[int, Worksheet], year: int) -> None:
    """Renames 'Jan 2026'-style sheets to the export year and repoints the Consolidated formulas."""
    template_year = int(_SHEET_NAME.match(sheets[1].title.strip()).group(2))  # type: ignore[union-attr]
    if template_year == year:
        return
    renames = {}
    for ws in sheets.values():
        new_title = ws.title.replace(str(template_year), str(year))
        renames[ws.title] = new_title
        ws.title = new_title
    for ws in wb.worksheets:
        for row in ws.iter_rows():
            for cell in row:
                value = cell.value
                if isinstance(value, str) and value.startswith("="):
                    for old, new in renames.items():
                        value = value.replace(f"'{old}'!", f"'{new}'!")
                    cell.value = value
                elif isinstance(value, datetime) and value.year == template_year:
                    cell.value = value.replace(year=year)
                elif isinstance(value, str) and str(template_year) in value and "/" in value:
                    cell.value = value.replace(str(template_year), str(year))


# ---------- the export ----------


def build_workbook(
    template_path: Path,
    year: int,
    header: EmployeeHeader,
    lines: Iterable[BillLine],
    advances_by_month: dict[int, Decimal],
) -> ExportResult:
    if not template_path.exists():
        raise TemplateError("The reimbursement template is missing on the server (api/templates).")
    wb = load_workbook(template_path)
    sheets = _month_sheets(wb)
    _retarget_year(wb, sheets, year)

    by_month: dict[int, list[BillLine]] = {m: [] for m in range(1, 13)}
    for line in lines:
        if line.bill_date.year == year:
            by_month[line.bill_date.month].append(line)

    warnings: list[str] = []
    latest_submission: date | None = None
    for month, ws in sheets.items():
        layout = detect_layout(ws)
        month_lines = by_month[month]
        rows, level = rows_for_month(month_lines, layout.capacity)
        if level > 1:
            warnings.append(
                f"{calendar.month_name[month]}: more than {layout.capacity} rows, so bills were combined "
                + ("by date and category." if level == 2 else "by category for the whole month.")
            )

        for r in range(layout.first_row, layout.last_row + 1):
            for c in [
                layout.date_col,
                layout.paid_to_col,
                layout.project_col,
                layout.description_col,
                *([layout.bills_col] if layout.bills_col else []),
                *layout.category_cols.values(),
            ]:
                ws.cell(r, c).value = None

        for offset, row in enumerate(rows):
            r = layout.first_row + offset
            ws.cell(r, layout.date_col).value = row.bill_date
            ws.cell(r, layout.paid_to_col).value = row.paid_to
            ws.cell(r, layout.project_col).value = row.project_client or None
            ws.cell(r, layout.description_col).value = row.description
            if layout.bills_col:
                ws.cell(r, layout.bills_col).value = row.bill_available
            ws.cell(r, layout.category_cols[row.category]).value = float(row.amount_inr)

        written = sum((row.amount_inr for row in rows), Decimal("0"))
        expected = sum((line.amount_inr for line in month_lines), Decimal("0"))
        if written != expected:  # defensive: combining must never change money
            raise CapacityError(f"{calendar.month_name[month]} total mismatch: {written} vs {expected}.")

        advance = advances_by_month.get(month, Decimal("0"))
        if layout.advance_cell:
            ws.cell(*layout.advance_cell).value = float(advance) if advance else None

        submitted_dates = [line.submitted_at.date() for line in month_lines if line.submitted_at]
        month_submitted = max(submitted_dates) if submitted_dates else None
        if month_submitted and (latest_submission is None or month_submitted > latest_submission):
            latest_submission = month_submitted
        last_day = calendar.monthrange(year, month)[1]
        period = f"1-{calendar.month_abbr[month]}-{year} to {last_day}-{calendar.month_abbr[month]}-{year}"
        _fill_header(ws, header, period, month_submitted)

    for ws in wb.worksheets:
        if ws not in sheets.values() and ws.title.strip().lower().startswith("consolidated"):
            _fill_header(ws, header, f"1-Jan-{year} to 31-Dec-{year}", latest_submission)

    buffer = io.BytesIO()
    wb.save(buffer)
    return ExportResult(content=buffer.getvalue(), warnings=warnings)
