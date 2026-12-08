"""Excel and JSON downloads. Employees get their own; the founder can get anyone's."""

import calendar
import re
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Annotated, Any

from fastapi import APIRouter, HTTPException, Query, status
from fastapi.responses import JSONResponse, Response
from sqlalchemy import extract, select

from app.core.config import get_settings
from app.deps import CurrentUser, DbSession
from app.models import CashAdvance, Expense, ExpenseStatus, User
from app.services.access import is_admin, scope_to_user, target_user_id
from app.services.excel import CapacityError, EmployeeHeader, TemplateError, build_workbook
from app.services.expense_rows import IN_EXCEL, to_bill_line, to_out

router = APIRouter(prefix="/exports", tags=["exports"])

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _filename_part(text: str) -> str:
    return re.sub(r"[^A-Za-z0-9]+", "-", text).strip("-") or "employee"


@router.get("/excel")
def excel(user: CurrentUser, db: DbSession, year: int, user_id: int | None = None) -> Response:
    owner = db.get(User, target_user_id(user, user_id))
    if owner is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Person not found.")
    expenses = db.scalars(
        select(Expense).where(
            Expense.user_id == owner.id,
            extract("year", Expense.bill_date) == year,
            Expense.status.in_(IN_EXCEL),
        )
    ).all()
    advances: dict[int, Decimal] = {}
    for advance in db.scalars(
        select(CashAdvance).where(CashAdvance.user_id == owner.id, extract("year", CashAdvance.given_on) == year)
    ):
        advances[advance.given_on.month] = advances.get(advance.given_on.month, Decimal("0")) + advance.amount_inr

    try:
        result = build_workbook(
            get_settings().template_path,
            year,
            EmployeeHeader(owner.full_name, owner.designation, owner.reporting_manager),
            [to_bill_line(e) for e in expenses],
            advances,
        )
    except TemplateError as exc:
        raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, str(exc)) from exc
    except CapacityError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc

    filename = f"Reimbursement-{_filename_part(owner.full_name)}-{year}.xlsx"
    headers = {
        "Content-Disposition": f'attachment; filename="{filename}"',
        "Cache-Control": "private, no-store",
        "X-XPNS-Warnings": " | ".join(result.warnings)[:1000],
    }
    return Response(result.content, media_type=XLSX, headers=headers)


@router.get("/json")
def json_export(
    user: CurrentUser,
    db: DbSession,
    user_id: int | None = None,
    year: int | None = None,
    month: Annotated[str | None, Query(pattern=r"^\d{4}-\d{2}$")] = None,
    date_from: date | None = None,
    date_to: date | None = None,
    status_filter: Annotated[ExpenseStatus | None, Query(alias="status")] = None,
) -> JSONResponse:
    query = scope_to_user(select(Expense), Expense, user)
    if user_id is not None or not is_admin(user):
        query = query.where(Expense.user_id == target_user_id(user, user_id))
    elif is_admin(user):
        query = query.where((Expense.status != ExpenseStatus.DRAFT) | (Expense.user_id == user.id))
    if year:
        query = query.where(extract("year", Expense.bill_date) == year)
    if month:
        y, m = (int(p) for p in month.split("-"))
        query = query.where(extract("year", Expense.bill_date) == y, extract("month", Expense.bill_date) == m)
    if date_from:
        query = query.where(Expense.bill_date >= date_from)
    if date_to:
        query = query.where(Expense.bill_date <= date_to)
    if status_filter:
        query = query.where(Expense.status == status_filter)
    expenses = [to_out(e) for e in db.scalars(query.order_by(Expense.bill_date, Expense.id))]

    body: dict[str, Any] = {
        "generated_at": datetime.now(UTC).isoformat(),
        "generated_by": user.email,
        "filters": {
            "user_id": user_id,
            "year": year,
            "month": month,
            "date_from": date_from.isoformat() if date_from else None,
            "date_to": date_to.isoformat() if date_to else None,
            "status": status_filter,
        },
        "count": len(expenses),
        "total_inr": str(sum((e.amount_inr for e in expenses), Decimal("0"))),
        "expenses": [e.model_dump(mode="json") for e in expenses],
    }
    label = month or (str(year) if year else "all")
    if month:
        label = f"{calendar.month_abbr[int(month[5:])]}-{month[:4]}"
    return JSONResponse(
        body,
        headers={
            "Content-Disposition": f'attachment; filename="XPNS-expenses-{label}.json"',
            "Cache-Control": "private, no-store",
        },
    )
