"""Trips (site visits) group bills; cash advances are recorded by the founder."""

from decimal import Decimal

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select

from app.deps import AdminUser, CurrentUser, DbSession
from app.models import CashAdvance, Expense, ExpenseStatus, Trip, User
from app.schemas import AdvanceIn, AdvanceOut, TripIn, TripOut, TripSummary
from app.services.access import ensure_can_view, scope_to_user, target_user_id

router = APIRouter(tags=["trips"])


def _get_trip(db: DbSession, trip_id: int, user: User) -> Trip:
    trip = db.get(Trip, trip_id)
    if trip is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Trip not found.")
    ensure_can_view(user, trip.user_id)
    return trip


def _summaries(db: DbSession, trips: list[Trip]) -> list[TripSummary]:
    ids = [t.id for t in trips]
    totals = dict(
        db.execute(
            select(Expense.trip_id, func.coalesce(func.sum(Expense.amount_inr), 0))
            .where(Expense.trip_id.in_(ids), Expense.status != ExpenseStatus.REJECTED)
            .group_by(Expense.trip_id)
        ).all()
    )
    counts = dict(
        db.execute(select(Expense.trip_id, func.count()).where(Expense.trip_id.in_(ids)).group_by(Expense.trip_id)).all()
    )
    advances = dict(
        db.execute(
            select(CashAdvance.trip_id, func.coalesce(func.sum(CashAdvance.amount_inr), 0))
            .where(CashAdvance.trip_id.in_(ids))
            .group_by(CashAdvance.trip_id)
        ).all()
    )
    return [
        TripSummary(
            **TripOut.model_validate(t).model_dump(),
            expense_count=counts.get(t.id, 0),
            total_inr=Decimal(str(totals.get(t.id, 0))),
            advance_inr=Decimal(str(advances.get(t.id, 0))),
            owner_name=t.user.full_name,
        )
        for t in trips
    ]


@router.get("/trips", response_model=list[TripSummary])
def list_trips(user: CurrentUser, db: DbSession, user_id: int | None = None) -> list[TripSummary]:
    query = scope_to_user(select(Trip), Trip, user).order_by(Trip.start_date.desc())
    if user_id is not None:
        query = query.where(Trip.user_id == target_user_id(user, user_id))
    return _summaries(db, list(db.scalars(query)))


@router.post("/trips", response_model=TripOut, status_code=status.HTTP_201_CREATED)
def create_trip(payload: TripIn, user: CurrentUser, db: DbSession) -> Trip:
    trip = Trip(user_id=user.id, **payload.model_dump())
    db.add(trip)
    db.commit()
    return trip


@router.get("/trips/{trip_id}", response_model=TripSummary)
def get_trip(trip_id: int, user: CurrentUser, db: DbSession) -> TripSummary:
    return _summaries(db, [_get_trip(db, trip_id, user)])[0]


@router.put("/trips/{trip_id}", response_model=TripOut)
def update_trip(trip_id: int, payload: TripIn, user: CurrentUser, db: DbSession) -> Trip:
    trip = _get_trip(db, trip_id, user)
    if trip.user_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the person who made this trip can edit it.")
    for field, value in payload.model_dump().items():
        setattr(trip, field, value)
    db.commit()
    return trip


@router.delete("/trips/{trip_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_trip(trip_id: int, user: CurrentUser, db: DbSession) -> None:
    trip = _get_trip(db, trip_id, user)
    if trip.user_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the person who made this trip can delete it.")
    has_bills = db.scalar(select(func.count()).select_from(Expense).where(Expense.trip_id == trip.id))
    has_advances = db.scalar(select(func.count()).select_from(CashAdvance).where(CashAdvance.trip_id == trip.id))
    if has_bills or has_advances:
        raise HTTPException(status.HTTP_409_CONFLICT, "This trip has bills or advances. Remove them first.")
    db.delete(trip)
    db.commit()


@router.get("/advances", response_model=list[AdvanceOut])
def list_advances(user: CurrentUser, db: DbSession, user_id: int | None = None, trip_id: int | None = None) -> list[CashAdvance]:
    query = scope_to_user(select(CashAdvance), CashAdvance, user).order_by(CashAdvance.given_on.desc())
    if user_id is not None:
        query = query.where(CashAdvance.user_id == target_user_id(user, user_id))
    if trip_id is not None:
        query = query.where(CashAdvance.trip_id == trip_id)
    return list(db.scalars(query))


@router.post("/advances", response_model=AdvanceOut, status_code=status.HTTP_201_CREATED)
def record_advance(payload: AdvanceIn, admin: AdminUser, db: DbSession) -> CashAdvance:
    if db.get(User, payload.user_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Person not found.")
    if payload.trip_id is not None:
        trip = db.get(Trip, payload.trip_id)
        if trip is None or trip.user_id != payload.user_id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "That trip does not belong to this person.")
    advance = CashAdvance(**payload.model_dump(), recorded_by_id=admin.id)
    db.add(advance)
    db.commit()
    return advance


@router.delete("/advances/{advance_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_advance(advance_id: int, _: AdminUser, db: DbSession) -> None:
    advance = db.get(CashAdvance, advance_id)
    if advance is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Advance not found.")
    db.delete(advance)
    db.commit()
