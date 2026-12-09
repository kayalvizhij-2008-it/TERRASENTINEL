"""Geospatial helpers: AOI normalisation, validation, area and grid sizing."""

from __future__ import annotations

import math
from typing import Any

from shapely.geometry import box, shape

from app.config import settings

EARTH_M_PER_DEG_LAT = 110_574.0


class GeometryError(ValueError):
    """Raised when the supplied area of interest is invalid or out of range."""


def _finite(value: Any, name: str) -> float:
    try:
        num = float(value)
    except (TypeError, ValueError) as exc:
        raise GeometryError(f"{name} must be a number") from exc
    if not math.isfinite(num):
        raise GeometryError(f"{name} must be finite")
    return num


def validate_lat_lon(lat: Any, lon: Any) -> tuple[float, float]:
    lat_f = _finite(lat, "latitude")
    lon_f = _finite(lon, "longitude")
    if not -90 <= lat_f <= 90:
        raise GeometryError("latitude must be between -90 and 90 degrees")
    if not -180 <= lon_f <= 180:
        raise GeometryError("longitude must be between -180 and 180 degrees")
    return lat_f, lon_f


def bbox_from_center(lat: float, lon: float, size_km: float) -> list[float]:
    lat_f, lon_f = validate_lat_lon(lat, lon)
    size_km = _finite(size_km, "size_km")
    if size_km <= 0:
        raise GeometryError("size_km must be greater than zero")
    if size_km > settings.max_aoi_size_km:
        raise GeometryError(
            f"size_km must be <= {settings.max_aoi_size_km:.0f} km for raster processing"
        )
    half = size_km / 2.0
    dlat = half * 1000.0 / EARTH_M_PER_DEG_LAT
    cos_lat = max(math.cos(math.radians(lat_f)), 1e-6)
    dlon = half * 1000.0 / (EARTH_M_PER_DEG_LAT * cos_lat)
    return [round(lon_f - dlon, 6), round(lat_f - dlat, 6), round(lon_f + dlon, 6), round(lat_f + dlat, 6)]


def bbox_area_km2(bbox: list[float]) -> float:
    west, south, east, north = bbox
    height_km = (north - south) * EARTH_M_PER_DEG_LAT / 1000.0
    mid_lat = math.radians((south + north) / 2.0)
    width_km = (east - west) * EARTH_M_PER_DEG_LAT * math.cos(mid_lat) / 1000.0
    return abs(width_km * height_km)


def bbox_center(bbox: list[float]) -> tuple[float, float]:
    west, south, east, north = bbox
    return (south + north) / 2.0, (west + east) / 2.0


def normalize_aoi(aoi: dict[str, Any] | None) -> dict[str, Any]:
    """Accept {mode:point|bbox|polygon, ...} and return a canonical AOI."""
    if not aoi:
        raise GeometryError("an area of interest is required")

    mode = str(aoi.get("mode") or "").lower()

    if not mode:
        if aoi.get("polygon"):
            mode = "polygon"
        elif aoi.get("bbox"):
            mode = "bbox"
        else:
            mode = "point"

    if mode == "point":
        lat, lon = validate_lat_lon(aoi.get("lat"), aoi.get("lon"))
        size_km = aoi.get("size_km", settings.default_aoi_size_km)
        bbox = bbox_from_center(lat, lon, size_km)
        geometry = {"type": "Polygon", "coordinates": [_closed_box(bbox)]}
        label = aoi.get("name") or "Point of interest"

    elif mode == "bbox":
        raw = aoi.get("bbox")
        if not raw or len(raw) != 4:
            raise GeometryError("bbox must be [west, south, east, north]")
        west, south, east, north = (float(v) for v in raw)
        if south > north:
            raise GeometryError("bbox south must be <= north")
        validate_lat_lon(south, west)
        validate_lat_lon(north, east)
        if east <= west:
            raise GeometryError("bbox east must be > west (antimeridian crossing is not supported)")
        bbox = [west, south, east, north]
        _guard_bbox(bbox)
        geometry = {"type": "Polygon", "coordinates": [_closed_box(bbox)]}
        label = aoi.get("name") or "Bounding box"

    elif mode == "polygon":
        polygon = aoi.get("polygon")
        if not isinstance(polygon, dict) or polygon.get("type") not in ("Polygon", "MultiPolygon"):
            raise GeometryError("polygon must be a GeoJSON Polygon or MultiPolygon")
        try:
            geom = shape(polygon)
        except Exception as exc:
            raise GeometryError(f"invalid polygon: {exc}") from exc
        if geom.is_empty or not geom.is_valid:
            raise GeometryError("polygon is empty or self-intersecting")
        if geom.geom_type == "MultiPolygon":
            geom = max(geom.geoms, key=lambda g: g.area)
        west, south, east, north = geom.bounds
        validate_lat_lon(south, west)
        validate_lat_lon(north, east)
        if (east - west) < 1e-5 or (north - south) < 1e-5:
            raise GeometryError("polygon is too small to analyse (minimum 0.00001 degrees)")
        bbox = [west, south, east, north]
        _guard_bbox(bbox)
        geometry = {"type": "Polygon", "coordinates": [list(map(list, geom.exterior.coords))]}
        label = aoi.get("name") or "Custom polygon"

    else:
        raise GeometryError("mode must be one of: point, bbox, polygon")

    center_lat, center_lon = bbox_center(bbox)
    return {
        "mode": mode,
        "label": label,
        "bbox": [round(v, 6) for v in bbox],
        "geometry": geometry,
        "center": [round(center_lon, 6), round(center_lat, 6)],
        "area_km2": round(bbox_area_km2(bbox), 4),
    }


def _closed_box(bbox: list[float]) -> list[list[float]]:
    west, south, east, north = bbox
    return [
        [west, south],
        [east, south],
        [east, north],
        [west, north],
        [west, south],
    ]


def _guard_bbox(bbox: list[float]) -> None:
    area = bbox_area_km2(bbox)
    if area > settings.max_aoi_size_km**2:
        raise GeometryError(
            f"area of interest is {area:.0f} km2 which exceeds the "
            f"{settings.max_aoi_size_km**2:.0f} km2 processing limit"
        )


def grid_shape(bbox: list[float], source_resolution_m: float = 10.0) -> tuple[int, int]:
    """Choose a (width, height) raster read size in pixels."""
    west, south, east, north = bbox
    mid_lat = math.radians((south + north) / 2.0)
    width_m = (east - west) * EARTH_M_PER_DEG_LAT * max(math.cos(mid_lat), 1e-6)
    height_m = (north - south) * EARTH_M_PER_DEG_LAT
    res = max(source_resolution_m, 1.0)
    width = max(int(round(width_m / res)), 16)
    height = max(int(round(height_m / res)), 16)
    max_pixels = settings.max_raster_pixels
    if width * height > max_pixels:
        scale = math.sqrt(max_pixels / float(width * height))
        width = max(int(width * scale), 16)
        height = max(int(height * scale), 16)
    return min(width, 2048), min(height, 2048)


def bbox_polygon(bbox: list[float]) -> dict[str, Any]:
    return {"type": "Polygon", "coordinates": [_closed_box(bbox)]}


def intersects(a: list[float], b: list[float]) -> bool:
    return not (a[2] < b[0] or a[0] > b[2] or a[3] < b[1] or a[1] > b[3])


__all__ = [
    "GeometryError",
    "bbox_area_km2",
    "bbox_center",
    "bbox_from_center",
    "bbox_polygon",
    "grid_shape",
    "intersects",
    "normalize_aoi",
    "validate_lat_lon",
    "box",
]
