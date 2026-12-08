import os
import tempfile
from collections.abc import Iterator
from pathlib import Path

_tmp = Path(tempfile.mkdtemp(prefix="xpns-test-"))
os.environ["DATABASE_URL"] = f"sqlite:///{(_tmp / 'test.db').as_posix()}"
os.environ["STORAGE_DIR"] = str(_tmp / "storage")
os.environ["TEMPLATE_PATH"] = str(_tmp / "template.xlsx")
os.environ["GEMINI_ENABLED"] = "false"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.db import Base, SessionLocal, engine  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Role, User  # noqa: E402
from app.routers import auth  # noqa: E402
from tests.template_builder import build  # noqa: E402

PASSWORD = "test-password-123"
build(Path(os.environ["TEMPLATE_PATH"]))


@pytest.fixture(autouse=True)
def fresh_db() -> Iterator[None]:
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    auth._failures.clear()
    with SessionLocal() as db:
        db.add_all(
            [
                User(email="founder@xpns.test", full_name="Founder", role=Role.ADMIN, password_hash=hash_password(PASSWORD)),
                User(
                    email="asha@xpns.test",
                    full_name="Asha Verma",
                    designation="Engineer",
                    reporting_manager="Founder",
                    password_hash=hash_password(PASSWORD),
                ),
                User(email="rohan@xpns.test", full_name="Rohan Mehta", password_hash=hash_password(PASSWORD)),
            ]
        )
        db.commit()
    yield


def client_for(email: str) -> TestClient:
    client = TestClient(app)
    response = client.post("/api/auth/login", json={"email": email, "password": PASSWORD})
    assert response.status_code == 200, response.text
    return client


@pytest.fixture
def founder() -> TestClient:
    return client_for("founder@xpns.test")


@pytest.fixture
def asha() -> TestClient:
    return client_for("asha@xpns.test")


@pytest.fixture
def rohan() -> TestClient:
    return client_for("rohan@xpns.test")
