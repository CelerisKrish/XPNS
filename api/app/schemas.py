"""Request and response schemas (Pydantic v2)."""

from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Any

from email_validator import EmailNotValidError, validate_email
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

from app.categories import Category
from app.models import ExpenseStatus, ExtractionSource, Role


def _email(value: str) -> str:
    # Syntax check only: no DNS lookup. test_environment allows *.test addresses for local demo accounts.
    try:
        return validate_email(value, check_deliverability=False, test_environment=True).normalized.lower()
    except EmailNotValidError as exc:
        raise ValueError("Enter a valid email address.") from exc


EmailStr = Annotated[str, StringConstraints(strip_whitespace=True, max_length=254), AfterValidator(_email)]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]
Password = Annotated[str, StringConstraints(min_length=10, max_length=128)]
CurrencyCode = Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, pattern=r"^[A-Za-z]{3}$")]
PositiveMoney = Annotated[Decimal, Field(gt=0, max_digits=14, decimal_places=2)]
OptionalMoney = Annotated[Decimal | None, Field(default=None, ge=0, max_digits=14, decimal_places=2)]


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- auth and users ----------


class LoginIn(BaseModel):
    email: EmailStr
    password: Annotated[str, StringConstraints(min_length=1, max_length=128)]


class UserOut(ORM):
    id: int
    email: str
    full_name: str
    designation: str
    reporting_manager: str
    role: Role
    is_active: bool
    created_at: datetime


class LoginOut(BaseModel):
    user: UserOut
    token: str = Field(description="For the mobile app; the web app uses the session cookie.")


class UserCreate(BaseModel):
    email: EmailStr
    full_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    designation: ShortText = ""
    reporting_manager: ShortText = ""
    role: Role = Role.EMPLOYEE
    password: Password


class UserUpdate(BaseModel):
    full_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)] | None = None
    designation: ShortText | None = None
    reporting_manager: ShortText | None = None
    role: Role | None = None
    is_active: bool | None = None


class PasswordReset(BaseModel):
    password: Password


class PasswordChange(BaseModel):
    current_password: Annotated[str, StringConstraints(min_length=1, max_length=128)]
    new_password: Password


# ---------- trips and advances ----------


class TripIn(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
    project_client: ShortText = ""
    location: ShortText = ""
    start_date: date
    end_date: date
    purpose: Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)] = ""

    @model_validator(mode="after")
    def _dates_in_order(self) -> "TripIn":
        if self.end_date < self.start_date:
            raise ValueError("End date must be on or after the start date.")
        return self


class TripOut(ORM):
    id: int
    user_id: int
    name: str
    project_client: str
    location: str
    start_date: date
    end_date: date
    purpose: str
    created_at: datetime


class TripSummary(TripOut):
    expense_count: int
    total_inr: Decimal
    advance_inr: Decimal
    owner_name: str


class AdvanceIn(BaseModel):
    user_id: int
    trip_id: int | None = None
    amount_inr: PositiveMoney
    given_on: date
    note: ShortText = ""


class AdvanceOut(ORM):
    id: int
    user_id: int
    trip_id: int | None
    amount_inr: Decimal
    given_on: date
    note: str


# ---------- receipts and extraction ----------


class ReceiptOut(ORM):
    id: int
    mime: str
    size_bytes: int
    sha256: str
    created_at: datetime
    duplicate_warning: str | None = None
    pdf_text: str | None = None


class ExtractedLineItem(BaseModel):
    description: str = ""
    amount: Decimal | None = None


class Extraction(BaseModel):
    """What was read off the bill, before classification. Every field is optional."""

    vendor: str | None = None
    bill_date: date | None = None
    invoice_number: str | None = None
    currency: str | None = None
    total: Decimal | None = None
    subtotal: Decimal | None = None
    gstin: str | None = None
    cgst: Decimal | None = None
    sgst: Decimal | None = None
    igst: Decimal | None = None
    payment_mode: str | None = None
    line_items: list[ExtractedLineItem] = []
    language: str | None = None
    suggested_category: Category | None = None
    is_handwritten: bool | None = None
    raw_text: str | None = None


class CloudExtractOut(BaseModel):
    extraction: Extraction
    source: ExtractionSource
    remaining_today: int


# ---------- expenses ----------


