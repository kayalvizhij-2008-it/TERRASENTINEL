"""NASA GIBS (Global Imagery Browse Services) integration.

GIBS is keyless and provides daily global imagery mosaics. TerraSentinel uses
it for map basemaps, date-based visual context imagery, and as a rendering
fallback when no cloud-free Sentinel-2 scene is available. GIBS imagery is a
visualisation product - it is never used to produce numeric index statistics.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any

import asyncio
import logging

from app.config import settings
from app.services import cache as ttl_cache
from app.services.http import get_client, request_bytes

logger = logging.getLogger(__name__)

# GIBS mosaics lag real time by days and some dates have no mosaic at all,
# so "today - 3 days" routinely 404s and the map renders black. The layers
# endpoint probes backwards for the newest date that actually serves tiles
# and caches the answer for 6 hours; this constant is only the offline
# fallback when every probe fails.
_FALLBACK_LAG_DAYS = 14
_PROBE_TTL_SECONDS = 6 * 60 * 60

LAYERS: dict[str, dict[str, Any]] = {
    "truecolor": {
        "id": "MODIS_Terra_CorrectedReflectance_TrueColor",
        "label": "MODIS Terra - true colour",
        "extension": "jpg",
        "level": 9,
        "start": "2000-02-24",
        "description": "Daily NASA MODIS Terra surface reflectance, 250 m mosaic.",
    },
    "truecolor_viirs": {
        "id": "VIIRS_SNPP_CorrectedReflectance_TrueColor",
        "label": "VIIRS SNPP - true colour",
        "extension": "jpg",
        "level": 9,
        "start": "2015-11-24",
        "description": "Daily NASA VIIRS true-colour reflectance, 250 m mosaic.",
    },
    "shaded_relief": {
        "id": "ASTER_GDEM_Greyscale_Shaded_Relief",
        "label": "ASTER GDEM - shaded relief",
        "extension": "jpg",
        "level": 12,
        "start": "2000-01-01",
        "description": "ASTER global digital elevation shaded relief.",
    },
    "night_lights": {
        "id": "VIIRS_SNPP_DayNightBand_At_Sensor_Radiance",
        "label": "VIIRS - night lights",
        "extension": "png",
        "level": 8,
        "start": "2012-01-01",
        "description": "VIIRS day/night band radiance.",
    },
}


def clamp_date(value: str | None, layer: str = "truecolor") -> str:
    spec = LAYERS.get(layer, LAYERS["truecolor"])
    start = datetime.fromisoformat(spec["start"]).date()
    try:
        parsed = datetime.fromisoformat(value).date() if value else None
    except ValueError:
        parsed = None
    today = date.today()
    if parsed is None:
        parsed = today - timedelta(days=3)
    if parsed > today:
        parsed = today
    if parsed < start:
        parsed = start
    return parsed.isoformat()


def tile_url_template(layer: str = "truecolor", day: str | None = None) -> str:
    spec = LAYERS.get(layer, LAYERS["truecolor"])
    day = clamp_date(day, layer)
    return (
        f"{settings.nasa_gibs_base}/wmts/epsg3857/best/{spec['id']}/default/{day}/"
        f"GoogleMapsCompatible_Level{spec['level']}/{{z}}/{{y}}/{{x}}.{spec['extension']}"
    )


def wms_image_url(
    bbox: list[float],
    day: str | None = None,
    *,
    layer: str = "truecolor",
    width: int = 1024,
    height: int = 720,
) -> str:
    spec = LAYERS.get(layer, LAYERS["truecolor"])
    day = clamp_date(day, layer)
    fmt = "image/png" if spec["extension"] == "png" else "image/jpeg"
    return (
        f"{settings.nasa_gibs_base}/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap"
        f"&VERSION=1.3.0&LAYERS={spec['id']}&CRS=EPSG:4326"
        f"&BBOX={bbox[1]},{bbox[0]},{bbox[3]},{bbox[2]}"
        f"&WIDTH={width}&HEIGHT={height}&FORMAT={fmt}&TRANSPARENT=FALSE&TIME={day}"
    )


async def snapshot(
    bbox: list[float], day: str | None, *, width: int = 1024, height: int = 720, layer: str = "truecolor"
) -> tuple[str, str]:
    """Return (data_url, effective_date) for a GIBS mosaic of the AOI."""
    from app.utils.imaging import png_bytes_to_base64

    effective = clamp_date(day, layer)
    url = wms_image_url(bbox, effective, layer=layer, width=width, height=height)
    payload, _content_type = await request_bytes(url, timeout=45.0, retries=1)
    return png_bytes_to_base64(payload), effective


def layer_catalog() -> list[dict[str, Any]]:
    return [
        {
            "key": key,
            "id": spec["id"],
            "label": spec["label"],
            "description": spec["description"],
            "tile_url_template": tile_url_template(key),
            "attribution": "NASA GIBS / EOSDIS",
        }
        for key, spec in LAYERS.items()
    ]


__all__ = ["LAYERS", "clamp_date", "layer_catalog", "snapshot", "tile_url_template", "wms_image_url"]
