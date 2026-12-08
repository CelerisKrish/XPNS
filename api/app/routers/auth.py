"""Sign in with the email and password the founder issued. There is no sign-up."""

import time
from collections import defaultdict, deque

from fastapi import APIRouter, HTTPException, Request, Response, status
from sqlalchemy import func, select

from app.core.config import get_settings
from app.core.security import COOKIE_NAME, create_token, hash_password, verify_password
from app.deps import CurrentUser, DbSession
from app.models import User
from app.schemas import LoginIn, LoginOut, PasswordChange, UserOut

router = APIRouter(prefix="/auth", tags=["auth"])

_WINDOW_SECONDS = 15 * 60
_MAX_ATTEMPTS = 5
_failures: dict[str, deque[float]] = defaultdict(deque)
# Hash used when the email is unknown, so timing does not reveal which emails exist.
_DUMMY_HASH = hash_password("timing-equaliser-not-a-real-password")


def _throttle_key(request: Request, email: str) -> str:
    client = request.client.host if request.client else "unknown"
    return f"{client}|{email}"


def _too_many(key: str) -> bool:
    attempts = _failures[key]
    cutoff = time.monotonic() - _WINDOW_SECONDS
    while attempts and attempts[0] < cutoff:
        attempts.popleft()
    return len(attempts) >= _MAX_ATTEMPTS


def set_session_cookie(response: Response, token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        COOKIE_NAME,
        token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=settings.session_hours * 3600,
        path="/",
    )


@router.post("/login", response_model=LoginOut)
def login(payload: LoginIn, request: Request, response: Response, db: DbSession) -> LoginOut:
    email = payload.email.lower()
    key = _throttle_key(request, email)
    if _too_many(key):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many attempts. Please wait 15 minutes.")

    user = db.scalars(select(User).where(func.lower(User.email) == email)).first()
    valid = verify_password(payload.password, user.password_hash if user else _DUMMY_HASH)
    if user is None or not valid or not user.is_active:
        _failures[key].append(time.monotonic())
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Email or password is incorrect.")

    _failures.pop(key, None)
    token = create_token(user.id, user.token_version)
    set_session_cookie(response, token)
    return LoginOut(user=UserOut.model_validate(user), token=token)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(response: Response) -> None:
    response.delete_cookie(COOKIE_NAME, path="/")


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> User:
    return user


@router.post("/password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(payload: PasswordChange, response: Response, user: CurrentUser, db: DbSession) -> None:
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Your current password is incorrect.")
    user.password_hash = hash_password(payload.new_password)
    user.token_version += 1
    db.commit()
    set_session_cookie(response, create_token(user.id, user.token_version))
