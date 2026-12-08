"""Receipts, extraction, expenses and the approval workflow."""

import uuid
from datetime import UTC, date, datetime
from decimal import ROUND_HALF_UP, Decimal
from io import BytesIO
from typing import Annotated

from fastapi import APIRouter, File, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from pypdf import PdfReader
from pypdf.errors import PdfReadError
from sqlalchemy import extract, func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.deps import AdminUser, CurrentUser, DbSession
from app.models import Expense, ExpenseStatus, ExtractionSource, Receipt, StatusEvent, Trip, User
from app.schemas import (
    CloudExtractOut,
    ExpenseCreateOut,
    ExpenseIn,
    ExpenseOut,
    ExpenseUpdate,
    FxOut,
    MarkPaidIn,
    MonthSummary,
    ReceiptOut,
    ReviewIn,
)
from app.services import fx, gemini, storage
from app.services.access import ensure_can_view, is_admin, scope_to_user, target_user_id
from app.services.checks import tax_warnings
from app.services.duplicates import find_similar, receipt_already_used
from app.services.excel import count_rows
from app.services.expense_rows import ROW_LIMIT, month_row_warning, to_bill_line, to_out

router = APIRouter(tags=["expenses"])

EDITABLE = (ExpenseStatus.DRAFT, ExpenseStatus.SENT_BACK)
CENT = Decimal("0.01")
DUPLICATE_NOTE = "This bill looks like one that was already claimed. The founder will check it."


def _inr(amount: Decimal, rate: Decimal) -> Decimal:
    return (amount * rate).quantize(CENT, rounding=ROUND_HALF_UP)


def _record(db: Session, expense: Expense, actor: User, to: ExpenseStatus, note: str = "") -> None:
    db.add(StatusEvent(expense_id=expense.id, actor_id=actor.id, from_status=expense.status, to_status=to, note=note))
    expense.status = to


def _get_expense(db: Session, expense_id: int, user: User) -> Expense:
    expense = db.get(Expense, expense_id)
    if expense is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Expense not found.")
    ensure_can_view(user, expense.user_id)
    return expense


def _check_trip(db: Session, trip_id: int | None, user: User) -> Trip | None:
    if trip_id is None:
        return None
    trip = db.get(Trip, trip_id)
    if trip is None or trip.user_id != user.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Choose one of your own trips.")
    return trip


def _flag_duplicate(db: Session, expense: Expense, exclude_ids: set[int]) -> bool:
    other = find_similar(
        db,
        bill_date=expense.bill_date,
        paid_to=expense.paid_to,
        amount_original=expense.amount_original,
        currency=expense.currency,
        invoice_number=expense.invoice_number,
        gstin=expense.gstin,
        exclude_ids=exclude_ids,
        exclude_receipt_id=expense.receipt_id,
    )
    expense.possible_duplicate_of = other.id if other else None
    return other is not None


def _submit(db: Session, expense: Expense, user: User) -> None:
    if expense.receipt_id is not None:
        receipt = db.get(Receipt, expense.receipt_id)
        if receipt and receipt_already_used(db, receipt.sha256, exclude_receipt_id=receipt.id):
            raise HTTPException(status.HTTP_409_CONFLICT, "This exact bill file was already submitted.")
    _record(db, expense, user, ExpenseStatus.SUBMITTED)
    expense.submitted_at = datetime.now(UTC)


# ---------- receipts ----------


