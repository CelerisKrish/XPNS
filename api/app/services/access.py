"""Privacy rules: employees see only their own records; the founder sees everyone's."""

from fastapi import HTTPException, status
from sqlalchemy import Select

from app.models import Role, User


def is_admin(user: User) -> bool:
    return user.role == Role.ADMIN


def scope_to_user[T](query: Select[T], model: type, user: User) -> Select[T]:
    if is_admin(user):
        return query
    return query.where(model.user_id == user.id)  # type: ignore[attr-defined]


def ensure_can_view(user: User, owner_id: int) -> None:
    # 404 rather than 403, so ids of other people's records are not confirmed.
    if not is_admin(user) and owner_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found.")


def target_user_id(user: User, requested: int | None) -> int:
    """Which person's data a request is about. Employees can only ask for their own."""
    if requested is None or requested == user.id:
        return user.id
    if not is_admin(user):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found.")
    return requested
