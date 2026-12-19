"""TerraSentinel API application."""

from __future__ import annotations

import logging
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.api import (
    community,
    comparison,
    early_warning,
    environmental,
    forecast,
    imagery,
    indicators,
    insights,
    intelligence,
    locations,
    projects,
    reports,
)
from app.config import settings
from app.database.session import SessionLocal, init_db
from app.seed import seed_if_empty
from app.services.environmental_analysis import ImageryUnavailable
from app.services.http import UpstreamError, close_client
from app.services.imagery_processor import RasterReadError
from app.utils.geo import GeometryError

logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format="%(asctime)s %(levelname)s %(name)s :: %(message)s",
)
logger = logging.getLogger("terrasentinel")


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    try:
        with SessionLocal() as db:
            seeded = seed_if_empty(db)
            if seeded:
                logger.info("Dataset seeded: %s", seeded)
    except Exception as exc:  # noqa: BLE001 - seeding must never block the API
        logger.exception("Dataset seeding failed: %s", exc)
    logger.info(
        "TerraSentinel API starting | env=%s | sentinel_hub=%s | llm=%s",
        settings.app_env,
        "configured" if settings.sentinelhub_enabled else "not configured",
        "configured" if settings.llm_enabled else "rule-based",
    )
    yield
    await close_client()


app = FastAPI(
    title="TerraSentinel API",
    version="1.0.0",
    description=(
        "Environmental intelligence platform: satellite change detection "
        "(Sentinel-2 / Landsat, NDVI/NDWI/MNDWI) plus water-quality risk analysis, "
        "pollution hotspots, community reporting and explainable AI risk intelligence. "
        "Sample datasets are labelled as such on every response."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["*"],
    max_age=600,
)

_rate_buckets: dict[str, deque[float]] = defaultdict(deque)


@app.middleware("http")
async def middleware(request: Request, call_next):
    started = time.perf_counter()
    client = request.client.host if request.client else "unknown"

    if request.url.path.startswith("/api/") and request.method != "OPTIONS":
        bucket = _rate_buckets[client]
        now = time.time()
        while bucket and now - bucket[0] > 60:
            bucket.popleft()
        if len(bucket) >= settings.rate_limit_per_minute:
            return JSONResponse(
                status_code=429,
                content={
                    "detail": "Rate limit reached. Slow down - satellite processing is expensive.",
                    "limit_per_minute": settings.rate_limit_per_minute,
                },
            )
        bucket.append(now)

    response = await call_next(request)
    response.headers["X-Response-Time-ms"] = f"{(time.perf_counter() - started) * 1000:.0f}"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    if request.url.path.startswith("/api/"):
        logger.info(
            "%s %s -> %s (%.0fms)",
            request.method,
            request.url.path,
            response.status_code,
            (time.perf_counter() - started) * 1000,
        )
    return response


@app.exception_handler(GeometryError)
async def geometry_error_handler(_request: Request, exc: GeometryError):
    return JSONResponse(status_code=422, content={"detail": str(exc), "type": "geometry"})


@app.exception_handler(ImageryUnavailable)
async def imagery_error_handler(_request: Request, exc: ImageryUnavailable):
    return JSONResponse(
        status_code=422,
        content={
            "detail": str(exc),
            "type": "imagery_unavailable",
            "hint": "Try a wider date window, another season, or a different area.",
        },
    )


@app.exception_handler(RasterReadError)
async def raster_error_handler(_request: Request, exc: RasterReadError):
    return JSONResponse(
        status_code=502,
        content={
            "detail": str(exc),
            "type": "raster_error",
            "hint": "The upstream imagery store could not be read. Retry in a moment.",
        },
    )


@app.exception_handler(UpstreamError)
async def upstream_error_handler(_request: Request, exc: UpstreamError):
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "detail": str(exc),
            "type": "upstream_error",
            "hint": "An external satellite data provider did not respond as expected.",
        },
    )


@app.exception_handler(Exception)
async def unexpected_error_handler(_request: Request, exc: Exception):
    logger.exception("Unhandled error: %s", exc)
    return JSONResponse(
        status_code=500,
        content={
            "detail": "Unexpected server error while processing the request.",
            "type": "internal_error",
        },
    )


# Registration order matters: the PDF export router must precede the community
# router so /api/exports* resolves to PDFs and /api/reports* to community reports.
for module in (
    reports,
    community,
    environmental,
    intelligence,
    locations,
    imagery,
    comparison,
    indicators,
    insights,
    projects,
    forecast,
    early_warning,
):
    app.include_router(module.router)


@app.get("/api/health", tags=["system"])
async def health():
    database_ok = True
    database_error = None
    try:
        with SessionLocal() as db:
            db.execute(text("SELECT 1"))
    except Exception as exc:  # noqa: BLE001
        database_ok = False
        database_error = type(exc).__name__
        logger.error("Database health check failed: %s", exc)

    return {
        "status": "ok" if database_ok else "degraded",
        "service": "terrasentinel-api",
        "version": "1.0.0",
        "environment": settings.app_env,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "database": {
            "connected": database_ok,
            "engine": "postgresql" if settings.resolved_database_url.startswith("postgres") else "sqlite",
            "error": database_error,
        },
        "providers": {
            "sentinel_2_stac": {"status": "available", "auth": "none"},
            "landsat_stac": {"status": "available", "auth": "none"},
            "nasa_gibs": {"status": "available", "auth": "none"},
            "sentinel_hub_process_api": {
                "status": "configured" if settings.sentinelhub_enabled else "not_configured",
                "auth": "oauth2",
            },
            "llm": {
                "status": "configured" if settings.llm_enabled else "rule_based_fallback",
                "model": settings.llm_model if settings.llm_enabled else None,
            },
        },
        "limits": {
            "max_aoi_size_km": settings.max_aoi_size_km,
            "max_raster_pixels": settings.max_raster_pixels,
            "rate_limit_per_minute": settings.rate_limit_per_minute,
        },
    }


@app.get("/api/meta", tags=["system"])
async def meta():
    """Capabilities advertised to the frontend so the UI never lies about live data."""
    return {
        "name": "TerraSentinel",
        "capabilities": {
            "live_satellite_processing": True,
            "providers": [
                "Copernicus Sentinel-2 L2A (Earth Search STAC, AWS open data)",
                "USGS Landsat Collection 2 Level-2",
                "NASA GIBS visualisation layers",
                "Sentinel Hub Process API (optional, OAuth)",
            ],
            "indices": ["ndvi", "ndwi", "mndwi"],
            "change_detection": True,
            "ai_insights": "llm" if settings.llm_enabled else "rule-based fallback",
            "reports": "pdf",
            "risk_forecast": "linear trend on weekly risk scores, labelled as forecast",
            "early_warnings": True,
            "copilot": "deterministic over stored data",
        },
        "notes": [
            "Index statistics are computed from satellite pixels at request time.",
            "AI explanations are grounded in those statistics; when no LLM is configured a "
            "deterministic summary is returned instead and labelled as such.",
        ],
    }
