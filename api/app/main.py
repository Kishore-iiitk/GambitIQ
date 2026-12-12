"""FastAPI application. Run with:  uvicorn app.main:create_app --factory"""

from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import sessionmaker

from . import models  # noqa: F401  (registers tables on Base.metadata)
from .config import Settings
from .db import Base, make_engine
from .routers import imports, reviews, stats


def create_app(settings: Settings | None = None, http_client: httpx.Client | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    engine = make_engine(settings.database_url)
    Base.metadata.create_all(engine)

    client = http_client or httpx.Client(
        timeout=15.0, follow_redirects=True, headers={"User-Agent": settings.user_agent}
    )

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        yield
        client.close()
        engine.dispose()

    app = FastAPI(title="GambitIQ API", version="0.5.0", lifespan=lifespan)
    app.state.sessionmaker = sessionmaker(engine, expire_on_commit=False)
    app.state.http = client

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_origin_regex=settings.allowed_origin_regex,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
    )
    app.include_router(reviews.router)
    app.include_router(imports.router)
    app.include_router(stats.router)

    @app.get("/health", tags=["meta"])
    def health() -> dict[str, str]:
        return {"status": "ok"}

    return app
