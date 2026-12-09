"""Environmental analysis orchestration.

Ties scene discovery to raster computation and produces a single, complete
analysis payload consumed by the comparison, indicators, insights and report
endpoints. Every number returned here is derived from satellite pixels - there
are no synthetic fallbacks.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import date, datetime, timezone
from typing import Any

from app.config import settings
from app.services import copernicus_service, landsat_service, nasa_gibs_service, sentinelhub_service
from app.services.imagery_processor import (
    INDEX_META,
    RasterReadError,
    SceneData,
    compute_index,
    read_scene,
    required_bands,
    true_colour,
)
from app.services.scene import SceneRecord
from app.utils import indices as idx
from app.utils.geo import bbox_area_km2, grid_shape
from app.utils.imaging import (
    apply_ramp,
    change_map_rgba,
    rgba_to_png_base64,
    rgb_to_png_base64,
)

logger = logging.getLogger(__name__)


class ImageryUnavailable(RuntimeError):
    """No usable imagery exists for the requested area and period."""


class AnalysisCache:
    """Small TTL cache so repeated page loads do not re-read satellite data."""

    def __init__(self, ttl_seconds: int = 1800, max_entries: int = 64) -> None:
        self._ttl = ttl_seconds
        self._max = max_entries
        self._store: dict[str, tuple[float, Any]] = {}
        self._lock = asyncio.Lock()

    async def get(self, key: str) -> Any | None:
        async with self._lock:
            entry = self._store.get(key)
            if not entry:
                return None
            stored_at, value = entry
            if (datetime.now(timezone.utc).timestamp() - stored_at) > self._ttl:
                self._store.pop(key, None)
                return None
            return value

    async def set(self, key: str, value: Any) -> None:
        async with self._lock:
            if len(self._store) >= self._max:
                oldest = min(self._store.items(), key=lambda kv: kv[1][0])[0]
                self._store.pop(oldest, None)
            self._store[key] = (datetime.now(timezone.utc).timestamp(), value)


analysis_cache = AnalysisCache()


def _best_scene(scenes: list[SceneRecord], bbox: list[float]) -> SceneRecord | None:
    if not scenes:
        return None

    def score(scene: SceneRecord) -> float:
        overlap = 0.0
        try:
            west = max(bbox[0], scene.bbox[0])
            south = max(bbox[1], scene.bbox[1])
            east = min(bbox[2], scene.bbox[2])
            north = min(bbox[3], scene.bbox[3])
            if east > west and north > south:
                overlap = bbox_area_km2([west, south, east, north])
        except (IndexError, ValueError):
            overlap = 0.0
        cloud = scene.cloud_cover if scene.cloud_cover is not None else 100.0
        return cloud - min(overlap / 50.0, 5.0)

    return sorted(scenes, key=score)[0]


async def find_scene(
    bbox: list[float], start: str, end: str, *, cloud_max: float = 40.0, allow_landsat: bool = True
) -> tuple[SceneRecord, list[str]]:
    """Find the least-cloudy usable scene for a window, with honest fallbacks."""
    warnings: list[str] = []
    scenes = await copernicus_service.search_sentinel2(bbox, start, end, cloud_max=cloud_max)
    best = _best_scene(scenes, bbox)
    if best is not None:
        if best.cloud_cover is not None and best.cloud_cover > cloud_max * 0.6:
            warnings.append(
                f"The best available Sentinel-2 scene ({best.acquired_date}) has "
                f"{best.cloud_cover:.0f}% cloud cover."
            )
        return best, warnings

    warnings.append(
        f"No Sentinel-2 scene under {cloud_max:.0f}% cloud cover was found between "
        f"{start} and {end}; retried without a cloud filter."
    )
    scenes = await copernicus_service.search_sentinel2(bbox, start, end, cloud_max=100)
    best = _best_scene(scenes, bbox)
    if best is not None:
        warnings.append(
            f"Selected {best.acquired_date} with {best.cloud_cover or 0:.0f}% cloud cover; "
            "cloud masking reduces the analysed area."
        )
        return best, warnings

    if allow_landsat:
        landsat_scenes = await landsat_service.search_landsat(bbox, start, end, cloud_max=100)
        landsat_best = _best_scene(landsat_scenes, bbox)
        if landsat_best is not None:
            warnings.append(
                "Falling back to Landsat Collection 2 (30 m) because no Sentinel-2 scene "
                "covered this window."
            )
            return landsat_best, warnings

    raise ImageryUnavailable(
        f"No Sentinel-2 or Landsat scene covers this area between {start} and {end}. "
        "Try a wider date range, a different season, or a larger area."
    )


def _period_label(start: str, end: str) -> str:
    return start if start == end else f"{start} -> {end}"


def _scene_payload(scene: SceneRecord) -> dict[str, Any]:
    return {
        "id": scene.id,
        "provider": scene.provider,
        "collection": scene.collection,
        "platform": scene.platform,
        "acquired_at": scene.acquired_at.isoformat() if scene.acquired_at else None,
        "acquired_date": scene.acquired_date,
        "cloud_cover": round(scene.cloud_cover, 2) if scene.cloud_cover is not None else None,
        "resolution_m": scene.resolution_m,
        "bbox": scene.bbox,
    }


async def _render_scene_image(
    scene: SceneRecord, data: SceneData | None, bbox: list[float], start: str, end: str
) -> dict[str, Any]:
    """True-colour rendering: Sentinel Hub when configured, else COG composite."""
    width, height = (data.shape[1], data.shape[0]) if data else grid_shape(bbox, scene.resolution_m or 10)
    if sentinelhub_service.sentinelhub.enabled:
        try:
            payload = await sentinelhub_service.sentinelhub.render(
                "truecolor", bbox, start, end, width=width, height=height
            )
            from app.utils.imaging import png_bytes_to_base64

            return {
                "image": png_bytes_to_base64(payload),
                "bbox": bbox,
                "mode": "truecolor",
                "source": "Sentinel Hub Process API (Sentinel-2 L2A mosaic)",
            }
        except Exception as exc:  # noqa: BLE001
            logger.warning("Sentinel Hub rendering failed, using COG composite: %s", exc)

    if data is not None:
        rgb = true_colour(data)
        if rgb is not None:
            return {
                "image": rgb_to_png_base64(rgb, settings.index_preview_px),
                "bbox": bbox,
                "mode": "truecolor",
                "source": "Sentinel-2 L2A cloud-optimised GeoTIFF (true colour composite)",
            }

    image, effective = await nasa_gibs_service.snapshot(bbox, scene.acquired_date, width=1024, height=768)
    return {
        "image": image,
        "bbox": bbox,
        "mode": "truecolor",
        "source": "NASA GIBS MODIS Terra true colour (visualisation mosaic)",
        "effective_date": effective,
    }


async def _period_payload(
    scene: SceneRecord,
    bbox: list[float],
    index_names: list[str],
    *,
    start: str,
    end: str,
) -> dict[str, Any]:
    bands = required_bands(index_names, include_rgb=True)
    width, height = grid_shape(bbox, scene.resolution_m or 10)

    data: SceneData | None = None
    warnings: list[str] = []
    try:
        data = await asyncio.to_thread(read_scene, scene, bbox, bands, width, height)
        warnings = list(data.warnings)
    except RasterReadError as exc:
        warnings.append(f"Index computation was not possible: {exc}")

    index_payloads: dict[str, Any] = {}
    arrays: dict[str, Any] = {}
    pixel_area = bbox_area_km2(bbox) / float(width * height)

    if data is not None:
        for name in index_names:
            try:
                array = compute_index(data, name)
            except RasterReadError as exc:
                warnings.append(str(exc))
                continue
            arrays[name] = array
            stats = idx.index_stats(array, pixel_area)
            meta = INDEX_META[name]
            payload: dict[str, Any] = {
                "label": meta["label"],
                "name": meta["name"],
                "formula": meta["formula"],
                "bands": meta["bands"],
                "measures": meta["measures"],
                "stats": stats.as_dict(),
                "histogram": idx.histogram(array, bins=18),
                "palette": meta["palette"],
                "preview_image": "data:image/png;base64,"
                + rgba_to_png_base64(apply_ramp(array, meta["palette"]), settings.index_preview_px),
                "preview_bbox": bbox,
                "thresholds": {},
            }
            if name == "ndvi":
                payload["thresholds"] = {
                    "vegetated_area_km2": round(idx.area_above(array, 0.4, pixel_area), 3),
                    "dense_vegetation_area_km2": round(idx.area_above(array, 0.6, pixel_area), 3),
                }
            if name in ("ndwi", "mndwi"):
                payload["thresholds"] = {
                    "water_area_km2": round(idx.area_above(array, 0.1, pixel_area), 3),
                }
            index_payloads[name] = payload

    imagery = await _render_scene_image(scene, data, bbox, start, end)

    return {
        "period": {"start": start, "end": end, "label": _period_label(start, end)},
        "scene": _scene_payload(scene),
        "imagery": imagery,
        "indices": index_payloads,
        "grid": {"width": width, "height": height, "pixel_area_km2": round(pixel_area, 8)},
        "valid_percent": (
            round(float((data.valid.sum() / data.valid.size) * 100.0), 2) if data is not None else None
        ),
        "warnings": warnings,
        "_arrays": arrays,
        "_data": data,
    }


def _observations(
    location: dict[str, Any],
    before: dict[str, Any],
    after: dict[str, Any],
    deltas: dict[str, Any],
    change: dict[str, Any] | None,
) -> list[str]:
    """Deterministic, factual sentences. These ground the AI and the report."""
    lines: list[str] = []
    area = location.get("area_km2", 0)
    lines.append(
        f"Analysis covers {area:,.1f} km2 around {location.get('label', 'the selected area')} "
        f"({location['center'][1]:.4f} deg, {location['center'][0]:.4f} deg)."
    )
    for name, delta in deltas.items():
        label = INDEX_META.get(name, {}).get("label", name.upper())
        direction = "increased" if delta["delta"] > 0 else ("decreased" if delta["delta"] < 0 else "was unchanged")
        lines.append(
            f"Mean {label} {direction} from {delta['mean_before']:.3f} on "
            f"{before['scene']['acquired_date']} to {delta['mean_after']:.3f} on "
            f"{after['scene']['acquired_date']} ({delta['delta_percent']:+.1f}%)."
        )
    if change:
        stats = change["stats"]
        lines.append(
            f"{stats['changed_percent_of_valid']:.1f}% of valid pixels ({stats['changed_area_km2']:,.1f} km2) "
            "changed beyond the configured index thresholds."
        )
        ranked = sorted(
            [c for c in change["classes"] if c["key"] not in ("no_data", "stable")],
            key=lambda c: c["area_km2"],
            reverse=True,
        )
        if ranked and ranked[0]["area_km2"] > 0:
            lines.append(
                f"The largest detected change class is '{ranked[0]['label']}' over "
                f"{ranked[0]['area_km2']:,.1f} km2."
            )
    valid_before = before.get("valid_percent")
    valid_after = after.get("valid_percent")
    if valid_before is not None and valid_after is not None:
        lines.append(
            f"Cloud-free valid coverage was {valid_before:.0f}% before and {valid_after:.0f}% after."
        )
    return lines


def _provenance(before: dict[str, Any], after: dict[str, Any], cloud_max: float) -> dict[str, Any]:
    return {
        "live": True,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "sources": [
            {
                "provider": before["scene"]["provider"],
                "collection": before["scene"]["collection"],
                "acquired": before["scene"]["acquired_at"],
                "resolution_m": before["scene"]["resolution_m"],
            },
            {
                "provider": after["scene"]["provider"],
                "collection": after["scene"]["collection"],
                "acquired": after["scene"]["acquired_at"],
                "resolution_m": after["scene"]["resolution_m"],
            },
        ],
        "processing": [
            "Scene selection: lowest cloud cover intersecting the AOI within each date window",
            f"Cloud masking: SCL/QA_PIXEL (max scene cloud cover filter {cloud_max:.0f}%)",
            "Reflectance scaling applied per collection (Sentinel-2 L2A / Landsat C2 L2)",
            "Area-of-interest window sampled to a bounded analysis grid, bilinear resampling",
            "Indices computed with NumPy on masked reflectance",
            "Change classes derived from thresholded index deltas",
        ],
        "limitations": [
            "Index thresholds are indicators, not proof of a specific real-world event.",
            "Optical satellites cannot observe through cloud; masked gaps bias statistics.",
            "Sentinel-2 revisit is ~5 days and 10-20 m resolution; small features may be missed.",
            "Different acquisition times of day and viewing geometry introduce some noise.",
        ],
    }


async def compare(
    aoi: dict[str, Any],
    before_window: dict[str, str],
    after_window: dict[str, str],
    *,
    index_names: list[str] | None = None,
    cloud_max: float = 40.0,
    thresholds: dict[str, float] | None = None,
) -> dict[str, Any]:
    index_names = index_names or ["ndvi", "ndwi"]
    index_names = [n for n in index_names if n in INDEX_META][:3]
    if not index_names:
        index_names = ["ndvi"]

    cache_key = repr(
        (aoi["bbox"], before_window, after_window, index_names, cloud_max, thresholds)
    )
    cached = await analysis_cache.get(cache_key)
    if cached is not None:
        return cached

    bbox = aoi["bbox"]
    scene_before, warn_before = await find_scene(
        bbox, before_window["start"], before_window["end"], cloud_max=cloud_max
    )
    scene_after, warn_after = await find_scene(
        bbox, after_window["start"], after_window["end"], cloud_max=cloud_max
    )

    if scene_before.id == scene_after.id:
        raise ImageryUnavailable(
            "Both date windows resolve to the same satellite acquisition. "
            "Choose date ranges that are further apart."
        )

    before, after = await asyncio.gather(
        _period_payload(
            scene_before,
            bbox,
            index_names,
            start=before_window["start"],
            end=before_window["end"],
        ),
        _period_payload(
            scene_after,
            bbox,
            index_names,
            start=after_window["start"],
            end=after_window["end"],
        ),
    )

    before["warnings"] = warn_before + before["warnings"]
    after["warnings"] = warn_after + after["warnings"]

    pixel_area = bbox_area_km2(bbox) / float(before["grid"]["width"] * before["grid"]["height"])
    deltas: dict[str, Any] = {}
    for name in index_names:
        if name in before["indices"] and name in after["indices"]:
            stats_before = before["indices"][name]["stats"]
            stats_after = after["indices"][name]["stats"]
            delta = stats_after["mean"] - stats_before["mean"]
            percent = (
                delta / abs(stats_before["mean"]) * 100.0
                if abs(stats_before["mean"]) > 1e-6
                else 0.0
            )
            deltas[name] = {
                "mean_before": stats_before["mean"],
                "mean_after": stats_after["mean"],
                "delta": round(delta, 4),
                "delta_percent": round(percent, 2),
                "min_before": stats_before["min"],
                "min_after": stats_after["min"],
                "max_before": stats_before["max"],
                "max_after": stats_after["max"],
                "area_km2": stats_after["area_km2"],
            }

    change = None
    arrays_before = before.get("_arrays") or {}
    arrays_after = after.get("_arrays") or {}
    if arrays_before and arrays_after:
        ndvi_b = arrays_before.get("ndvi")
        ndvi_a = arrays_after.get("ndvi")
        if ndvi_b is not None and ndvi_a is not None:
            water_b = arrays_before.get("ndwi")
            water_a = arrays_after.get("ndwi")
            classes = idx.classify_change(ndvi_b, ndvi_a, water_b, water_a, thresholds)
            rows, stats = idx.class_summary(classes, pixel_area)
            change = {
                "map_image": "data:image/png;base64,"
                + rgba_to_png_base64(change_map_rgba(classes), settings.index_preview_px),
                "bbox": bbox,
                "classes": rows,
                "stats": stats,
                "method": (
                    "Thresholded multi-index differencing on co-located grids: delta NDVI for vegetation, "
                    "delta NDWI for water transitions, with water change taking precedence."
                ),
                "thresholds": {**idx.DEFAULT_THRESHOLDS, **(thresholds or {})},
            }

    observations = _observations(aoi, before, after, deltas, change)
    valid_before = before.get("valid_percent") or 0
    valid_after = after.get("valid_percent") or 0

    result = {
        "request": {
            "before": before_window,
            "after": after_window,
            "indices": index_names,
            "cloud_max": cloud_max,
            "thresholds": {**idx.DEFAULT_THRESHOLDS, **(thresholds or {})},
        },
        "location": {
            "label": aoi.get("label") or "Selected area",
            "center": aoi.get("center"),
            "bbox": bbox,
            "area_km2": aoi.get("area_km2"),
            "geometry": aoi.get("geometry"),
            "mode": aoi.get("mode"),
        },
        "before": {k: v for k, v in before.items() if not k.startswith("_")},
        "after": {k: v for k, v in after.items() if not k.startswith("_")},
        "deltas": deltas,
        "change": change,
        "observations": observations,
        "data_quality": {
            "valid_percent_before": valid_before,
            "valid_percent_after": valid_after,
            "min_valid_percent": min(valid_before, valid_after),
            "confidence": (
                "high" if min(valid_before, valid_after) >= 85
                else "moderate" if min(valid_before, valid_after) >= 60
                else "low"
            ),
        },
        "provenance": _provenance(before, after, cloud_max),
    }
    await analysis_cache.set(cache_key, result)
    return result


async def single_index(
    aoi: dict[str, Any],
    window: dict[str, str],
    index_name: str,
    *,
    cloud_max: float = 40.0,
) -> dict[str, Any]:
    if index_name not in INDEX_META:
        raise ImageryUnavailable(f"Unknown index '{index_name}'")
    cache_key = repr(("single", aoi["bbox"], window, index_name, cloud_max))
    cached = await analysis_cache.get(cache_key)
    if cached is not None:
        return cached

    bbox = aoi["bbox"]
    scene, warnings = await find_scene(bbox, window["start"], window["end"], cloud_max=cloud_max)
    payload = await _period_payload(
        scene, bbox, [index_name], start=window["start"], end=window["end"]
    )
    payload.pop("_arrays", None)
    payload.pop("_data", None)
    result = {
        "index": index_name,
        "meta": INDEX_META[index_name],
        "location": {
            "label": aoi.get("label") or "Selected area",
            "center": aoi.get("center"),
            "bbox": bbox,
            "area_km2": aoi.get("area_km2"),
            "geometry": aoi.get("geometry"),
        },
        "period": payload["period"],
        "scene": payload["scene"],
        "stats": payload["indices"].get(index_name, {}).get("stats"),
        "histogram": payload["indices"].get(index_name, {}).get("histogram", []),
        "preview_image": payload["indices"].get(index_name, {}).get("preview_image"),
        "preview_bbox": bbox,
        "palette": payload["indices"].get(index_name, {}).get("palette"),
        "thresholds": payload["indices"].get(index_name, {}).get("thresholds", {}),
        "imagery": payload["imagery"],
        "valid_percent": payload["valid_percent"],
        "warnings": warnings + payload["warnings"],
        "provenance": {
            "live": True,
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "source": scene.provider,
            "scene": _scene_payload(scene),
            "processing": [
                "AOI windowed read of public COG",
                "SCL/QA cloud mask applied",
                "Index computed from scaled reflectance",
            ],
            "limitations": [
                "A single acquisition is a snapshot, not a seasonal baseline.",
                "Index thresholds are indicators, not event confirmation.",
            ],
        },
    }
    if payload.get("stats"):
        await analysis_cache.set(cache_key, result)
    return result


async def timeseries(
    aoi: dict[str, Any],
    index_name: str,
    *,
    months: int = 6,
    end: str | None = None,
    cloud_max: float = 55.0,
) -> dict[str, Any]:
    """Monthly index means. Each point is a real acquisition mean, not interpolation."""
    if index_name not in INDEX_META:
        raise ImageryUnavailable(f"Unknown index '{index_name}'")
    months = max(2, min(months, 12))
    bbox = aoi["bbox"]
    from datetime import timedelta

    end_date = date.fromisoformat(end) if end else date.today().replace(day=1)
    cache_key = repr(("ts", aoi["bbox"], index_name, months, end_date, cloud_max))
    cached = await analysis_cache.get(cache_key)
    if cached is not None:
        return cached

    points: list[dict[str, Any]] = []
    skipped: list[str] = []

    for offset in range(months - 1, -1, -1):
        month_index = (end_date.year * 12 + end_date.month - 1) - offset
        year, month = divmod(month_index, 12)
        month += 1
        start_day = date(year, month, 1)
        next_month = date(year + (month == 12), (month % 12) + 1, 1)
        window_end = min(next_month - timedelta(days=1), date.today())
        if start_day > date.today():
            continue
        try:
            scene, _warnings = await find_scene(
                bbox, start_day.isoformat(), window_end.isoformat(), cloud_max=cloud_max
            )
            width, height = grid_shape(bbox, scene.resolution_m or 10)
            data = await asyncio.to_thread(
                read_scene, scene, bbox, required_bands([index_name]), width, height
            )
            array = compute_index(data, index_name)
            stats = idx.index_stats(array, bbox_area_km2(bbox) / array.size)
            points.append(
                {
                    "month": f"{year:04d}-{month:02d}",
                    "label": start_day.strftime("%b %Y"),
                    "value": round(stats.mean, 4),
                    "valid_percent": round(stats.valid_percent, 1),
                    "scene_date": scene.acquired_date,
                    "cloud_cover": round(scene.cloud_cover, 1) if scene.cloud_cover is not None else None,
                    "source": scene.provider,
                }
            )
        except (ImageryUnavailable, RasterReadError) as exc:
            skipped.append(f"{year:04d}-{month:02d}: {exc}")
        except Exception as exc:  # noqa: BLE001 - one bad month must not fail the series
            logger.warning("Time-series point failed for %s-%s: %s", year, month, exc)
            skipped.append(f"{year:04d}-{month:02d}: provider error")

    if not points:
        raise ImageryUnavailable(
            "No cloud-free acquisitions were available for any month in the requested range."
        )

    result = {
        "index": index_name,
        "meta": INDEX_META[index_name],
        "location": {
            "label": aoi.get("label") or "Selected area",
            "center": aoi.get("center"),
            "bbox": bbox,
            "area_km2": aoi.get("area_km2"),
        },
        "points": points,
        "skipped_months": skipped,
        "range": {"from": points[0]["month"], "to": points[-1]["month"]},
        "trend": _trend(points),
        "provenance": {
            "live": True,
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "processing": [
                "One least-cloudy acquisition per calendar month",
                "Same AOI window and mask rules for every month",
                "Mean computed over valid (cloud-free) pixels only",
            ],
            "limitations": [
                "Each point is a single clear acquisition, so phenology and weather sampling differ between months.",
                "Months without a usable scene are omitted rather than interpolated.",
            ],
        },
    }
    await analysis_cache.set(cache_key, result)
    return result


def _trend(points: list[dict[str, Any]]) -> dict[str, Any]:
    values = [p["value"] for p in points]
    if len(values) < 2:
        return {"direction": "insufficient_data", "slope_per_month": 0.0, "change": 0.0}
    slope = (values[-1] - values[0]) / (len(values) - 1)
    change = values[-1] - values[0]
    return {
        "direction": "increasing" if change > 0.02 else ("decreasing" if change < -0.02 else "stable"),
        "slope_per_month": round(slope, 4),
        "change": round(change, 4),
        "change_percent": round((change / abs(values[0]) * 100.0) if values[0] else 0.0, 2),
        "first": points[0],
        "last": points[-1],
    }


__all__ = [
    "ImageryUnavailable",
    "analysis_cache",
    "compare",
    "find_scene",
    "single_index",
    "timeseries",
]
