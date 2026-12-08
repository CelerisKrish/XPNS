"""Helpers shared by the expense and export endpoints."""

import calendar
from datetime import date

from sqlalchemy import extract, select
from sqlalchemy.orm import Session

from app.models import Expense, ExpenseStatus
from app.schemas import ExpenseOut
from app.services.excel import BillLine, count_rows

ROW_LIMIT = 16  # bill rows per month in the company's form
IN_EXCEL = (ExpenseStatus.APPROVED, ExpenseStatus.PAID)


def to_out(expense: Expense) -> ExpenseOut:
    out = ExpenseOut.model_validate(expense)
    out.owner_name = expense.user.full_name
    out.trip_name = expense.trip.name if expense.trip else None
    out.receipt_mime = expense.receipt.mime if expense.receipt else None
    return out


def to_bill_line(expense: Expense) -> BillLine:
    return BillLine(
        bill_date=expense.bill_date,
        paid_to=expense.paid_to,
        project_client=expense.project_client or (expense.trip.project_client if expense.trip else ""),
        description=expense.description,
        category=expense.category,
        amount_inr=expense.amount_inr,
        bill_available=expense.bill_available,
        submitted_at=expense.submitted_at,
    )


def month_row_warning(db: Session, user_id: int, on: date) -> str | None:
    """Warn when a month needs more rows than the form has, counting everything not rejected or draft."""
    expenses = db.scalars(
        select(Expense).where(
            Expense.user_id == user_id,
            extract("year", Expense.bill_date) == on.year,
            extract("month", Expense.bill_date) == on.month,
            Expense.status.not_in((ExpenseStatus.REJECTED, ExpenseStatus.DRAFT)),
        )
    ).all()
    rows = count_rows([to_bill_line(e) for e in expenses])
    if rows > ROW_LIMIT:
        return (
            f"{calendar.month_name[on.month]} now needs {rows} rows but the form has {ROW_LIMIT}. "
            "XPNS will combine bills further when the Excel is made; every bill stays in the JSON."
        )
    return None
