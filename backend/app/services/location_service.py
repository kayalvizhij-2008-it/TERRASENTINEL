"""Place search (OpenStreetMap Nominatim) with caching and a curated gazetteer.

The curated gazetteer is shipped offline so the interface stays usable when
Nominatim is unreachable or rate limiting. It contains locations only - never
environmental measurements.
"""

from __future__ import annotations

import logging
from typing import Any

from app.config import settings
from app.services.http import request_json

logger = logging.getLogger(__name__)

_CACHE: dict[str, list[dict[str, Any]]] = {}

GAZETTEER: list[dict[str, Any]] = [
    {"name": "Amazon Rainforest - Manaus", "lat": -3.119, "lon": -60.0217, "country": "Brazil", "type": "forest"},
    {"name": "Pantanal Wetlands", "lat": -17.7, "lon": -56.9, "country": "Brazil", "type": "wetland"},
    {"name": "Aral Sea Basin", "lat": 45.0, "lon": 59.0, "country": "Kazakhstan / Uzbekistan", "type": "inland sea"},
    {"name": "Lake Chad", "lat": 13.0, "lon": 14.0, "country": "Chad / Niger / Nigeria", "type": "lake"},
    {"name": "Borneo - Heart of Borneo", "lat": 0.6, "lon": 114.0, "country": "Indonesia", "type": "forest"},
    {"name": "Congo Basin - Salonga", "lat": -2.2, "lon": 20.8, "country": "DR Congo", "type": "forest"},
    {"name": "Okavango Delta", "lat": -19.3, "lon": 22.9, "country": "Botswana", "type": "delta"},
    {"name": "Sundarbans Mangroves", "lat": 21.9, "lon": 89.2, "country": "Bangladesh / India", "type": "mangrove"},
    {"name": "Yellow River Delta", "lat": 37.8, "lon": 118.9, "country": "China", "type": "delta"},
    {"name": "Central Valley", "lat": 36.7, "lon": -120.2, "country": "United States", "type": "agriculture"},
    {"name": "Iceland - Vatnajokull", "lat": 64.4, "lon": -16.8, "country": "Iceland", "type": "glacier"},
    {"name": "Alpine Foreland - Bavaria", "lat": 47.8, "lon": 11.3, "country": "Germany", "type": "temperate forest"},
    {"name": "Nile Delta", "lat": 30.9, "lon": 31.2, "country": "Egypt", "type": "delta"},
    {"name": "Murray-Darling Basin", "lat": -34.2, "lon": 142.2, "country": "Australia", "type": "basin"},
    {"name": "Great Barrier Reef Coast", "lat": -18.3, "lon": 147.3, "country": "Australia", "type": "coast"},
    {"name": "Cerrado - Mato Grosso", "lat": -13.0, "lon": -55.9, "country": "Brazil", "type": "savanna"},
]


def _gazetteer_results(query: str, limit: int) -> list[dict[str, Any]]:
    q = query.lower().strip()
    matches = [
        {**item, "display_name": f"{item['name']}, {item['country']}", "source": "catalogue"}
        for item in GAZETTEER
        if q in item["name"].lower() or q in item["country"].lower()
    ]
    return matches[:limit]


async def search_places(query: str, limit: int = 6) -> list[dict[str, Any]]:
    query = query.strip()
    if len(query) < 2:
        return []
    cache_key = f"{query.lower()}::{limit}"
    if cache_key in _CACHE:
        return _CACHE[cache_key]

    params = {
        "q": query,
        "format": "jsonv2",
        "limit": limit,
        "addressdetails": 0,
        "accept-language": "en",
    }
    try:
        data = await request_json(
            "GET",
            f"{settings.nominatim_url}/search",
            params=params,
            headers={"User-Agent": settings.nominatim_user_agent},
            retries=1,
            timeout=15.0,
        )
        results = [
            {
                "name": str(item.get("name") or item.get("display_name", "").split(",")[0]),
                "display_name": item.get("display_name"),
                "lat": float(item["lat"]),
                "lon": float(item["lon"]),
                "type": item.get("type") or item.get("category"),
                "country": (item.get("display_name") or "").split(",")[-1].strip(),
                "bbox": [float(v) for v in item.get("boundingbox", [])][::-1] or None,
                "source": "OpenStreetMap Nominatim",
            }
            for item in data
            if item.get("lat") and item.get("lon")
        ]
    except Exception as exc:  # noqa: BLE001 - degrade to the offline gazetteer
        logger.warning("Nominatim search failed (%s); using offline gazetteer", exc)
        results = []

    if not results:
        results = _gazetteer_results(query, limit)
    else:
        results.extend(_gazetteer_results(query, 2))

    _CACHE[cache_key] = results
    return results


async def reverse(lat: float, lon: float) -> str | None:
    try:
        data = await request_json(
            "GET",
            f"{settings.nominatim_url}/reverse",
            params={"lat": lat, "lon": lon, "format": "jsonv2", "zoom": 8},
            headers={"User-Agent": settings.nominatim_user_agent},
            retries=0,
            timeout=12.0,
        )
        return data.get("display_name")
    except Exception as exc:  # noqa: BLE001
        logger.info("Reverse geocode failed: %s", exc)
        return None


__all__ = ["GAZETTEER", "reverse", "search_places"]
