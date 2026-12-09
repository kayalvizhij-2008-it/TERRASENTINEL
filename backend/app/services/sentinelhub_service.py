"""Sentinel Hub Process API client.

Used for true-colour / index rendering when OAuth client credentials are
configured. Tokens are cached and refreshed automatically; requests never
leave the backend.
"""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Any

from app.config import settings
from app.services.http import UpstreamError, get_client, request_bytes

logger = logging.getLogger(__name__)

TRUE_COLOUR_EVALSCRIPT = """
//VERSION=3
function setup() {
  return { input: ["B02", "B03", "B04", "dataMask"], output: { bands: 4 } };
}
function evaluatePixel(s) {
  return [2.5 * s.B04, 2.5 * s.B03, 2.5 * s.B02, s.dataMask];
}
"""

FALSE_COLOUR_EVALSCRIPT = """
//VERSION=3
function setup() {
  return { input: ["B03", "B04", "B08", "dataMask"], output: { bands: 4 } };
}
function evaluatePixel(s) {
  return [2.5 * s.B08, 2.5 * s.B04, 2.5 * s.B03, s.dataMask];
}
"""

INDEX_EVALSCRIPT = """
//VERSION=3
function setup() {
  return { input: ["B03", "B04", "B08", "B11", "dataMask"], output: { bands: 4 } };
}
function ramp(v) {
  if (v < -0.1) return [0.32, 0.20, 0.10];
  if (v < 0.1) return [0.55, 0.40, 0.20];
  if (v < 0.2) return [0.85, 0.78, 0.42];
  if (v < 0.35) return [0.63, 0.83, 0.36];
  if (v < 0.55) return [0.31, 0.69, 0.32];
  return [0.12, 0.48, 0.24];
}
function waterRamp(v) {
  if (v < -0.1) return [0.29, 0.23, 0.16];
  if (v < 0.05) return [0.54, 0.42, 0.25];
  if (v < 0.15) return [0.66, 0.73, 0.55];
  if (v < 0.3) return [0.44, 0.79, 0.85];
  return [0.12, 0.42, 0.70];
}
function evaluatePixel(s) {
  var index = INDEX_NAME;
  var c = (index === "ndvi") ? ramp(index) : waterRamp(index);
  return [c[0], c[1], c[2], s.dataMask];
}
"""


