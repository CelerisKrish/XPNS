"""Founder-only account management: issue logins, edit, deactivate, reset passwords."""

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select

from app.core.config import get_settings
from app.core.security import hash_password
from app.deps import AdminUser, DbSession
from app.models import Role, User
from app.schemas import PasswordReset, UserCreate, UserOut, UserUpdate

router = APIRouter(prefix="/users", tags=["users"])


def _check_domain(email: str) -> None:
    domains = get_settings().email_domains
    if domains and email.split("@")[-1].lower() not in domains:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Use a company email address ({', '.join('@' + d for d in domains)}).")


def _get(db: DbSession, user_id: int) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Person not found.")
    return user


@router.get("", response_model=list[UserOut])
def list_users(_: AdminUser, db: DbSession) -> list[User]:
    return list(db.scalars(select(User).order_by(User.is_active.desc(), User.full_name)))


@router.post("", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(payload: UserCreate, _: AdminUser, db: DbSession) -> User:
    email = payload.email.lower()
    _check_domain(email)
    if db.scalars(select(User).where(func.lower(User.email) == email)).first():
        raise HTTPException(status.HTTP_409_CONFLICT, "Someone already has this email.")
    user = User(
        email=email,
        full_name=payload.full_name,
        designation=payload.designation,
        reporting_manager=payload.reporting_manager,
        role=payload.role,
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.commit()
    return user


@router.patch("/{user_id}", response_model=UserOut)
def update_user(user_id: int, payload: UserUpdate, admin: AdminUser, db: DbSession) -> User:
    user = _get(db, user_id)
    changes = payload.model_dump(exclude_unset=True)
    if user.id == admin.id and (changes.get("is_active") is False or changes.get("role") == Role.EMPLOYEE):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "You cannot deactivate or demote your own account.")
    for field, value in changes.items():
        setattr(user, field, value)
    if changes.get("is_active") is False:
        user.token_version += 1  # signs them out everywhere
    db.commit()
    return user


@router.post("/{user_id}/password", status_code=status.HTTP_204_NO_CONTENT)
def reset_password(user_id: int, payload: PasswordReset, _: AdminUser, db: DbSession) -> None:
    user = _get(db, user_id)
    user.password_hash = hash_password(payload.password)
    user.token_version += 1
    db.commit()
