"""SQLAlchemy engine/session wiring.

Defaults to SQLite for zero-setup local runs; set DATABASE_URL to a
``postgresql+psycopg://`` DSN to use PostgreSQL + PostGIS (docker-compose.yml
provisions PostGIS and runs the migration in ``database/migrations``).
"""

from __future__ import annotations

import logging

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.config import settings

logger = logging.getLogger(__name__)

_url = settings.resolved_database_url
_is_sqlite = _url.startswith("sqlite")

engine = create_engine(
    _url,
    future=True,
    pool_pre_ping=not _is_sqlite,
    connect_args={"check_same_thread": False, "timeout": 30} if _is_sqlite else {},
)

if _is_sqlite:

    @event.listens_for(engine, "connect")
    def _sqlite_pragmas(dbapi_connection, _record):  # pragma: no cover - driver detail
        cur = dbapi_connection.cursor()
        cur.execute("PRAGMA journal_mode=WAL")
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()


SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Create tables, and enable PostGIS when running on PostgreSQL."""
    from app.models import entities  # noqa: F401  (register mappers)

    if not _is_sqlite:
        try:
            with engine.begin() as conn:
                conn.exec_driver_sql("CREATE EXTENSION IF NOT EXISTS postgis")
        except Exception as exc:  # pragma: no cover - depends on server perms
            logger.warning("PostGIS extension could not be created: %s", exc)

    Base.metadata.create_all(bind=engine)
    logger.info("Database ready at %s", _url.split("@")[-1])
