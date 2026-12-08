"""Create the founder's account: python -m app.cli create-admin --email you@company.com --name "Name"

The password is typed at a hidden prompt, never passed on the command line.
"""

import argparse
import getpass
import sys

from sqlalchemy import func, select

from app.core.db import Base, SessionLocal, engine
from app.core.security import hash_password
from app.models import Role, User


def create_admin(email: str, name: str, designation: str) -> None:
    password = getpass.getpass("Password (10+ characters): ")
    if len(password) < 10 or password != getpass.getpass("Repeat password: "):
        sys.exit("Passwords must match and be at least 10 characters.")
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        if db.scalars(select(User).where(func.lower(User.email) == email.lower())).first():
            sys.exit("That email already has an account.")
        db.add(
            User(
                email=email.lower(),
                full_name=name,
                designation=designation,
                role=Role.ADMIN,
                password_hash=hash_password(password),
            )
        )
        db.commit()
    print(f"Founder account created for {email.lower()}.")


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    sub = parser.add_subparsers(dest="command", required=True)
    admin = sub.add_parser("create-admin", help="Create the founder (admin) account")
    admin.add_argument("--email", required=True)
    admin.add_argument("--name", required=True)
    admin.add_argument("--designation", default="Founder")
    args = parser.parse_args()
    if args.command == "create-admin":
        create_admin(args.email, args.name, args.designation)


if __name__ == "__main__":
    main()
