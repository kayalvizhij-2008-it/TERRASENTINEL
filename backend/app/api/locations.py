"""Location search and coordinate validation."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.services.location_service import reverse, search_places
from app.utils.geo import GeometryError, normalize_aoi

router = APIRouter(prefix="/api/locations", tags=["locations"])


@router.get("/search")
async def search(q: str = Query(min_length=2, max_length=120), limit: int = Query(6, ge=1, le=12)):
    results = await search_places(q, limit=limit)
    return {"query": q, "count": len(results), "results": results}


@router.get("/reverse")
async def reverse_geocode(lat: float = Query(ge=-90, le=90), lon: float = Query(ge=-180, le=180)):
    name = await reverse(lat, lon)
    return {"lat": lat, "lon": lon, "display_name": name}


@router.post("/validate")
async def validate(payload: dict):
    try:
        aoi = normalize_aoi(payload.get("aoi", payload))
    except GeometryError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"valid": True, "aoi": aoi}
