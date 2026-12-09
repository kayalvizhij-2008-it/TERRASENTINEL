"""Shared serialization helpers for the environmental-intelligence endpoints."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from app.ml.thresholds import DISCLAIMER  # re-export: every dataset response carries it
from app.models.entities import PollutionReport

__all__ = ["DISCLAIMER", "utc_iso", "serialize_report", "haversine_deg"]

SYNTHETIC_SOURCE = "synthetic_demo_dataset"
SAMPLE_NOTE = "Sample & simulated data"


def utc_iso(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.isoformat()


def serialize_report(report: PollutionReport, include_contact: bool = False) -> dict[str, Any]:
    """Community report DTO. ``contact_email`` is never included unless
    ``include_contact`` is explicitly requested (it never is by public routes)."""
    image_url = None
    if report.image_path:
        # Path.name is cross-platform (storage paths may contain backslashes on Windows)
        from pathlib import Path as _Path

        image_url = f"/api/reports/images/{_Path(report.image_path).name}"
    payload: dict[str, Any] = {
        "id": report.id,
        "location_name": report.location_name,
        "lat": report.lat,
        "lon": report.lon,
        "category": report.category,
        "severity": report.severity,
        "description": report.description,
        "status": report.status,
        "reporter_name": report.reporter_name,
        "image_url": image_url,
        "created_at": utc_iso(report.created_at),
        "updated_at": utc_iso(report.updated_at),
        "source": report.source,
        "hotspot_id": report.hotspot_id,
    }
    if include_contact:
        payload["contact_email"] = report.contact_email
    return payload


def haversine_deg(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in kilometres between two WGS84 points."""
    from math import asin, cos, radians, sin, sqrt

    r = 6371.0
    dlat = radians(lat2 - lat1)
    dlon = radians(lon2 - lon1)
    a = sin(dlat / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlon / 2) ** 2
    return 2 * r * asin(sqrt(a))
