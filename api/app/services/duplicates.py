"""Finds bills that look like they were already claimed, by anyone in the company."""

from datetime import date
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Expense, ExpenseStatus, Receipt
from app.services.checks import normalise_vendor

_IGNORED = (ExpenseStatus.REJECTED,)


def receipt_already_used(db: Session, sha256: str, exclude_receipt_id: int | None = None) -> Expense | None:
    """Exact same file already attached to a submitted (not draft, not rejected) claim."""
    query = (
        select(Expense)
        .join(Receipt, Expense.receipt_id == Receipt.id)
        .where(Receipt.sha256 == sha256, Expense.status.not_in((*_IGNORED, ExpenseStatus.DRAFT)))
    )
    if exclude_receipt_id is not None:
        query = query.where(Receipt.id != exclude_receipt_id)
    return db.scalars(query.limit(1)).first()


def find_similar(
    db: Session,
    *,
    bill_date: date,
    paid_to: str,
    amount_original: Decimal,
    currency: str,
    invoice_number: str,
    gstin: str,
    exclude_ids: set[int],
    exclude_receipt_id: int | None,
) -> Expense | None:
    """Same vendor, date and amount, or same GSTIN + invoice number."""
    candidates = db.scalars(
        select(Expense).where(
            Expense.bill_date == bill_date,
            Expense.status.not_in(_IGNORED),
        )
    ).all()
    vendor = normalise_vendor(paid_to)
    for other in candidates:
        if other.id in exclude_ids:
            continue
        if exclude_receipt_id is not None and other.receipt_id == exclude_receipt_id:
            continue
        same_invoice = bool(invoice_number and gstin) and (
            other.invoice_number.strip().lower() == invoice_number.strip().lower() and other.gstin == gstin
        )
        same_bill = (
            normalise_vendor(other.paid_to) == vendor and other.amount_original == amount_original and other.currency == currency
        )
        if same_invoice or same_bill:
            return other
    return None