@router.post("/receipts", response_model=ReceiptOut, status_code=status.HTTP_201_CREATED)
async def upload_receipt(user: CurrentUser, db: DbSession, file: Annotated[UploadFile, File()]) -> ReceiptOut:
    settings = get_settings()
    mime = (file.content_type or "").lower()
    if mime not in storage.ALLOWED_TYPES:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Upload a JPG, PNG, WebP photo or a PDF.")
    data = await file.read(settings.max_upload_mb * 1024 * 1024 + 1)
    if len(data) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, f"Files must be under {settings.max_upload_mb} MB.")
    if not storage.sniff_matches(mime, data):
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "This file is not a valid image or PDF.")

    key, sha = storage.save(data, mime)
    receipt = Receipt(user_id=user.id, storage_key=key, mime=mime, size_bytes=len(data), sha256=sha)
    db.add(receipt)
    db.commit()

    out = ReceiptOut.model_validate(receipt)
    if receipt_already_used(db, sha, exclude_receipt_id=receipt.id):
        out.duplicate_warning = "This exact file was already submitted. It cannot be claimed twice."
    if mime == "application/pdf":
        try:
            reader = PdfReader(BytesIO(data))
            out.pdf_text = "\n".join((page.extract_text() or "") for page in reader.pages[:3]).strip() or None
        except (PdfReadError, ValueError):
            out.pdf_text = None
    return out


@router.get("/receipts/{receipt_id}/file")
def receipt_file(receipt_id: int, user: CurrentUser, db: DbSession) -> FileResponse:
    receipt = db.get(Receipt, receipt_id)
    if receipt is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found.")
    ensure_can_view(user, receipt.user_id)
    return FileResponse(
        storage.path_for(receipt.storage_key),
        media_type=receipt.mime,
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.post("/receipts/{receipt_id}/cloud-extract", response_model=CloudExtractOut)
def cloud_extract(receipt_id: int, user: CurrentUser, db: DbSession) -> CloudExtractOut:
    receipt = db.get(Receipt, receipt_id)
    if receipt is None or receipt.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found.")
    data = storage.path_for(receipt.storage_key).read_bytes()
    try:
        extraction = gemini.extract(db, data, receipt.mime)
    except gemini.CloudUnavailable as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc)) from exc
    return CloudExtractOut(extraction=extraction, source=ExtractionSource.CLOUD, remaining_today=gemini.remaining_today(db))


@router.get("/fx", response_model=FxOut)
def exchange_rate(_: CurrentUser, currency: Annotated[str, Query(pattern=r"^[A-Za-z]{3}$")], on: date) -> FxOut:
    try:
        rate, rate_date = fx.rate_to_inr(currency, on)
    except fx.RateUnavailable as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc)) from exc
    return FxOut(currency=currency.upper(), date=rate_date, rate=rate, source="ECB reference rate")


# ---------- expenses ----------


@router.post("/expenses", response_model=ExpenseCreateOut, status_code=status.HTTP_201_CREATED)
def create_expense(payload: ExpenseIn, user: CurrentUser, db: DbSession) -> ExpenseCreateOut:
    trip = _check_trip(db, payload.trip_id, user)
    if payload.receipt_id is not None:
        receipt = db.get(Receipt, payload.receipt_id)
        if receipt is None or receipt.user_id != user.id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Receipt not found.")
        if receipt_already_used(db, receipt.sha256, exclude_receipt_id=receipt.id):
            raise HTTPException(status.HTTP_409_CONFLICT, "This exact bill file was already submitted.")

    warnings = tax_warnings(payload.gstin, payload.cgst, payload.sgst, payload.igst)
    split_group = str(uuid.uuid4()) if len(payload.lines) > 1 else None
    project = payload.project_client or (trip.project_client if trip else "")
    created: list[Expense] = []
    for line in payload.lines:
        expense = Expense(
            user_id=user.id,
            trip_id=payload.trip_id,
            receipt_id=payload.receipt_id,
            bill_date=payload.bill_date,
            paid_to=payload.paid_to,
            project_client=project,
            description=line.description,
            category=line.category,
            bill_available=payload.bill_available and payload.receipt_id is not None,
            currency=payload.currency,
            amount_original=line.amount_original,
            fx_rate=payload.fx_rate,
            amount_inr=_inr(line.amount_original, payload.fx_rate),
            payment_mode=payload.payment_mode,
            invoice_number=payload.invoice_number,
            gstin=payload.gstin,
            cgst=payload.cgst,
            sgst=payload.sgst,
            igst=payload.igst,
            extraction=payload.extraction,
            extraction_source=payload.extraction_source,
            split_group=split_group,
        )
        db.add(expense)
        created.append(expense)
    db.flush()

    own_ids = {e.id for e in created}
    if any(_flag_duplicate(db, e, own_ids) for e in created):
        warnings.append(DUPLICATE_NOTE)
    if payload.submit:
        for expense in created:
            _submit(db, expense, user)
    db.commit()

    row_warning = month_row_warning(db, user.id, payload.bill_date)
    if row_warning:
        warnings.append(row_warning)
    return ExpenseCreateOut(expenses=[to_out(e) for e in created], warnings=warnings)


