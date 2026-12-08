import io
import os
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

import pytest
from openpyxl import load_workbook

from app.categories import Category
from app.services.excel import BillLine, CapacityError, EmployeeHeader, build_workbook, rows_for_month

TEMPLATE = Path(os.environ["TEMPLATE_PATH"])
REAL_TEMPLATE = Path(__file__).resolve().parents[1] / "templates" / "reimbursement-template.xlsx"
HEADER = EmployeeHeader("Asha Verma", "Engineer", "Founder")


def line(day: int, vendor: str, cat: Category, amount: str, desc: str = "", month: int = 1, bill: bool = True) -> BillLine:
    return BillLine(date(2026, month, day), vendor, "Flowgenix", desc, cat, Decimal(amount), bill, datetime(2026, month, 28))


def test_same_vendor_same_day_combines() -> None:
    rows, level = rows_for_month(
        [line(5, "Vaishali", Category.TRAVEL_MEALS, "200", "Lunch"), line(5, "Vaishali", Category.TRAVEL_MEALS, "300", "Dinner")],
        16,
    )
    assert level == 1
    assert len(rows) == 1
    assert rows[0].amount_inr == Decimal("500")
    assert rows[0].description == "Lunch + Dinner (2 bills)"


def test_overflow_combines_further_and_keeps_total() -> None:
    lines = [line(d, f"Vendor {d}-{i}", Category.TRAVEL_MEALS, "100") for d in range(1, 11) for i in range(2)]
    rows, level = rows_for_month(lines, 16)
    assert level == 2
    assert len(rows) == 10
    assert sum(r.amount_inr for r in rows) == Decimal("2000")
    assert rows[0].paid_to == "Various (2 vendors)"


def test_capacity_error_when_impossible() -> None:
    lines = [line(1, "V", cat, "10") for cat in Category]  # 17 categories > 16 rows
    with pytest.raises(CapacityError):
        rows_for_month(lines, 16)


def test_missing_bill_marks_row_no() -> None:
    rows, _ = rows_for_month([line(3, "Auto", Category.TRAVEL_DOMESTIC, "80", bill=False)], 16)
    assert rows[0].bill_available == "No"


def _fill(template: Path, year: int = 2026) -> bytes:
    lines = [
        line(5, "Hotel Saffron", Category.HOTEL, "4720.00", "2 nights"),
        line(5, "Vaishali", Category.TRAVEL_MEALS, "200", "Lunch"),
        line(5, "Vaishali", Category.TRAVEL_MEALS, "300", "Dinner"),
        line(9, "IndiGo", Category.AIRFARE, "5600", "BOM-AMD", month=2),
    ]
    if year != 2026:
        lines = [
            BillLine(
                b.bill_date.replace(year=year),
                *[
                    getattr(b, f)
                    for f in (
                        "paid_to",
                        "project_client",
                        "description",
                        "category",
                        "amount_inr",
                        "bill_available",
                        "submitted_at",
                    )
                ],
            )
            for b in lines
        ]
    return build_workbook(template, year, HEADER, lines, {1: Decimal("1000")}).content


@pytest.mark.parametrize("template", [TEMPLATE, REAL_TEMPLATE], ids=["synthetic", "company"])
def test_fills_template(template: Path) -> None:
    if not template.exists():
        pytest.skip("company template not present (it is not committed)")
    wb = load_workbook(io.BytesIO(_fill(template)))
    jan = wb["Jan 2026"]
    assert jan["A3"].value == "Employee:  Asha Verma"
    assert jan["A4"].value == "Designation:  Engineer"
    assert jan["A9"].value.date() == date(2026, 1, 5)
    assert jan["F9"].value == 4720.0  # Hotel column
    assert jan["G10"].value == 500.0  # Travel Meals, combined
    assert jan["D10"].value == "Lunch + Dinner (2 bills)"
    assert jan["E9"].value == "Yes"
    assert jan["W27"].value == 1000.0  # Less Cash Advance
    assert jan["W9"].value.startswith("=")  # formulas untouched
    assert jan["F25"].value.startswith("=SUBTOTAL")
    assert wb["Feb 2026"]["K9"].value == 5600.0  # Airfare
    assert len(jan.data_validations.dataValidation) == 1


def test_other_year_renames_sheets_and_formulas() -> None:
    wb = load_workbook(io.BytesIO(_fill(TEMPLATE, 2027)))
    assert "Jan 2027" in wb.sheetnames and "Jan 2026" not in wb.sheetnames
    assert wb["Consolidated"]["E9"].value == "=+'Jan 2027'!F25"
    assert wb["Jan 2027"]["A9"].value.year == 2027