class SentinelHubClient:
    def __init__(self) -> None:
        self._token: str | None = None
        self._expires_at: float = 0.0
        self._lock = asyncio.Lock()

    @property
    def enabled(self) -> bool:
        return settings.sentinelhub_enabled

    async def _get_token(self, force: bool = False) -> str:
        async with self._lock:
            if not force and self._token and time.time() < self._expires_at - 60:
                return self._token

            client = get_client()
            try:
                response = await client.post(
                    settings.sentinelhub_token_url,
                    data={
                        "grant_type": "client_credentials",
                        "client_id": settings.sentinelhub_client_id,
                        "client_secret": settings.sentinelhub_client_secret,
                    },
                    headers={"Content-Type": "application/x-www-form-urlencoded"},
                )
            except Exception as exc:  # noqa: BLE001 - normalised below
                raise UpstreamError(
                    "Unable to reach Sentinel Hub authentication service", 502
                ) from exc

            if response.status_code != 200:
                raise UpstreamError(
                    f"Sentinel Hub authentication failed (HTTP {response.status_code}). "
                    "Check SENTINELHUB_CLIENT_ID / SENTINELHUB_CLIENT_SECRET.",
                    502,
                )
            payload = response.json()
            self._token = payload.get("access_token")
            self._expires_at = time.time() + float(payload.get("expires_in", 3600))
            if not self._token:
                raise UpstreamError("Sentinel Hub did not return an access token", 502)
            return self._token

    async def render(
        self,
        mode: str,
        bbox: list[float],
        start: str,
        end: str,
        *,
        width: int,
        height: int,
        cloud_max: float = 40,
    ) -> bytes:
        if not self.enabled:
            raise UpstreamError("Sentinel Hub credentials are not configured", 503)

        if mode == "ndvi":
            evalscript = INDEX_EVALSCRIPT.replace("INDEX_NAME", '"ndvi"')
        elif mode == "ndwi":
            evalscript = INDEX_EVALSCRIPT.replace("INDEX_NAME", '"ndwi"')
        elif mode == "mndwi":
            evalscript = INDEX_EVALSCRIPT.replace("INDEX_NAME", '"mndwi"')
        elif mode == "falsecolor":
            evalscript = FALSE_COLOUR_EVALSCRIPT
        else:
            evalscript = TRUE_COLOUR_EVALSCRIPT

        payload: dict[str, Any] = {
            "input": {
                "bounds": {
                    "bbox": bbox,
                    "properties": {"crs": "http://www.opengis.net/def/crs/EPSG/0/4326"},
                },
                "data": [
                    {
                        "type": "sentinel-2-l2a",
                        "dataFilter": {
                            "timeRange": {"from": f"{start}T00:00:00Z", "to": f"{end}T23:59:59Z"},
                            "maxCloudCoverage": int(min(max(cloud_max, 0), 100)),
                            "mosaickingOrder": "leastCC",
                        },
                        "processing": {"upsampling": "BICUBIC"},
                    }
                ],
            },
            "output": {
                "width": width,
                "height": height,
                "responses": [{"identifier": "default", "format": {"type": "image/png"}}],
            },
            "evalscript": evalscript,
        }

        for attempt in range(2):
            token = await self._get_token(force=attempt > 0)
            client = get_client()
            try:
                response = await client.post(
                    f"{settings.sentinelhub_base_url}/api/v1/process",
                    json=payload,
                    headers={"Authorization": f"Bearer {token}", "Accept": "image/png"},
                    timeout=90.0,
                )
            except Exception as exc:  # noqa: BLE001
                raise UpstreamError("Sentinel Hub Process API timed out", 504) from exc

            if response.status_code == 401 and attempt == 0:
                logger.info("Sentinel Hub token rejected, refreshing")
                continue
            if response.status_code == 200:
                return response.content
            detail = response.text[:400]
            raise UpstreamError(
                f"Sentinel Hub Process API error (HTTP {response.status_code}): {detail}",
                502 if response.status_code >= 500 else 400,
            )
        raise UpstreamError("Sentinel Hub rejected the credentials", 502)

    async def statistics(self, bbox: list[float], start: str, end: str) -> dict[str, Any]:
        """Statistical API NDVI summary - used only as a cross-check."""
        if not self.enabled:
            raise UpstreamError("Sentinel Hub credentials are not configured", 503)
        token = await self._get_token()
        payload = {
            "input": {
                "bounds": {
                    "bbox": bbox,
                    "properties": {"crs": "http://www.opengis.net/def/crs/EPSG/0/4326"},
                },
                "data": [
                    {
                        "type": "sentinel-2-l2a",
                        "dataFilter": {"timeRange": {"from": f"{start}T00:00:00Z", "to": f"{end}T23:59:59Z"}},
                    }
                ],
            },
            "aggregation": {
                "timeRange": {"from": f"{start}T00:00:00Z", "to": f"{end}T23:59:59Z"},
                "aggregationInterval": {"of": "P30D"},
                "evalscript": "//VERSION=3\nfunction setup(){return{input:[\"B04\",\"B08\",\"dataMask\"],output:[{id:\"ndvi\",bands:1},{id:\"dataMask\",bands:1}]}}\nfunction evaluatePixel(s){return{ndvi:[(s.B08-s.B04)/(s.B08+s.B04)],dataMask:[s.dataMask]}}",
                "resx": 20,
                "resy": 20,
            },
            "calculations": {"default": {}},
        }
        from app.services.http import request_json

        return await request_json(
            "POST",
            f"{settings.sentinelhub_base_url}/api/v1/statistics",
            json_body=payload,
            headers={"Authorization": f"Bearer {token}"},
            retries=0,
        )


sentinelhub = SentinelHubClient()

__all__ = ["sentinelhub", "request_bytes"]
