"""Database tables."""

from datetime import UTC, date, datetime
from decimal import Decimal
from enum import StrEnum
from typing import Any

from sqlalchemy import JSON, Boolean, Date, DateTime, ForeignKey, Index, Integer, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.categories import Category
from app.core.db import Base


def utcnow() -> datetime:
    return datetime.now(UTC)


class Role(StrEnum):
    ADMIN = "admin"
    EMPLOYEE = "employee"


class ExpenseStatus(StrEnum):
    DRAFT = "draft"
    SUBMITTED = "submitted"
    SENT_BACK = "sent_back"
    APPROVED = "approved"
    REJECTED = "rejected"
    PAID = "paid"


class ExtractionSource(StrEnum):
    LOCAL = "local"
    CLOUD = "cloud"
    MANUAL = "manual"


Money = Numeric(14, 2)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(120))
    designation: Mapped[str] = mapped_column(String(120), default="")
    reporting_manager: Mapped[str] = mapped_column(String(120), default="")
    role: Mapped[Role] = mapped_column(String(16), default=Role.EMPLOYEE)
    password_hash: Mapped[str] = mapped_column(String(255))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    # Bumped on password reset or deactivation so existing sessions stop working.
    token_version: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Trip(Base):
    __tablename__ = "trips"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    name: Mapped[str] = mapped_column(String(160))
    project_client: Mapped[str] = mapped_column(String(160), default="")
    location: Mapped[str] = mapped_column(String(160), default="")
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    purpose: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    user: Mapped[User] = relationship()


class CashAdvance(Base):
    """Money the founder gave an employee before a trip; shown as 'Less Cash Advance'."""

    __tablename__ = "cash_advances"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    trip_id: Mapped[int | None] = mapped_column(ForeignKey("trips.id"), nullable=True)
    amount_inr: Mapped[Decimal] = mapped_column(Money)
    given_on: Mapped[date] = mapped_column(Date)
    note: Mapped[str] = mapped_column(String(255), default="")
    recorded_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Receipt(Base):
    """An uploaded bill image or PDF. Stored privately; served only through an authorised endpoint."""

    __tablename__ = "receipts"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    storage_key: Mapped[str] = mapped_column(String(80), unique=True)
    mime: Mapped[str] = mapped_column(String(64))
    size_bytes: Mapped[int] = mapped_column(Integer)
    sha256: Mapped[str] = mapped_column(String(64), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Expense(Base):
    __tablename__ = "expenses"
    __table_args__ = (Index("ix_expenses_user_bill_date", "user_id", "bill_date"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    trip_id: Mapped[int | None] = mapped_column(ForeignKey("trips.id"), nullable=True, index=True)
    status: Mapped[ExpenseStatus] = mapped_column(String(16), default=ExpenseStatus.DRAFT, index=True)

    # The fields of the company's form
    bill_date: Mapped[date] = mapped_column(Date)
    paid_to: Mapped[str] = mapped_column(String(200))
    project_client: Mapped[str] = mapped_column(String(160), default="")
    description: Mapped[str] = mapped_column(String(300), default="")
    category: Mapped[Category] = mapped_column(String(32))
    bill_available: Mapped[bool] = mapped_column(Boolean, default=True)

    # Money
    currency: Mapped[str] = mapped_column(String(3), default="INR")
    amount_original: Mapped[Decimal] = mapped_column(Money)
    fx_rate: Mapped[Decimal] = mapped_column(Numeric(14, 6), default=Decimal("1"))
    amount_inr: Mapped[Decimal] = mapped_column(Money)

    # Extra details that go to the JSON export
    payment_mode: Mapped[str] = mapped_column(String(32), default="")
    invoice_number: Mapped[str] = mapped_column(String(64), default="")
    gstin: Mapped[str] = mapped_column(String(15), default="")
    cgst: Mapped[Decimal | None] = mapped_column(Money, nullable=True)
    sgst: Mapped[Decimal | None] = mapped_column(Money, nullable=True)
    igst: Mapped[Decimal | None] = mapped_column(Money, nullable=True)

    # Raw extraction, stored before classification
    extraction: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    extraction_source: Mapped[ExtractionSource] = mapped_column(String(16), default=ExtractionSource.MANUAL)

    receipt_id: Mapped[int | None] = mapped_column(ForeignKey("receipts.id"), nullable=True, index=True)
    # Rows split from the same bill (e.g. hotel + food) share this id.
    split_group: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)

    possible_duplicate_of: Mapped[int | None] = mapped_column(Integer, nullable=True)

    # Workflow
    review_note: Mapped[str] = mapped_column(String(500), default="")
    payment_reference: Mapped[str] = mapped_column(String(100), default="")
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    paid_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    user: Mapped[User] = relationship()
    trip: Mapped[Trip | None] = relationship()
    receipt: Mapped[Receipt | None] = relationship()


class StatusEvent(Base):
    """Audit trail of every status change."""

    __tablename__ = "status_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    expense_id: Mapped[int] = mapped_column(ForeignKey("expenses.id", ondelete="CASCADE"), index=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    from_status: Mapped[str] = mapped_column(String(16))
    to_status: Mapped[str] = mapped_column(String(16))
    note: Mapped[str] = mapped_column(String(500), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class AiUsage(Base):
    """Cloud AI calls per day, so the free-tier cap is never exceeded."""

    __tablename__ = "ai_usage"

    day: Mapped[date] = mapped_column(Date, primary_key=True)
    calls: Mapped[int] = mapped_column(Integer, default=0)
