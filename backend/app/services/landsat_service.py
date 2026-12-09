"""Landsat Collection 2 Level-2 discovery (USGS data served via Earth Search).

Landsat shares the same STAC API used for Sentinel-2 and provides a longer
historical baseline. Reflectance scaling for C2 L2 is 2.75e-5 with a -0.2
offset; ``imagery_processor`` handles this per collection.
"""

from __future__ import annotations

import logging
from typing import Any

from app.config import settings
from app.services.http import request_json
from app.services.scene import SceneRecord

logger = logging.getLogger(__name__)

LANDSAT_COLLECTION = "landsat-c2-l2"
LANDSAT_ASSETS = ["blue", "green", "red", "nir08", "swir16", "swir22", "qa_pixel", "qa_radsat", "lwir11"]


def _item_to_scene(item: dict[str, Any]) -> SceneRecord:
    assets = {
        key: asset.get("href", "")
        for key, asset in (item.get("assets") or {}).items()
        if key in LANDSAT_ASSETS and asset.get("href")
    }
    props = item.get("properties") or {}
    return SceneRecord(
        id=item.get("id", ""),
        provider="USGS Landsat (Collection 2 Level-2)",
        collection=item.get("collection") or LANDSAT_COLLECTION,
        acquired_at=props.get("datetime") and __import__("datetime").datetime.fromisoformat(
            str(props["datetime"]).replace("Z", "+00:00")
        ),
        cloud_cover=props.get("eo:cloud_cover"),
        platform=props.get("platform") or "Landsat 8/9",
        bbox=item.get("bbox") or [0, 0, 0, 0],
        assets=assets,
        properties=props,
        resolution_m=30.0,
    )


async def search_landsat(
    bbox: list[float], start: str, end: str, *, cloud_max: float = 40.0, limit: int = 10
) -> list[SceneRecord]:
    payload = {
        "collections": [LANDSAT_COLLECTION],
        "bbox": bbox,
        "datetime": f"{start}T00:00:00Z/{end}T23:59:59Z",
        "limit": limit,
        "query": {"eo:cloud_cover": {"lt": cloud_max}},
    }
    data = await request_json(
        "POST", f"{settings.earth_search_stac_url}/search", json_body=payload, retries=1
    )
    scenes = [_item_to_scene(item) for item in data.get("features", [])]
    logger.info("Landsat search returned %s scenes", len(scenes))
    return scenes


__all__ = ["LANDSAT_COLLECTION", "search_landsat"]
