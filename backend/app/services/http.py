"""HTTP plumbing: shared async client, retries and timeouts."""

from __future__ import annotations

import asyncio
import logging
from typing import Any

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

_client: httpx.AsyncClient | None = None


def get_client() -> httpx.AsyncClient:
    global _client
    if _client is None or _client.is_closed:
        _client = httpx.AsyncClient(
            timeout=httpx.Timeout(settings.request_timeout_seconds, connect=10.0),
            headers={"User-Agent": settings.nominatim_user_agent},
            follow_redirects=True,
        )
    return _client


async def close_client() -> None:
    global _client
    if _client is not None and not _client.is_closed:
        await _client.aclose()
    _client = None


class UpstreamError(RuntimeError):
    """An upstream provider failed or timed out."""

    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


async def request_json(
    method: str,
    url: str,
    *,
    json_body: dict[str, Any] | None = None,
    params: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
    retries: int = 2,
    timeout: float | None = None,
) -> dict[str, Any]:
    last_error: Exception | None = None
    for attempt in range(retries + 1):
        try:
            response = await get_client().request(
                method,
                url,
                json=json_body,
                params=params,
                headers=headers,
                timeout=timeout or settings.request_timeout_seconds,
            )
            if response.status_code == 429:
                retry_after = min(float(response.headers.get("retry-after", 2)), 10.0)
                logger.warning("Rate limited by %s, retrying in %.1fs", url, retry_after)
                await asyncio.sleep(retry_after)
                last_error = UpstreamError("Provider rate limit reached", 429)
                continue
            if response.status_code >= 500:
                last_error = UpstreamError(
                    f"Provider returned HTTP {response.status_code}", 502
                )
                await asyncio.sleep(0.6 * (attempt + 1))
                continue
            if response.status_code >= 400:
                detail = response.text[:300]
                raise UpstreamError(
                    f"Provider rejected the request (HTTP {response.status_code}): {detail}",
                    400 if response.status_code == 400 else 502,
                )
            return response.json()
        except (httpx.TimeoutException, httpx.TransportError) as exc:
            last_error = exc
            logger.warning("Request to %s failed (%s) attempt %s", url, exc, attempt + 1)
            await asyncio.sleep(0.5 * (attempt + 1))
    raise UpstreamError(f"Unable to reach the satellite data provider: {last_error}")


async def request_bytes(
    url: str,
    *,
    params: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
    timeout: float | None = None,
    retries: int = 1,
) -> tuple[bytes, str]:
    last_error: Exception | None = None
    for attempt in range(retries + 1):
        try:
            response = await get_client().get(
                url,
                params=params,
                headers=headers,
                timeout=timeout or settings.request_timeout_seconds,
            )
            if response.status_code == 200:
                return response.content, response.headers.get("content-type", "")
            last_error = UpstreamError(
                f"Imagery request failed with HTTP {response.status_code}", 502
            )
        except (httpx.TimeoutException, httpx.TransportError) as exc:
            last_error = exc
        if attempt < retries:
            await asyncio.sleep(0.7 * (attempt + 1))
    raise UpstreamError(f"Unable to retrieve imagery: {last_error}")
