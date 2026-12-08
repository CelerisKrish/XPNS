"""Request dependencies: who is signed in, and are they allowed."""

from typing import Annotated

from fastapi import Depends, Header, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.security import COOKIE_NAME, decode_token
from app.models import Role, User

DbSession = Annotated[Session, Depends(get_db)]


def _token_from(request: Request, authorization: str | None) -> str | None:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    return request.cookies.get(COOKIE_NAME)


def current_user(
    request: Request,
    db: DbSession,
    authorization: Annotated[str | None, Header()] = None,
) -> User:
    unauthorised = HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in.")
    token = _token_from(request, authorization)
    if not token:
        raise unauthorised
    decoded = decode_token(token)
    if decoded is None:
        raise unauthorised
    user_id, version = decoded
    user = db.get(User, user_id)
    if user is None or not user.is_active or user.token_version != version:
        raise unauthorised
    return user


def admin_user(user: Annotated[User, Depends(current_user)]) -> User:
    if user.role != Role.ADMIN:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the founder can do this.")
    return user


CurrentUser = Annotated[User, Depends(current_user)]
AdminUser = Annotated[User, Depends(admin_user)]
