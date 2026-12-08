"""XPNS API."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.core.db import Base, engine
from app.routers import auth, expenses, exports, trips, users


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    # Creates missing tables. Replace with Alembic migrations once the production database is chosen.
    Base.metadata.create_all(engine)
    yield


app = FastAPI(title="XPNS API", version="0.1.0", lifespan=lifespan)

for module in (auth, users, trips, expenses, exports):
    app.include_router(module.router, prefix="/api")


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
