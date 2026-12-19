"""Predictive risk forecast endpoint: GET /api/risk-forecast."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.ml.forecast import MAX_HORIZON_WEEKS, forecast_risk
from app.services import cache as ttl_cache

router = APIRouter(prefix="/api", tags=["forecast"])


@router.get("/risk-forecast", tags=["forecast"])
async def risk_forecast(
    location_id: int | None = Query(None, ge=1),
    horizon_weeks: int = Query(4, ge=1, le=MAX_HORIZON_WEEKS),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Observed weekly risk plus a labelled linear-trend forecast."""
    key = f"risk-forecast:{location_id}:{horizon_weeks}"
    cached = ttl_cache.get(key)
    if cached is not None:
        return cached
    try:
        payload = forecast_risk(db, location_id=location_id, horizon_weeks=horizon_weeks)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return ttl_cache.set(key, payload, 60)
