"""Minimal cloud-optimised GeoTIFF reader using HTTP range requests.

Some environments block GDAL's native library (application-control policy), so
TerraSentinel carries its own reader for the exact case it needs: windowed reads
of tiled, Deflate-compressed Sentinel-2 / Landsat COGs. rasterio remains the
preferred fast path when it is importable.
"""

from __future__ import annotations

import http.client
import math
import struct
import threading
import time
import urllib.parse
import zlib
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from typing import Any

import numpy as np

_TYPE_SIZE = {1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 16: 8}
_HEADER_BYTES = 131072
_MAX_TILE_FETCHES = 400


class CogError(RuntimeError):
    """Raised when a COG cannot be read."""


_local = threading.local()
_HEADER_CACHE: dict[str, bytes] = {}
_HEADER_LOCK = threading.Lock()


def _connection(host: str) -> http.client.HTTPSConnection:
    conn = getattr(_local, "conn", None)
    if conn is None or conn.host != host or conn.sock is None:
        conn = http.client.HTTPSConnection(host, timeout=60)
        _local.conn = conn
    return conn


def _drop_connection() -> None:
    conn = getattr(_local, "conn", None)
    if conn is not None:
        try:
            conn.close()
        except Exception:  # noqa: BLE001
            pass
    _local.conn = None


def _range_get(url: str, start: int, end: int, timeout: float = 60.0, retries: int = 4) -> bytes:
    """Fetch a byte range over a kept-alive connection (much faster than one-off requests)."""
    parsed = urllib.parse.urlparse(url)
    host = parsed.netloc
    path = parsed.path + (f"?{parsed.query}" if parsed.query else "")
    expected = end - start + 1
    last_error: Exception | None = None

    for attempt in range(retries):
        try:
            conn = _connection(host)
            conn.request("GET", path, headers={"Range": f"bytes={start}-{end}", "Host": host})
            response = conn.getresponse()
            data = response.read()
            if response.status in (200, 206):
                if response.status == 200 and len(data) > expected * 1.05:
                    raise CogError("The imagery host ignored the HTTP range request")
                return data
            raise CogError(f"HTTP {response.status} from imagery host")
        except CogError as exc:
            last_error = exc
            _drop_connection()
        except Exception as exc:  # noqa: BLE001 - resets happen under parallel load
            last_error = exc
            _drop_connection()
        time.sleep(0.25 * (attempt + 1))
    raise CogError(f"Range request failed for {url}: {last_error}")


def _header(url: str) -> bytes:
    with _HEADER_LOCK:
        cached = _HEADER_CACHE.get(url)
    if cached is not None:
        return cached
    head = _range_get(url, 0, _HEADER_BYTES - 1)
    with _HEADER_LOCK:
        if len(_HEADER_CACHE) > 96:
            _HEADER_CACHE.clear()
        _HEADER_CACHE[url] = head
    return head


@dataclass
class CogLevel:
    width: int
    height: int
    tile_width: int
    tile_height: int
    offsets: list[int]
    counts: list[int]
    compression: int
    predictor: int
    bits: int
    sample_format: int

    @property
    def tiles_across(self) -> int:
        return math.ceil(self.width / self.tile_width)