class ExpenseLine(BaseModel):
    """One row on the form. A bill split into hotel + food becomes two lines."""

    category: Category
    amount_original: PositiveMoney
    description: ShortText = ""


class ExpenseIn(BaseModel):
    trip_id: int | None = None
    receipt_id: int | None = None
    bill_date: date
    paid_to: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    project_client: ShortText = ""
    bill_available: bool = True
    currency: CurrencyCode = "INR"
    fx_rate: Annotated[Decimal, Field(gt=0, max_digits=14, decimal_places=6)] = Decimal("1")
    payment_mode: Annotated[str, StringConstraints(strip_whitespace=True, max_length=32)] = ""
    invoice_number: Annotated[str, StringConstraints(strip_whitespace=True, max_length=64)] = ""
    gstin: Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, max_length=15)] = ""
    cgst: OptionalMoney = None
    sgst: OptionalMoney = None
    igst: OptionalMoney = None
    extraction: dict[str, Any] = {}
    extraction_source: ExtractionSource = ExtractionSource.MANUAL
    lines: Annotated[list[ExpenseLine], Field(min_length=1, max_length=5)]
    submit: bool = False

    @field_validator("bill_date")
    @classmethod
    def _not_future(cls, value: date) -> date:
        if value > date.today():
            raise ValueError("Bill date cannot be in the future.")
        return value

    @model_validator(mode="after")
    def _inr_rate(self) -> "ExpenseIn":
        if self.currency == "INR":
            self.fx_rate = Decimal("1")
        return self


class ExpenseUpdate(BaseModel):
    trip_id: int | None = None
    bill_date: date
    paid_to: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    project_client: ShortText = ""
    description: ShortText = ""
    category: Category
    bill_available: bool = True
    currency: CurrencyCode = "INR"
    amount_original: PositiveMoney
    fx_rate: Annotated[Decimal, Field(gt=0, max_digits=14, decimal_places=6)] = Decimal("1")
    payment_mode: Annotated[str, StringConstraints(strip_whitespace=True, max_length=32)] = ""
    invoice_number: Annotated[str, StringConstraints(strip_whitespace=True, max_length=64)] = ""
    gstin: Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, max_length=15)] = ""
    cgst: OptionalMoney = None
    sgst: OptionalMoney = None
    igst: OptionalMoney = None

    @model_validator(mode="after")
    def _inr_rate(self) -> "ExpenseUpdate":
        if self.currency == "INR":
            self.fx_rate = Decimal("1")
        return self


class ExpenseOut(ORM):
    id: int
    user_id: int
    owner_name: str = ""
    trip_id: int | None
    trip_name: str | None = None
    status: ExpenseStatus
    bill_date: date
    paid_to: str
    project_client: str
    description: str
    category: Category
    bill_available: bool
    currency: str
    amount_original: Decimal
    fx_rate: Decimal
    amount_inr: Decimal
    payment_mode: str
    invoice_number: str
    gstin: str
    cgst: Decimal | None
    sgst: Decimal | None
    igst: Decimal | None
    extraction: dict[str, Any]
    extraction_source: ExtractionSource
    receipt_id: int | None
    receipt_mime: str | None = None
    split_group: str | None
    possible_duplicate_of: int | None
    review_note: str
    payment_reference: str
    submitted_at: datetime | None
    reviewed_at: datetime | None
    paid_at: date | None
    created_at: datetime
    updated_at: datetime


class ExpenseCreateOut(BaseModel):
    expenses: list[ExpenseOut]
    warnings: list[str]


class ReviewIn(BaseModel):
    action: Annotated[str, StringConstraints(pattern=r"^(approve|reject|send_back)$")]
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""

    @model_validator(mode="after")
    def _note_needed(self) -> "ReviewIn":
        if self.action in {"reject", "send_back"} and not self.note:
            raise ValueError("Add a note so the employee knows why.")
        return self


class MarkPaidIn(BaseModel):
    paid_at: date
    payment_reference: Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)] = ""


class BulkIds(BaseModel):
    ids: Annotated[list[int], Field(min_length=1, max_length=500)]


class MonthSummary(BaseModel):
    month: str
    total_inr: Decimal
    by_status: dict[str, Decimal]
    count: int
    excel_rows: int
    row_limit: int


class FxOut(BaseModel):
    currency: str
    date: date
    rate: Decimal
    source: str