@router.get("/expenses", response_model=list[ExpenseOut])
def list_expenses(
    user: CurrentUser,
    db: DbSession,
    user_id: int | None = None,
    trip_id: int | None = None,
    status_filter: Annotated[ExpenseStatus | None, Query(alias="status")] = None,
    month: Annotated[str | None, Query(pattern=r"^\d{4}-\d{2}$")] = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> list[ExpenseOut]:
    query = scope_to_user(select(Expense), Expense, user)
    if user_id is not None:
        query = query.where(Expense.user_id == target_user_id(user, user_id))
    if trip_id is not None:
        query = query.where(Expense.trip_id == trip_id)
    if status_filter is not None:
        query = query.where(Expense.status == status_filter)
    if month:
        year, mon = (int(p) for p in month.split("-"))
        query = query.where(extract("year", Expense.bill_date) == year, extract("month", Expense.bill_date) == mon)
    if date_from:
        query = query.where(Expense.bill_date >= date_from)
    if date_to:
        query = query.where(Expense.bill_date <= date_to)
    if is_admin(user) and user_id is None:
        # The founder's queue hides other people's drafts: they are not submitted yet.
        query = query.where((Expense.status != ExpenseStatus.DRAFT) | (Expense.user_id == user.id))
    query = query.order_by(Expense.bill_date.desc(), Expense.id.desc())
    return [to_out(e) for e in db.scalars(query)]


@router.get("/expenses/summary", response_model=list[MonthSummary])
def monthly_summary(user: CurrentUser, db: DbSession, year: int, user_id: int | None = None) -> list[MonthSummary]:
    owner = target_user_id(user, user_id)
    expenses = db.scalars(select(Expense).where(Expense.user_id == owner, extract("year", Expense.bill_date) == year)).all()
    summaries = []
    for month in range(1, 13):
        items = [e for e in expenses if e.bill_date.month == month]
        live = [e for e in items if e.status not in (ExpenseStatus.REJECTED, ExpenseStatus.DRAFT)]
        by_status: dict[str, Decimal] = {}
        for e in items:
            by_status[e.status] = by_status.get(e.status, Decimal("0")) + e.amount_inr
        summaries.append(
            MonthSummary(
                month=f"{year}-{month:02d}",
                total_inr=sum((e.amount_inr for e in live), Decimal("0")),
                by_status=by_status,
                count=len(items),
                excel_rows=count_rows([to_bill_line(e) for e in live]),
                row_limit=ROW_LIMIT,
            )
        )
    return summaries


@router.get("/expenses/{expense_id}", response_model=ExpenseOut)
def get_expense(expense_id: int, user: CurrentUser, db: DbSession) -> ExpenseOut:
    return to_out(_get_expense(db, expense_id, user))


@router.put("/expenses/{expense_id}", response_model=ExpenseCreateOut)
def update_expense(expense_id: int, payload: ExpenseUpdate, user: CurrentUser, db: DbSession) -> ExpenseCreateOut:
    expense = _get_expense(db, expense_id, user)
    if expense.user_id != user.id or expense.status not in EDITABLE:
        raise HTTPException(status.HTTP_409_CONFLICT, "Only your own drafts or bills sent back can be edited.")
    _check_trip(db, payload.trip_id, user)
    for field, value in payload.model_dump().items():
        setattr(expense, field, value)
    if expense.receipt_id is None:
        expense.bill_available = False
    expense.amount_inr = _inr(payload.amount_original, payload.fx_rate)
    warnings = tax_warnings(payload.gstin, payload.cgst, payload.sgst, payload.igst)
    siblings = (
        {e.id for e in db.scalars(select(Expense).where(Expense.split_group == expense.split_group))}
        if expense.split_group
        else set()
    )
    if _flag_duplicate(db, expense, siblings | {expense.id}):
        warnings.append(DUPLICATE_NOTE)
    db.commit()
    return ExpenseCreateOut(expenses=[to_out(expense)], warnings=warnings)


@router.post("/expenses/{expense_id}/submit", response_model=ExpenseCreateOut)
def submit_expense(expense_id: int, user: CurrentUser, db: DbSession) -> ExpenseCreateOut:
    expense = _get_expense(db, expense_id, user)
    if expense.user_id != user.id or expense.status not in EDITABLE:
        raise HTTPException(status.HTTP_409_CONFLICT, "This bill cannot be submitted now.")
    _submit(db, expense, user)
    db.commit()
    warning = month_row_warning(db, user.id, expense.bill_date)
    return ExpenseCreateOut(expenses=[to_out(expense)], warnings=[warning] if warning else [])


@router.delete("/expenses/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_expense(expense_id: int, user: CurrentUser, db: DbSession) -> None:
    expense = _get_expense(db, expense_id, user)
    if expense.user_id != user.id or expense.status != ExpenseStatus.DRAFT:
        raise HTTPException(status.HTTP_409_CONFLICT, "Only drafts can be deleted.")
    receipt_id = expense.receipt_id
    for other in db.scalars(select(Expense).where(Expense.possible_duplicate_of == expense.id)):
        other.possible_duplicate_of = None  # the bill it resembled no longer exists
    db.delete(expense)
    db.flush()
    if receipt_id is not None:
        still_used = db.scalar(select(func.count()).select_from(Expense).where(Expense.receipt_id == receipt_id))
        receipt = db.get(Receipt, receipt_id)
        if not still_used and receipt is not None:
            storage.delete(receipt.storage_key)
            db.delete(receipt)
    db.commit()


@router.post("/expenses/{expense_id}/review", response_model=ExpenseOut)
def review_expense(expense_id: int, payload: ReviewIn, admin: AdminUser, db: DbSession) -> ExpenseOut:
    expense = _get_expense(db, expense_id, admin)
    if expense.status != ExpenseStatus.SUBMITTED:
        raise HTTPException(status.HTTP_409_CONFLICT, "Only submitted bills can be reviewed.")
    target = {
        "approve": ExpenseStatus.APPROVED,
        "reject": ExpenseStatus.REJECTED,
        "send_back": ExpenseStatus.SENT_BACK,
    }[payload.action]
    _record(db, expense, admin, target, payload.note)
    expense.review_note = payload.note
    expense.reviewed_at = datetime.now(UTC)
    db.commit()
    return to_out(expense)


@router.post("/expenses/{expense_id}/paid", response_model=ExpenseOut)
def mark_paid(expense_id: int, payload: MarkPaidIn, admin: AdminUser, db: DbSession) -> ExpenseOut:
    expense = _get_expense(db, expense_id, admin)
    if expense.status != ExpenseStatus.APPROVED:
        raise HTTPException(status.HTTP_409_CONFLICT, "Only approved bills can be marked paid.")
    _record(db, expense, admin, ExpenseStatus.PAID, payload.payment_reference)
    expense.paid_at = payload.paid_at
    expense.payment_reference = payload.payment_reference
    db.commit()
    return to_out(expense)


@router.get("/expenses/{expense_id}/history")
def expense_history(expense_id: int, user: CurrentUser, db: DbSession) -> list[dict[str, str]]:
    _get_expense(db, expense_id, user)
    events = db.execute(
        select(StatusEvent, User.full_name)
        .join(User, StatusEvent.actor_id == User.id)
        .where(StatusEvent.expense_id == expense_id)
        .order_by(StatusEvent.created_at)
    ).all()
    return [
        {
            "from": e.from_status,
            "to": e.to_status,
            "note": e.note,
            "by": name,
            "at": e.created_at.isoformat(),
        }
        for e, name in events
    ]
