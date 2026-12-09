"""PNG rendering helpers for index previews, change maps and true colour."""

from __future__ import annotations

import base64
import io

import numpy as np
from PIL import Image

# Perceptually ordered colour ramps (hex), low -> high.
RAMPS: dict[str, list[str]] = {
    "ndvi": ["#5b3a1e", "#a8682c", "#d8c46b", "#e8e59a", "#9fd45c", "#4faf52", "#1e7a3c", "#0b3d22"],
    "ndwi": ["#4a3b2a", "#8a6b3f", "#c9b98a", "#a9d9c6", "#6fc7d9", "#38a9d6", "#1f6fb2", "#123a68"],
    "mndwi": ["#4a3b2a", "#8a6b3f", "#cbbd93", "#b2e0d0", "#78cdd6", "#38a2d0", "#1d64a8", "#0f2f57"],
}

CHANGE_COLORS = {
    0: (60, 70, 85),
    1: (92, 107, 122),
    2: (213, 244, 91),
    3: (255, 128, 109),
    4: (56, 221, 242),
    5: (47, 111, 168),
}

NO_DATA_RGBA = (10, 16, 26, 0)


def _lerp_color(c1: tuple[int, int, int], c2: tuple[int, int, int], t: float) -> tuple[float, float, float]:
    return (
        c1[0] + (c2[0] - c1[0]) * t,
        c1[1] + (c2[1] - c1[1]) * t,
        c1[2] + (c2[2] - c1[2]) * t,
    )


def _hex_to_rgb(value: str) -> tuple[int, int, int]:
    value = value.lstrip("#")
    return (int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16))


def apply_ramp(index: np.ndarray, ramp: str) -> np.ndarray:
    """Map a [-1, 1] index raster onto an RGBA image (invalid -> transparent)."""
    colors = [_hex_to_rgb(c) for c in RAMPS.get(ramp, RAMPS["ndvi"])]
    arr = np.asarray(index, dtype=np.float32)
    normalized = np.clip((arr + 1.0) / 2.0, 0.0, 1.0)
    segments = len(colors) - 1
    scaled = normalized * segments
    idx = np.clip(np.floor(scaled).astype(np.int16), 0, segments - 1)
    frac = (scaled - idx).astype(np.float32)

    rgba = np.zeros((*arr.shape, 4), dtype=np.uint8)
    for channel in range(3):
        low = np.take(np.array([c[channel] for c in colors], dtype=np.float32), idx)
        high = np.take(np.array([c[channel] for c in colors], dtype=np.float32), idx + 1)
        values = low + (high - low) * frac
        rgba[..., channel] = np.clip(values, 0, 255).astype(np.uint8)
    rgba[..., 3] = 255
    invalid = ~np.isfinite(arr)
    rgba[invalid] = NO_DATA_RGBA
    return rgba


def change_map_rgba(classes: np.ndarray) -> np.ndarray:
    arr = np.asarray(classes).astype(np.int16)
    rgba = np.zeros((*arr.shape, 4), dtype=np.uint8)
    for code, color in CHANGE_COLORS.items():
        selected = arr == code
        rgba[selected, 0] = color[0]
        rgba[selected, 1] = color[1]
        rgba[selected, 2] = color[2]
        rgba[selected, 3] = 0 if code == 0 else 235
    return rgba


def rgba_to_png_base64(rgba: np.ndarray, max_size: int = 640) -> str:
    image = Image.fromarray(rgba, mode="RGBA")
    image = _fit(image, max_size)
    buffer = io.BytesIO()
    image.save(buffer, format="PNG", optimize=True)
    return base64.b64encode(buffer.getvalue()).decode("ascii")


def rgb_to_png_base64(rgb: np.ndarray, max_size: int = 640) -> str:
    image = Image.fromarray(np.ascontiguousarray(rgb), mode="RGB")
    image = _fit(image, max_size)
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", quality=88)
    return "data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")


def png_bytes_to_base64(payload: bytes) -> str:
    mime = "image/png" if payload[:8] == b"\x89PNG\r\n\x1a\n" else "image/jpeg"
    return f"data:{mime};base64," + base64.b64encode(payload).decode("ascii")


def _fit(image: Image.Image, max_size: int) -> Image.Image:
    if max(image.size) <= max_size:
        return image
    ratio = max_size / float(max(image.size))
    new_size = (max(int(image.width * ratio), 1), max(int(image.height * ratio), 1))
    return image.resize(new_size, Image.LANCZOS)
