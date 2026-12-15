"""Tiny in-process TTL cache (no Redis dependency).

Used for the slow, repeatable upstream lookups: the GIBS layer catalogue
(which probes tile availability), place search and reverse geocoding.
Entries expire by TTL; the cache is bounded so a long-lived process
cannot grow without limit.
"""

from __future__ import annotations

import time
from typing import Any

_MAX_ENTRIES = 512
_store: dict[str, tuple[float, Any]] = {}


def get(key: str) -> Any | None:
    hit = _store.get(key)
    if hit is None:
        return None
    expires_at, value = hit
    if expires_at < time.monotonic():
        _store.pop(key, None)
        return None
    return value


def set(key: str, value: Any, ttl_seconds: float) -> Any:
    if len(_store) >= _MAX_ENTRIES:
        _store.clear()
    _store[key] = (time.monotonic() + ttl_seconds, value)
    return value


def clear() -> None:
    _store.clear()
