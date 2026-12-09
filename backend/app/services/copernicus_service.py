"""Copernicus Sentinel-2 scene discovery.

Primary catalogue: Earth Search (Element 84) STAC API, which serves the same
Copernicus Sentinel-2 L2A archive as COGs on AWS open data, anonymously.

Secondary catalogue: the Copernicus Data Space Ecosystem STAC API, used for
metadata search when reachable. Sentinel Hub rendering lives in
``sentinelhub_service``.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

from app.config import settings
from app.services.http import UpstreamError, request_json
from app.services.scene import SceneRecord

logger = logging.getLogger(__name__)

S2_COLLECTION = "sentinel-2-l2a"
S2_ASSETS = ["blue", "green", "red", "nir", "nir08", "swir16", "swir22", "scl", "visual"]


def _parse_dt(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


def _item_to_scene(item: dict[str, Any], provider: str) -> SceneRecord:
    assets = {
        key: asset.get("href", "")
        for key, asset in (item.get("assets") or {}).items()
        if key in S2_ASSETS and asset.get("href")
    }
    props = dict(item.get("properties") or {})
    gsd = props.get("gsd") or 10
    props["asset_transforms"] = {
        key: asset.get("proj:transform")
        for key, asset in (item.get("assets") or {}).items()
        if asset.get("proj:transform")
    }
    return SceneRecord(
        id=item.get("id", ""),
        provider=provider,
        collection=item.get("collection") or S2_COLLECTION,
        acquired_at=_parse_dt(props.get("datetime")),
        cloud_cover=props.get("eo:cloud_cover"),
        platform=props.get("platform") or "Sentinel-2",
        bbox=item.get("bbox") or [0, 0, 0, 0],
        assets=assets,
        properties=props,
        resolution_m=float(gsd) if isinstance(gsd, (int, float)) else 10.0,
    )


async def search_sentinel2(
    bbox: list[float],
    start: str,
    end: str,
    *,
    cloud_max: float = 40.0,
    limit: int = 12,
    catalogue: str = "earth-search",
) -> list[SceneRecord]:
    if catalogue == "cdse":
        return await _search_cdse(bbox, start, end, cloud_max=cloud_max, limit=limit)

    payload = {
        "collections": [S2_COLLECTION],
        "bbox": bbox,
        "datetime": f"{start}T00:00:00Z/{end}T23:59:59Z",
        "limit": limit,
        "query": {"eo:cloud_cover": {"lt": cloud_max}},
        "sortby": [{"field": "properties.eo:cloud_cover", "direction": "asc"}],
    }
    data = await request_json(
        "POST", f"{settings.earth_search_stac_url}/search", json_body=payload
    )
    scenes = [_item_to_scene(item, "Earth Search (Copernicus Sentinel-2 L2A)") for item in data.get("features", [])]
    logger.info("Sentinel-2 search returned %s scenes for %s..%s", len(scenes), start, end)
    return scenes


async def _search_cdse(
    bbox: list[float], start: str, end: str, *, cloud_max: float, limit: int
) -> list[SceneRecord]:
    payload = {
        "collections": [S2_COLLECTION],
        "bbox": bbox,
        "datetime": f"{start}T00:00:00Z/{end}T23:59:59Z",
        "limit": limit,
        "filter": f"eo:cloud_cover < {cloud_max}",
    }
    try:
        data = await request_json(
            "POST", f"{settings.cdse_stac_url}/search", json_body=payload, retries=1
        )
    except UpstreamError as exc:
        logger.warning("CDSE catalogue search failed (%s); using Earth Search", exc)
        return await search_sentinel2(bbox, start, end, cloud_max=cloud_max, limit=limit)
    return [
        _item_to_scene(item, "Copernicus Data Space Ecosystem")
        for item in data.get("features", [])
    ]


def default_window(days: int = 30) -> tuple[str, str]:
    end = datetime.now(timezone.utc).date()
    start = end.fromordinal(end.toordinal() - days)
    return start.isoformat(), end.isoformat()


__all__ = ["S2_COLLECTION", "default_window", "search_sentinel2"]
