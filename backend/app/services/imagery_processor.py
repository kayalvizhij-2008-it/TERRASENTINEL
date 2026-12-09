"""Windowed raster reading and index computation from Sentinel-2 / Landsat COGs.

Imagery is read directly from the public cloud-optimised GeoTIFFs behind the
STAC catalogue, windowed to the area of interest and resampled to a bounded
grid. Cloud and invalid pixels are excluded with the Sentinel-2 Scene
Classification Layer (SCL) or the Landsat QA_PIXEL band.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Any

import numpy as np

from app.config import settings
from app.services.scene import SceneRecord
from app.utils import indices as idx
from app.utils.geo import bbox_area_km2

logger = logging.getLogger(__name__)

GDAL_ENV = {
    "GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR",
    "AWS_NO_SIGN_REQUEST": "YES",
    "GDAL_HTTP_MULTIRANGE": "YES",
    "GDAL_HTTP_MAX_RETRY": "2",
    "GDAL_HTTP_RETRY_DELAY": "1",
    "CPL_VSIL_CURL_ALLOWED_EXTENSIONS": ".tif,.TIF,.jp2",
    "GDAL_CACHEMAX": "256",
}

S2_INVALID_SCL = {0, 1, 3, 8, 9, 10, 11}

INDEX_BANDS: dict[str, tuple[str, str]] = {
    "ndvi": ("nir", "red"),
    "ndwi": ("green", "nir"),
    "mndwi": ("green", "swir16"),
}

INDEX_META: dict[str, dict[str, str]] = {
    "ndvi": {
        "label": "NDVI",
        "name": "Normalized Difference Vegetation Index",
        "formula": "(NIR - Red) / (NIR + Red)",
        "bands": "B08 (NIR) / B04 (Red)",
        "measures": "Vegetation vigour and canopy density",
        "palette": "ndvi",
    },
    "ndwi": {
        "label": "NDWI",
        "name": "Normalized Difference Water Index",
        "formula": "(Green - NIR) / (Green + NIR)",
        "bands": "B03 (Green) / B08 (NIR)",
        "measures": "Open surface water (McFeeters, 1996)",
        "palette": "ndwi",
    },
    "mndwi": {
        "label": "MNDWI",
        "name": "Modified Normalized Difference Water Index",
        "formula": "(Green - SWIR) / (Green + SWIR)",
        "bands": "B03 (Green) / B11 (SWIR1)",
        "measures": "Surface water with reduced built-up confusion (Xu, 2006)",
        "palette": "mndwi",
    },
}


class RasterReadError(RuntimeError):
    """Raised when satellite pixels cannot be read for the requested area."""


@dataclass
class SceneData:
    scene: SceneRecord
    bands: dict[str, np.ndarray]
    valid: np.ndarray
    shape: tuple[int, int]
    bbox: list[float]
    pixel_area_km2: float
    warnings: list[str] = field(default_factory=list)


def _scale_offset(scene: SceneRecord) -> tuple[float, float]:
    if scene.collection.startswith("landsat") or "landsat" in scene.provider.lower():
        return 2.75e-5, -0.2
    applied = bool(scene.properties.get("earthsearch:boa_offset_applied"))
    return 1e-4, (0.0 if applied else -0.1)


_RASTERIO_STATE: bool | None = None


def _rasterio_available() -> bool:
    """GDAL may be unavailable (or blocked by OS policy); probe once."""
    global _RASTERIO_STATE
    if _RASTERIO_STATE is None:
        try:
            import rasterio  # noqa: F401

            _RASTERIO_STATE = True
        except Exception as exc:  # noqa: BLE001
            logger.info("rasterio unavailable (%s); using the built-in COG reader", exc)
            _RASTERIO_STATE = False
    return _RASTERIO_STATE


def _read_window_via_rasterio(
    href: str, bbox: list[float], height: int, width: int, *, nearest: bool = False
) -> np.ndarray:
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.windows import from_bounds

    resampling = Resampling.nearest if nearest else Resampling.bilinear
    with rasterio.Env(**GDAL_ENV):
        with rasterio.open(href) as dataset:
            window = from_bounds(bbox[0], bbox[1], bbox[2], bbox[3], dataset.transform)
            data = dataset.read(
                1,
                window=window,
                out_shape=(height, width),
                boundless=True,
                fill_value=0,
                resampling=resampling,
            )
    return data.astype(np.float32)


def _read_window(
    href: str, bbox: list[float], height: int, width: int, *, nearest: bool = False
) -> np.ndarray:
    if _rasterio_available():
        try:
            return _read_window_via_rasterio(href, bbox, height, width, nearest=nearest)
        except Exception as exc:  # noqa: BLE001
            logger.warning("rasterio read failed (%s); falling back to the COG reader", exc)
    raise RasterReadError(
        "The built-in COG reader needs scene georeferencing; use the scene-aware band reader."
    )


def _read_band(
    scene: SceneRecord,
    key: str,
    bbox: list[float],
    height: int,
    width: int,
    *,
    nearest: bool = False,
) -> np.ndarray:
    href = scene.assets.get(key)
    if not href:
        raise RasterReadError(f"Scene {scene.id} has no asset for band '{key}'")

    if _rasterio_available():
        try:
            return _read_window_via_rasterio(href, bbox, height, width, nearest=nearest)
        except Exception as exc:  # noqa: BLE001
            logger.warning("rasterio read failed for %s (%s); using COG reader", key, exc)

    from app.services.cog_reader import CogError, read_window_from_cog

    asset_transforms = scene.properties.get("asset_transforms") or {}
    transform = asset_transforms.get(key) or scene.properties.get("proj:transform")
    epsg = scene.properties.get("proj:epsg")
    try:
        if epsg is None:
            raise CogError("the scene does not expose proj:epsg")
        return read_window_from_cog(
            href, bbox, width, height, transform, int(epsg), 0
        )
    except CogError as exc:
        raise RasterReadError(
            f"Could not read band '{key}' from {href.split('?')[0]}: {exc}"
        ) from exc


def read_scene(
    scene: SceneRecord,
    bbox: list[float],
    needed_bands: set[str],
    width: int,
    height: int,
) -> SceneData:
    mask_bands = {"scl", "qa_pixel"}
    missing = [
        b for b in needed_bands if b not in mask_bands and not scene.assets.get(b)
    ]
    if missing:
        raise RasterReadError(
            f"Scene {scene.id} does not expose the required band(s): {', '.join(missing)}"
        )

    scale, offset = _scale_offset(scene)
    bands: dict[str, np.ndarray] = {}
    warnings: list[str] = []

    band_keys = [k for k in sorted(needed_bands - mask_bands) if scene.assets.get(k)]
    mask_key = "scl" if scene.assets.get("scl") else ("qa_pixel" if scene.assets.get("qa_pixel") else None)
    fetch_keys = band_keys + ([mask_key] if mask_key else [])

    from concurrent.futures import ThreadPoolExecutor

    with ThreadPoolExecutor(max_workers=min(4, len(fetch_keys) or 1)) as pool:
        fetched = dict(
            zip(fetch_keys, pool.map(lambda key: _read_band(scene, key, bbox, height, width), fetch_keys))
        )

    for key in band_keys:
        bands[key] = fetched[key] * scale + offset

    if mask_key == "scl":
        scl = fetched["scl"]
        valid = np.isin(scl.astype(np.int16), list(set(range(0, 12)) - S2_INVALID_SCL))
        warnings.append(
            "Clouds, cloud shadow and snow were masked with the Sentinel-2 SCL band."
        )
    elif mask_key == "qa_pixel":
        qa = fetched["qa_pixel"].astype(np.uint16)
        fill = (qa & (1 << 0)) != 0
        dilated = (qa & (1 << 1)) != 0
        cloud = (qa & (1 << 3)) != 0
        shadow = (qa & (1 << 4)) != 0
        snow = (qa & (1 << 5)) != 0
        valid = ~(fill | dilated | cloud | shadow | snow)
        warnings.append("Clouds and shadows were masked with the Landsat QA_PIXEL band.")
    else:
        reference = bands.get("nir") or next(iter(bands.values()))
        valid = np.isfinite(reference) & (reference > 0)
        warnings.append(
            "No scene classification band was available; only fill/nodata pixels were masked."
        )

    for key, arr in bands.items():
        valid &= np.isfinite(arr)
        valid &= arr > -0.05

    bbox = [float(v) for v in bbox]
    pixel_area = bbox_area_km2(bbox) / float(width * height)

    data = SceneData(
        scene=scene,
        bands=bands,
        valid=valid,
        shape=(height, width),
        bbox=bbox,
        pixel_area_km2=pixel_area,
        warnings=warnings,
    )

    valid_pct = float(np.count_nonzero(valid)) / valid.size * 100.0
    if valid_pct < 15:
        raise RasterReadError(
            "Less than 15% of the selected area has usable (cloud-free) satellite pixels "
            f"in the {scene.acquired_date} acquisition. Try another date range or a larger area."
        )
    if valid_pct < 55:
        data.warnings.append(
            f"Only {valid_pct:.0f}% of pixels were cloud-free, so statistics carry higher uncertainty."
        )
    return data


def compute_index(data: SceneData, index_name: str) -> np.ndarray:
    if index_name not in INDEX_BANDS:
        raise RasterReadError(f"Unsupported index '{index_name}'")
    first, second = INDEX_BANDS[index_name]
    if first not in data.bands or second not in data.bands:
        raise RasterReadError(
            f"Index {index_name.upper()} requires bands '{first}' and '{second}'"
        )
    if index_name == "ndvi":
        return idx.ndvi(data.bands[first], data.bands[second], data.valid)
    if index_name == "ndwi":
        return idx.ndwi(data.bands[first], data.bands[second], data.valid)
    return idx.mndwi(data.bands[first], data.bands[second], data.valid)


def required_bands(index_names: list[str], include_rgb: bool = False) -> set[str]:
    bands: set[str] = {"scl", "qa_pixel"}
    for name in index_names:
        if name in INDEX_BANDS:
            bands.update(INDEX_BANDS[name])
    if include_rgb:
        bands.update({"red", "green", "blue"})
    return bands


def true_colour(data: SceneData) -> np.ndarray | None:
    if not {"red", "green", "blue"} <= set(data.bands):
        return None
    return idx.rgb_stretch(data.bands["red"], data.bands["green"], data.bands["blue"], data.valid)


def false_colour(data: SceneData) -> np.ndarray | None:
    if not {"nir", "red", "green"} <= set(data.bands):
        return None
    return idx.rgb_stretch(data.bands["nir"], data.bands["red"], data.bands["green"], data.valid)


def index_preview(index: np.ndarray, palette: str) -> str:
    from app.utils.imaging import apply_ramp, rgba_to_png_base64

    rgba = apply_ramp(index, palette)
    return "data:image/png;base64," + rgba_to_png_base64(rgba, settings.index_preview_px)


__all__ = [
    "INDEX_BANDS",
    "INDEX_META",
    "RasterReadError",
    "SceneData",
    "compute_index",
    "false_colour",
    "index_preview",
    "read_scene",
    "required_bands",
    "true_colour",
]
