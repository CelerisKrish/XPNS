"""Synthetic demo data for local development only. Never run against real data.

Run: python -m app.seed_demo
Demo accounts (local only): founder@xpns.test, asha@xpns.test, rohan@xpns.test
Demo password for all three: xpns-demo-2026
"""

import sys
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from app.categories import Category
from app.core.config import get_settings
from app.core.db import Base, SessionLocal, engine
from app.core.security import hash_password
from app.models import CashAdvance, Expense, ExpenseStatus, ExtractionSource, Role, StatusEvent, Trip, User

DEMO_PASSWORD = "xpns-demo-2026"


def main() -> None:
    if get_settings().is_production:
        sys.exit("Refusing to seed demo data in production.")
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    pw = hash_password(DEMO_PASSWORD)
    with SessionLocal() as db:
        founder = User(
            email="founder@xpns.test", full_name="Demo Founder", designation="Founder", role=Role.ADMIN, password_hash=pw
        )
        asha = User(
            email="asha@xpns.test",
            full_name="Asha Verma",
            designation="Solutions Engineer",
            reporting_manager="Demo Founder",
            password_hash=pw,
        )
        rohan = User(
            email="rohan@xpns.test",
            full_name="Rohan Mehta",
            designation="Intern",
            reporting_manager="Asha Verma",
            password_hash=pw,
        )
        db.add_all([founder, asha, rohan])
        db.flush()

        today = date.today()
        start = today - timedelta(days=12)
        pune = Trip(
            user_id=asha.id,
            name="Pune client visit",
            project_client="Flowgenix pilot",
            location="Pune",
            start_date=start,
            end_date=start + timedelta(days=2),
            purpose="Pilot rollout workshop",
        )
        surat = Trip(
            user_id=rohan.id,
            name="Surat site survey",
            project_client="HRLY onboarding",
            location="Surat",
            start_date=today - timedelta(days=5),
            end_date=today - timedelta(days=4),
        )
        db.add_all([pune, surat])
        db.flush()
        db.add(
            CashAdvance(
                user_id=asha.id,
                trip_id=pune.id,
                amount_inr=Decimal("5000"),
                given_on=start,
                note="Trip float",
                recorded_by_id=founder.id,
            )
        )

        rows = [
            (
                asha,
                pune,
                start,
                "Hotel Saffron Stay",
                Category.HOTEL,
                "2 nights",
                "4720.00",
                "27AAPFU0939F1ZV",
                ExpenseStatus.APPROVED,
            ),
            (asha, pune, start, "Vaishali Restaurant", Category.TRAVEL_MEALS, "Dinner", "640.00", "", ExpenseStatus.APPROVED),
            (
                asha,
                pune,
                start + timedelta(days=1),
                "Vaishali Restaurant",
                Category.TRAVEL_MEALS,
                "Lunch",
                "410.00",
                "",
                ExpenseStatus.APPROVED,
            ),
            (
                asha,
                pune,
                start + timedelta(days=1),
                "Auto rickshaw",
                Category.TRAVEL_DOMESTIC,
                "Hotel to client office",
                "180.00",
                "",
                ExpenseStatus.SUBMITTED,
            ),
            (
                asha,
                pune,
                start + timedelta(days=2),
                "Indian Railways",
                Category.TRAVEL_DOMESTIC,
                "Return ticket",
                "1265.00",
                "",
                ExpenseStatus.PAID,
            ),
            (
                rohan,
                surat,
                today - timedelta(days=5),
                "Shree Khaman House",
                Category.FOOD_ON_JOB,
                "Lunch on site",
                "220.00",
                "",
                ExpenseStatus.SUBMITTED,
            ),
            (
                rohan,
                surat,
                today - timedelta(days=4),
                "GSRTC",
                Category.TRAVEL_DOMESTIC,
                "Bus fare",
                "310.00",
                "",
                ExpenseStatus.SENT_BACK,
            ),
        ]
        for owner, trip, on, vendor, cat, desc, amount, gstin, state in rows:
            e = Expense(
                user_id=owner.id,
                trip_id=trip.id,
                bill_date=on,
                paid_to=vendor,
                project_client=trip.project_client,
                description=desc,
                category=cat,
                bill_available=cat != Category.TRAVEL_DOMESTIC or vendor != "Auto rickshaw",
                currency="INR",
                amount_original=Decimal(amount),
                fx_rate=Decimal("1"),
                amount_inr=Decimal(amount),
                gstin=gstin,
                extraction_source=ExtractionSource.MANUAL,
                status=state,
                submitted_at=datetime.now(UTC) - timedelta(days=1),
                review_note="Please attach the ticket." if state == ExpenseStatus.SENT_BACK else "",
                payment_reference="UTR-DEMO-0001" if state == ExpenseStatus.PAID else "",
                paid_at=today if state == ExpenseStatus.PAID else None,
            )
            db.add(e)
            db.flush()
            db.add(StatusEvent(expense_id=e.id, actor_id=owner.id, from_status="draft", to_status="submitted"))
        db.commit()
    print("Demo data ready. Sign in with founder@xpns.test / asha@xpns.test / rohan@xpns.test.")


if __name__ == "__main__":
    main()
