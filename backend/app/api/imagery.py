"""Satellite scene discovery and imagery rendering."""

from __future__ import annotations

import asyncio
import logging

from fastapi import APIRouter, HTTPException

from app.config import settings
from app.schemas.requests import ImageryProcessIn, ImagerySearchIn
from app.services import copernicus_service, landsat_service, nasa_gibs_service, sentinelhub_service
from app.services.environmental_analysis import find_scene, single_index
from app.services.imagery_processor import (
    INDEX_META,
    RasterReadError,
    false_colour,
    read_scene,
    required_bands,
    true_colour,
)
from app.utils.geo import GeometryError, grid_shape, normalize_aoi
from app.utils.imaging import png_bytes_to_base64, rgb_to_png_base64

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/imagery", tags=["imagery"])


@router.post("/search")
async def search_scenes(body: ImagerySearchIn):
    try:
        aoi = normalize_aoi(body.aoi.model_dump(exclude_none=True))
    except GeometryError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    start, end = body.period.start.isoformat(), body.period.end.isoformat()
    if body.source == "landsat":
        scenes = await landsat_service.search_landsat(
            aoi["bbox"], start, end, cloud_max=body.cloud_max, limit=body.limit
        )
        source = "USGS Landsat Collection 2 Level-2 (via Earth Search STAC)"
    else:
        scenes = await copernicus_service.search_sentinel2(
            aoi["bbox"],
            start,
            end,
            cloud_max=body.cloud_max,
            limit=body.limit,
            catalogue=body.source,
        )
        source = (
            "Copernicus Data Space Ecosystem STAC"
            if body.source == "cdse"
            else "Copernicus Sentinel-2 L2A via Earth Search STAC (AWS open data)"
        )

    return {
        "source": source,
        "bbox": aoi["bbox"],
        "period": {"start": start, "end": end},
        "cloud_max": body.cloud_max,
        "count": len(scenes),
        "scenes": [scene.as_dict() for scene in scenes],
        "note": (
            "Scene metadata is live from the STAC catalogue. Pixel processing happens in "
            "/api/imagery/process and /api/comparison."
        )
    }


@router.post("/process")
async def process_imagery(body: ImageryProcessIn):
    try:
        aoi = normalize_aoi(body.aoi.model_dump(exclude_none=True))
    except GeometryError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    start, end = body.period.start.isoformat(), body.period.end.isoformat()

    if body.mode in INDEX_META:
        return await single_index(
            aoi,
            {"start": start, "end": end},
            body.mode,
            cloud_max=body.cloud_max,
        )

    scene, warnings = await find_scene(aoi["bbox"], start, end, cloud_max=body.cloud_max)
    width, height = grid_shape(aoi["bbox"], scene.resolution_m or 10)

    if body.mode in ("truecolor", "falsecolor") and sentinelhub_service.sentinelhub.enabled:
        try:
            payload = await sentinelhub_service.sentinelhub.render(
                body.mode,
                aoi["bbox"],
                start,
                end,
                width=min(width, body.width),
                height=min(height, body.height),
            )
            return {
                "mode": body.mode,
                "image": png_bytes_to_base64(payload),
                "bbox": aoi["bbox"],
                "location": aoi,
                "scene": scene.as_dict(),
                "source": "Sentinel Hub Process API (Sentinel-2 L2A mosaic)",
                "warnings": warnings,
            }
        except Exception as exc:  # noqa: BLE001
            logger.warning("Sentinel Hub render failed: %s", exc)
            warnings.append("Sentinel Hub rendering was unavailable; used the cloud COG composite.")

    try:
        bands = required_bands([], include_rgb=True)
        if body.mode == "falsecolor":
            bands.update({"nir", "red", "green"})
        data = await asyncio.to_thread(read_scene, scene, aoi["bbox"], bands, width, height)
    except RasterReadError as exc:
        image, effective = await nasa_gibs_service.snapshot(
            aoi["bbox"], scene.acquired_date, width=body.width, height=body.height
        )
        return {
            "mode": body.mode,
            "image": image,
            "bbox": aoi["bbox"],
            "location": aoi,
            "scene": scene.as_dict(),
            "source": f"NASA GIBS MODIS Terra true colour ({effective}) - visual fallback",
            "warnings": warnings + [str(exc)],
            "index_available": False,
        }

    rgb = false_colour(data) if body.mode == "falsecolor" else true_colour(data)
    if rgb is None:
        raise HTTPException(status_code=422, detail="This scene lacks the bands needed for rendering.")

    return {
        "mode": body.mode,
        "image": rgb_to_png_base64(rgb, settings.index_preview_px),
        "bbox": aoi["bbox"],
        "location": aoi,
        "scene": scene.as_dict(),
        "source": "Sentinel-2 L2A cloud-optimised GeoTIFF (computed composite)",
        "warnings": warnings + data.warnings,
        "index_available": True,
    }


@router.get("/layers")
async def layers():
    """Map basemaps and visualisation layers (all keyless, live tiles)."""
    return {
        "gibs": nasa_gibs_service.layer_catalog(),
        "sentinel_hub_configured": sentinelhub_service.sentinelhub.enabled,
        "attribution": "Imagery: NASA GIBS / EOSDIS; Copernicus Sentinel-2; USGS Landsat",
    }
