"""Spectral index mathematics and change classification (pure NumPy).

Everything here operates on float32 reflectance arrays and boolean valid
masks, so it is unit-testable without network access or rasterio.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np

EPSILON = 1e-6

DEFAULT_THRESHOLDS: dict[str, float] = {
    # Change magnitude (index units) considered a real detection.
    "veg_change": 0.10,
    # Minimum NDVI on either date for a vegetation classification to be meaningful.
    "veg_presence": 0.20,
    # Water index level used for the "potential water" classification.
    "water_presence": 0.10,
    "water_change": 0.08,
}

CHANGE_CLASSES: list[dict[str, Any]] = [
    {"key": "no_data", "code": 0, "label": "No valid observation", "color": "#3c4655"},
    {"key": "stable", "code": 1, "label": "No significant change", "color": "#5c6b7a"},
    {"key": "vegetation_increase", "code": 2, "label": "Vegetation increase", "color": "#D5F45B"},
    {"key": "vegetation_decrease", "code": 3, "label": "Vegetation decrease", "color": "#FF806D"},
    {"key": "water_gain", "code": 4, "label": "Potential water increase", "color": "#38DDF2"},
    {"key": "water_loss", "code": 5, "label": "Potential water decrease", "color": "#2F6FA8"},
]


def _safe_mask(shape: tuple[int, ...], mask: np.ndarray | None) -> np.ndarray:
    if mask is None:
        return np.ones(shape, dtype=bool)
    return np.asarray(mask, dtype=bool)


def _normalized_difference(a: np.ndarray, b: np.ndarray, mask: np.ndarray) -> np.ndarray:
    a32 = np.asarray(a, dtype=np.float32)
    b32 = np.asarray(b, dtype=np.float32)
    denom = a32 + b32
    out = np.full(denom.shape, np.nan, dtype=np.float32)
    ok = mask & np.isfinite(denom) & (np.abs(denom) > EPSILON)
    np.divide(a32 - b32, denom, out=out, where=ok)
    return out


def ndvi(nir: np.ndarray, red: np.ndarray, mask: np.ndarray | None = None) -> np.ndarray:
    """(NIR - Red) / (NIR + Red) - vegetation vigour."""
    mask = _safe_mask(np.shape(nir), mask)
    return _normalized_difference(nir, red, mask & np.isfinite(nir) & np.isfinite(red))


def ndwi(green: np.ndarray, nir: np.ndarray, mask: np.ndarray | None = None) -> np.ndarray:
    """(Green - NIR) / (Green + NIR) - open surface water (McFeeters, 1996)."""
    mask = _safe_mask(np.shape(green), mask)
    return _normalized_difference(green, nir, mask & np.isfinite(green) & np.isfinite(nir))


def mndwi(green: np.ndarray, swir: np.ndarray, mask: np.ndarray | None = None) -> np.ndarray:
    """(Green - SWIR) / (Green + SWIR) - improved water discrimination (Xu, 2006)."""
    mask = _safe_mask(np.shape(green), mask)
    return _normalized_difference(green, swir, mask & np.isfinite(green) & np.isfinite(swir))


@dataclass
class IndexStats:
    mean: float
    minimum: float
    maximum: float
    median: float
    std: float
    p10: float
    p90: float
    valid_pixels: int
    total_pixels: int
    valid_percent: float
    area_km2: float

    def as_dict(self) -> dict[str, Any]:
        return {
            "mean": round(self.mean, 4),
            "min": round(self.minimum, 4),
            "max": round(self.maximum, 4),
            "median": round(self.median, 4),
            "std": round(self.std, 4),
            "p10": round(self.p10, 4),
            "p90": round(self.p90, 4),
            "valid_pixels": self.valid_pixels,
            "total_pixels": self.total_pixels,
            "valid_percent": round(self.valid_percent, 2),
            "area_km2": round(self.area_km2, 3),
        }


def index_stats(index: np.ndarray, pixel_area_km2: float) -> IndexStats:
    flat = np.asarray(index, dtype=np.float32).ravel()
    total = int(flat.size)
    valid = flat[np.isfinite(flat)]
    if valid.size == 0:
        return IndexStats(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0, total, 0.0, 0.0)
    return IndexStats(
        mean=float(np.mean(valid, dtype=np.float64)),
        minimum=float(np.min(valid)),
        maximum=float(np.max(valid)),
        median=float(np.median(valid)),
        std=float(np.std(valid, dtype=np.float64)),
        p10=float(np.percentile(valid, 10)),
        p90=float(np.percentile(valid, 90)),
        valid_pixels=int(valid.size),
        total_pixels=total,
        valid_percent=float(valid.size) / total * 100.0,
        area_km2=float(valid.size) * pixel_area_km2,
    )


def histogram(
    index: np.ndarray, bins: int = 20, low: float = -1.0, high: float = 1.0
) -> list[dict[str, float]]:
    flat = np.asarray(index, dtype=np.float32).ravel()
    flat = flat[np.isfinite(flat)]
    if flat.size == 0:
        return []
    counts, edges = np.histogram(flat, bins=bins, range=(low, high))
    return [
        {
            "bin_start": round(float(edges[i]), 3),
            "bin_end": round(float(edges[i + 1]), 3),
            "count": int(counts[i]),
        }
        for i in range(len(counts))
    ]


def area_above(index: np.ndarray, threshold: float, pixel_area_km2: float) -> float:
    arr = np.asarray(index, dtype=np.float32)
    valid = np.isfinite(arr)
    if not valid.any():
        return 0.0
    return float(np.count_nonzero(arr[valid] > threshold)) * pixel_area_km2


def classify_change(
    ndvi_before: np.ndarray,
    ndvi_after: np.ndarray,
    water_before: np.ndarray | None = None,
    water_after: np.ndarray | None = None,
    thresholds: dict[str, float] | None = None,
) -> np.ndarray:
    """Return an int8 class raster for the change map.

    Water transitions take precedence over vegetation transitions so that a
    flood-induced NDVI drop is reported as a water change, not as vegetation
    loss.
    """
    th = {**DEFAULT_THRESHOLDS, **(thresholds or {})}
    before = np.asarray(ndvi_before, dtype=np.float32)
    after = np.asarray(ndvi_after, dtype=np.float32)
    valid = np.isfinite(before) & np.isfinite(after)
    delta = np.where(valid, after - before, np.nan)

    classes = np.zeros(before.shape, dtype=np.int8)
    classes[valid] = 1

    veg_inc = valid & (delta >= th["veg_change"]) & (after > th["veg_presence"])
    veg_dec = valid & (delta <= -th["veg_change"]) & (before > th["veg_presence"])

    if water_before is not None and water_after is not None:
        wb = np.asarray(water_before, dtype=np.float32)
        wa = np.asarray(water_after, dtype=np.float32)
        wvalid = valid & np.isfinite(wb) & np.isfinite(wa)
        dw = np.where(wvalid, wa - wb, np.nan)
        water_gain = wvalid & (dw >= th["water_change"]) & (wa > th["water_presence"])
        water_loss = (
            wvalid & (dw <= -th["water_change"]) & (wb > th["water_presence"]) & (wa <= th["water_presence"])
        )
    else:
        water_gain = np.zeros(before.shape, dtype=bool)
        water_loss = np.zeros(before.shape, dtype=bool)

    classes[veg_inc] = 2
    classes[veg_dec] = 3
    classes[water_gain] = 4
    classes[water_loss] = 5
    return classes


def class_summary(classes: np.ndarray, pixel_area_km2: float) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    total_valid = int(np.count_nonzero(classes > 0))
    # Class shares are expressed against every pixel in the grid so that the
    # six classes sum to 100% (including no_data). Densities that exclude
    # no_data are reported separately as changed_percent_of_valid.
    total_pixels = int(classes.size)
    rows: list[dict[str, Any]] = []
    for spec in CHANGE_CLASSES:
        code = int(spec["code"])
        count = int(np.count_nonzero(classes == code))
        rows.append(
            {
                "key": spec["key"],
                "label": spec["label"],
                "color": spec["color"],
                "pixels": count,
                "area_km2": round(count * pixel_area_km2, 3),
                "percent": round((count / total_pixels * 100.0) if total_pixels else 0.0, 2),
            }
        )

    changed = sum(r["pixels"] for r in rows if r["key"] not in ("no_data", "stable"))
    stats = {
        "changed_pixels": changed,
        "changed_percent_of_valid": round((changed / total_valid * 100.0) if total_valid else 0.0, 2),
        "changed_area_km2": round(changed * pixel_area_km2, 3),
        "valid_pixels": total_valid,
        "valid_percent": round(
            (total_valid / int(classes.size) * 100.0) if classes.size else 0.0, 2
        ),
    }
    return rows, stats


def delta_summary(before: IndexStats, after: IndexStats) -> dict[str, float]:
    delta = after.mean - before.mean
    pct = (delta / abs(before.mean) * 100.0) if abs(before.mean) > EPSILON else 0.0
    return {
        "mean_before": round(before.mean, 4),
        "mean_after": round(after.mean, 4),
        "delta": round(delta, 4),
        "delta_percent": round(pct, 2),
    }


def rgb_stretch(
    red: np.ndarray,
    green: np.ndarray,
    blue: np.ndarray,
    mask: np.ndarray | None = None,
    gamma: float = 1.0,
) -> np.ndarray:
    """Percentile-stretched 8-bit RGB array (h, w, 3)."""
    channels = []
    for band in (red, green, blue):
        arr = np.asarray(band, dtype=np.float32)
        finite = np.isfinite(arr)
        if mask is not None:
            finite &= mask
        if not finite.any():
            channels.append(np.zeros(arr.shape, dtype=np.float32))
            continue
        lo, hi = np.percentile(arr[finite], [2, 98])
        if hi - lo < EPSILON:
            hi = lo + EPSILON
        scaled = np.clip((arr - lo) / (hi - lo), 0.0, 1.0)
        channels.append(np.power(scaled, gamma))
    rgb = np.dstack(channels)
    return (rgb * 255.0).astype(np.uint8)


__all__ = [
    "CHANGE_CLASSES",
    "DEFAULT_THRESHOLDS",
    "IndexStats",
    "area_above",
    "class_summary",
    "classify_change",
    "delta_summary",
    "histogram",
    "index_stats",
    "mndwi",
    "ndvi",
    "ndwi",
    "rgb_stretch",
]
