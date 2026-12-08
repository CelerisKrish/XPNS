"""Builds a workbook with the same layout as the company's 2026 form, for tests.

The real template is not committed to the repository.
"""

from pathlib import Path

from openpyxl import Workbook
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.table import Table

from app.categories import CATEGORY_HEADERS

MONTHS = ["Jan", "Feb", "March", "April", "May", "June", "July", "Aug", "Sept", "Oct", "Nov", "Dec"]
COLS = "FGHIJKLMNOPQRSTUV"


def build(path: Path, year: int = 2026) -> Path:
    wb = Workbook()
    wb.remove(wb.active)
    for index, month in enumerate(MONTHS):
        ws = wb.create_sheet(f"{month} {year}")
        ws["A1"] = "Expense Report"
        ws["A3"], ws["K3"], ws["N3"] = "Employee:  ", "Report Period:", "Date Submitted:"
        ws.merge_cells("A3:F3")
        ws.merge_cells("N3:O3")
        ws["A4"], ws["A5"] = "Designation:  ", "Reporting Manager Name:"
        ws["AD3"], ws["AD4"] = "Yes", "No"
        headers = [
            "Date",
            "Paid to",
            "Project / Client Name",
            "Description",
            "Bills Available",
            *CATEGORY_HEADERS.values(),
            "Total",
        ]
        for col, header in enumerate(headers, start=1):
            ws.cell(8, col).value = header
        for r in range(9, 25):
            ws[f"W{r}"] = f"=SUM(F{r}:V{r})"
        for c in COLS:
            ws[f"{c}25"] = f"=SUBTOTAL(109,{c}9:{c}24)"
        ws["T26"], ws["W26"] = "Subtotal:", "=SUM(W9:W24)"
        ws["T27"] = "Less Cash Advance:"
        ws["T28"], ws["W28"] = "Total:", "=(W26-W27)"
        dv = DataValidation(type="list", formula1="$AD$3:$AD$4")
        dv.add("E9:E24")
        ws.add_data_validation(dv)
        ws.add_table(Table(displayName=f"T{index}", ref="A8:W25"))
    cons = wb.create_sheet("Consolidated")
    cons["A3"], cons["J3"], cons["K3"], cons["M3"] = (
        "Employee:  ",
        "Report Period:",
        f"1/1/{year} - 12/31/{year}",
        "Date Submitted:",
    )
    cons.merge_cells("M3:N3")
    cons["A4"], cons["A5"] = "Designation:  ", "Reporting Manager Name:"
    for i, month in enumerate(MONTHS):
        cons[f"E{9 + i}"] = f"=+'{month} {year}'!F25"
    wb.save(path)
    return path
