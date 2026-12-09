"""Environmental indicator endpoints (NDVI / NDWI / MNDWI + time series)."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.schemas.requests import IndexName, SingleIndexIn, TimeseriesIn
from app.services.environmental_analysis import single_index, timeseries
from app.utils.geo import GeometryError, normalize_aoi

router = APIRouter(prefix="/api/indicators", tags=["indicators"])

INDEX_DEFINITIONS = {
    "ndvi": {
        "label": "NDVI",
        "name": "Normalized Difference Vegetation Index",
        "formula": "(NIR - Red) / (NIR + Red)",
        "bands": "Sentinel-2 B08 (NIR), B04 (Red)",
        "interpretation": (
            "Higher values indicate greener, denser or healthier vegetation; values near zero "
            "indicate bare soil, built-up surfaces or senescent vegetation; negative values "
            "indicate water, snow or cloud."
        ),
        "reference": "Rouse et al. (1974)",
    },
    "ndwi": {
        "label": "NDWI",
        "name": "Normalized Difference Water Index",
        "formula": "(Green - NIR) / (Green + NIR)",
        "bands": "Sentinel-2 B03 (Green), B08 (NIR)",
        "interpretation": (
            "Positive values generally indicate open surface water; values near zero indicate "
            "wet soil or mixed surfaces."
        ),
        "reference": "McFeeters (1996)",
    },
    "mndwi": {
        "label": "MNDWI",
        "name": "Modified Normalized Difference Water Index",
        "formula": "(Green - SWIR) / (Green + SWIR)",
        "bands": "Sentinel-2 B03 (Green), B11 (SWIR1)",
        "interpretation": (
            "Separates water from built-up land better than NDWI; commonly used for surface-water "
            "mapping and shoreline change."
        ),
        "reference": "Xu (2006)",
    },
}


@router.get("/definitions")
async def definitions():
    return {
        "indices": INDEX_DEFINITIONS,
        "threshold_note": (
            "Thresholds are configurable heuristics. An index threshold flags a candidate for "
            "investigation; it does not by itself prove a real-world environmental event."
        ),
    }


async def _single(index: IndexName, body: SingleIndexIn) -> dict:
    try:
        aoi = normalize_aoi(body.aoi.model_dump(exclude_none=True))
    except GeometryError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    result = await single_index(
        aoi,
        {"start": body.period.start.isoformat(), "end": body.period.end.isoformat()},
        index,
        cloud_max=body.cloud_max,
    )
    result["definition"] = INDEX_DEFINITIONS[index]
    return result


@router.post("/ndvi")
async def ndvi_index(body: SingleIndexIn):
    return await _single("ndvi", body)


@router.post("/ndwi")
async def ndwi_index(body: SingleIndexIn):
    return await _single("ndwi", body)


@router.post("/mndwi")
async def mndwi_index(body: SingleIndexIn):
    return await _single("mndwi", body)


@router.post("/timeseries")
async def index_timeseries(body: TimeseriesIn):
    try:
        aoi = normalize_aoi(body.aoi.model_dump(exclude_none=True))
    except GeometryError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return await timeseries(
        aoi,
        body.index,
        months=body.months,
        end=body.end.isoformat() if body.end else None,
        cloud_max=body.cloud_max,
    )