@dataclass
class CogDataset:
    url: str
    endian: str
    levels: list[CogLevel] = field(default_factory=list)

    @classmethod
    def open(cls, url: str) -> "CogDataset":
        head = _header(url)
        if head[:2] == b"II":
            endian = "<"
        elif head[:2] == b"MM":
            endian = ">"
        else:
            raise CogError(f"{url} is not a TIFF file")

        magic, ifd_offset = struct.unpack(endian + "HI", head[2:8])
        if magic != 42:
            raise CogError("BigTIFF or invalid TIFF is not supported by the built-in reader")

        levels: list[CogLevel] = []
        seen: set[int] = set()
        while ifd_offset and ifd_offset not in seen and len(levels) < 8:
            seen.add(ifd_offset)
            tags, next_ifd = cls._parse_ifd(head, ifd_offset, endian, url)
            level = cls._build_level(tags)
            if level is not None:
                levels.append(level)
            ifd_offset = next_ifd

        if not levels:
            raise CogError("No readable image directories were found in the COG")
        return cls(url=url, endian=endian, levels=levels)

    @staticmethod
    def _parse_ifd(head: bytes, offset: int, endian: str, url: str) -> tuple[dict[int, list[Any]], int]:
        if offset + 2 > len(head):
            raise CogError("TIFF directory is outside the fetched header")
        count = struct.unpack(endian + "H", head[offset : offset + 2])[0]
        entries_end = offset + 2 + count * 12 + 4
        if entries_end > len(head):
            head = _range_get(url, 0, max(entries_end, len(head)) - 1)

        tags: dict[int, list[Any]] = {}
        for index in range(count):
            base = offset + 2 + index * 12
            tag, typ, ncount = struct.unpack(endian + "HHI", head[base : base + 8])
            size = _TYPE_SIZE.get(typ, 1) * ncount
            if size <= 4:
                raw = head[base + 8 : base + 8 + size]
            else:
                pointer = struct.unpack(endian + "I", head[base + 8 : base + 12])[0]
                if pointer + size > len(head):
                    raw = _range_get(url, pointer, pointer + size - 1)
                else:
                    raw = head[pointer : pointer + size]

            if typ == 3:
                values = list(struct.unpack(endian + f"{ncount}H", raw[: ncount * 2]))
            elif typ == 4:
                values = list(struct.unpack(endian + f"{ncount}I", raw[: ncount * 4]))
            elif typ == 11:
                values = list(struct.unpack(endian + f"{ncount}f", raw[: ncount * 4]))
            elif typ in (1, 2, 7):
                values = [raw.rstrip(b"\x00").decode("ascii", "replace")]
            else:
                values = []
            tags[tag] = values

        next_ifd = struct.unpack(endian + "I", head[offset + 2 + count * 12 : offset + 6 + count * 12])[0]
        return tags, next_ifd

    @staticmethod
    def _build_level(tags: dict[int, list[Any]]) -> CogLevel | None:
        try:
            width = int(tags[256][0])
            height = int(tags[257][0])
            compression = int(tags.get(259, [1])[0])
            bits = int(tags.get(258, [8])[0])
            predictor = int(tags.get(317, [1])[0])
            sample_format = int(tags.get(339, [1])[0])
        except (KeyError, IndexError, TypeError):
            return None

        if 322 in tags and 323 in tags:
            tile_w = int(tags[322][0])
            tile_h = int(tags[323][0])
            offsets = [int(v) for v in tags.get(324, [])]
            counts = [int(v) for v in tags.get(325, [])]
        elif 273 in tags:
            tile_w = width
            tile_h = int(tags.get(278, [min(height, 512)])[0])
            offsets = [int(v) for v in tags.get(273, [])]
            counts = [int(v) for v in tags.get(279, [])]
        else:
            return None

        if not offsets or not counts:
            return None
        return CogLevel(
            width=width,
            height=height,
            tile_width=tile_w,
            tile_height=tile_h,
            offsets=offsets,
            counts=counts,
            compression=compression,
            predictor=predictor,
            bits=bits,
            sample_format=sample_format,
        )

    def pick_level(self, target_pixels: int) -> CogLevel:
        """Choose the smallest overview whose width covers the target resolution."""
        usable = [level for level in self.levels if level.width >= 16]
        for level in sorted(usable, key=lambda l: l.width):
            if level.width >= target_pixels:
                return level
        return max(usable, key=lambda l: l.width)

    def read_window(
        self,
        level: CogLevel,
        col0: int,
        row0: int,
        col1: int,
        row1: int,
    ) -> np.ndarray:
        col0 = max(0, min(col0, level.width - 1))
        row0 = max(0, min(row0, level.height - 1))
        col1 = max(col0 + 1, min(col1, level.width))
        row1 = max(row0 + 1, min(row1, level.height))

        tw, th = level.tile_width, level.tile_height
        tiles_x = level.tiles_across
        tx0, tx1 = col0 // tw, (col1 - 1) // tw
        ty0, ty1 = row0 // th, (row1 - 1) // th
        if (tx1 - tx0 + 1) * (ty1 - ty0 + 1) > _MAX_TILE_FETCHES:
            raise CogError("Requested window covers too many tiles")

        mosaic = np.zeros(((ty1 - ty0 + 1) * th, (tx1 - tx0 + 1) * tw), dtype=np.uint16)
        tasks: list[tuple[int, int, int, int]] = []
        for ty in range(ty0, ty1 + 1):
            for tx in range(tx0, tx1 + 1):
                index = ty * tiles_x + tx
                if index >= len(level.offsets):
                    continue
                tasks.append((tx, ty, level.offsets[index], level.counts[index]))

        def fetch(task: tuple[int, int, int, int]) -> tuple[int, int, np.ndarray]:
            tx, ty, offset, count = task
            if count <= 0:
                return tx, ty, np.zeros((th, tw), dtype=np.uint16)
            payload = _range_get(self.url, offset, offset + count - 1)
            return tx, ty, self._decode_tile(payload, level)

        with ThreadPoolExecutor(max_workers=4) as pool:
            for tx, ty, tile in pool.map(fetch, tasks):
                y0 = (ty - ty0) * th
                x0 = (tx - tx0) * tw
                mosaic[y0 : y0 + th, x0 : x0 + tw] = tile

        return mosaic[row0 - ty0 * th : row1 - ty0 * th, col0 - tx0 * tw : col1 - tx0 * tw]

    def _decode_tile(self, payload: bytes, level: CogLevel) -> np.ndarray:
        tw, th = level.tile_width, level.tile_height
        if level.compression in (8, 32946):
            try:
                raw = zlib.decompress(payload)
            except zlib.error:
                raw = zlib.decompress(payload, -15)
        elif level.compression in (1, 5):
            raw = payload
        else:
            raise CogError(f"Unsupported COG compression code {level.compression}")

        dtype = np.dtype(self.endian + ("u2" if level.bits == 16 else "u1"))
        expected = tw * th
        values = np.frombuffer(raw, dtype=dtype, count=min(expected, len(raw) // dtype.itemsize))
        if values.size < expected:
            padded = np.zeros(expected, dtype=dtype)
            padded[: values.size] = values
            values = padded
        tile = values.reshape(th, tw).astype(np.uint32)

        if level.predictor == 2:
            tile = np.cumsum(tile, axis=1)
        # Horizontal differencing wraps at the sample width, so mask explicitly.
        tile &= (1 << level.bits) - 1
        return tile.astype(np.uint16)


def lonlat_to_utm(lon: float, lat: float, zone: int, south: bool) -> tuple[float, float]:
    """WGS84 geographic -> UTM easting/northing (Snyder equations)."""
    a = 6378137.0
    f = 1 / 298.257223563
    k0 = 0.9996
    e2 = f * (2 - f)
    ep2 = e2 / (1 - e2)

    lon0 = math.radians((zone - 1) * 6 - 180 + 3)
    phi = math.radians(lat)
    lam = math.radians(lon)

    n = a / math.sqrt(1 - e2 * math.sin(phi) ** 2)
    t = math.tan(phi) ** 2
    c = ep2 * math.cos(phi) ** 2
    a_ = math.cos(phi) * (lam - lon0)
    m = a * (
        (1 - e2 / 4 - 3 * e2**2 / 64 - 5 * e2**3 / 256) * phi
        - (3 * e2 / 8 + 3 * e2**2 / 32 + 45 * e2**3 / 1024) * math.sin(2 * phi)
        + (15 * e2**2 / 256 + 45 * e2**3 / 1024) * math.sin(4 * phi)
        - (35 * e2**3 / 3072) * math.sin(6 * phi)
    )

    easting = k0 * n * (
        a_
        + (1 - t + c) * a_**3 / 6
        + (5 - 18 * t + t**2 + 72 * c - 58 * ep2) * a_**5 / 120
    ) + 500000.0
    northing = k0 * (
        m
        + n
        * math.tan(phi)
        * (
            a_**2 / 2
            + (5 - t + 9 * c + 4 * c**2) * a_**4 / 24
            + (61 - 58 * t + t**2 + 600 * c - 330 * ep2) * a_**6 / 720
        )
    )
    if south:
        northing += 10000000.0
    return easting, northing


def read_window_from_cog(
    url: str,
    bbox: list[float],
    target_width: int,
    target_height: int,
    transform: list[float],
    epsg: int,
    nodata: int = 0,
) -> np.ndarray:
    """Read a lon/lat bbox from a COG into a (target_height, target_width) array."""
    if not transform or len(transform) < 6:
        raise CogError("The scene does not expose a raster transform (proj:transform)")

    zone = epsg % 100
    south = 32000 <= epsg < 33000 and epsg >= 32700
    if not 32600 <= epsg < 32800:
        raise CogError(f"Only UTM EPSG codes are supported by the built-in COG reader (got {epsg})")

    west, south_lat, east, north_lat = bbox
    dataset = CogDataset.open(url)
    pixel_width, _, origin_x, _, pixel_height, origin_y = transform[:6]

    x_min, y_max = lonlat_to_utm(west, north_lat, zone, south)
    x_max, y_min = lonlat_to_utm(east, south_lat, zone, south)

    col0_full = int(math.floor((x_min - origin_x) / pixel_width))
    col1_full = int(math.ceil((x_max - origin_x) / pixel_width))
    row0_full = int(math.floor((y_max - origin_y) / pixel_height))
    row1_full = int(math.ceil((y_min - origin_y) / pixel_height))

    aoi_cols = max(col1_full - col0_full, 1)
    # Pick the coarsest overview that still resolves the requested grid, which
    # keeps range requests small without inventing resolution.
    level = dataset.levels[0]
    for candidate in sorted(dataset.levels, key=lambda l: l.width):
        scale = candidate.width / float(dataset.levels[0].width)
        if aoi_cols * scale >= target_width * 0.6:
            level = candidate
            break

    scale = level.width / float(dataset.levels[0].width)
    col0 = int(col0_full * scale)
    col1 = int(math.ceil(col1_full * scale))
    row0 = int(row0_full * scale)
    row1 = int(math.ceil(row1_full * scale))

    data = dataset.read_window(level, col0, row0, col1, row1)
    if data.size == 0:
        raise CogError("The requested area falls outside this scene")

    # Nearest-neighbour decimation onto the requested grid.
    rows, cols = data.shape
    row_idx = np.linspace(0, rows - 1, min(target_height, rows)).astype(np.int32)
    col_idx = np.linspace(0, cols - 1, min(target_width, cols)).astype(np.int32)
    sampled = data[np.ix_(row_idx, col_idx)]

    if sampled.shape != (target_height, target_width):
        pad_rows = target_height - sampled.shape[0]
        pad_cols = target_width - sampled.shape[1]
        sampled = np.pad(
            sampled,
            ((0, max(pad_rows, 0)), (0, max(pad_cols, 0))),
            mode="edge",
        )[:target_height, :target_width]

    return sampled.astype(np.float32)


__all__ = ["CogDataset", "CogError", "lonlat_to_utm", "read_window_from_cog"]
