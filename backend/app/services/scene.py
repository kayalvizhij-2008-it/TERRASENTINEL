"""Shared satellite scene record used across providers."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import Any


@dataclass
class SceneRecord:
    id: str
    provider: str
    collection: str
    acquired_at: datetime | None
    cloud_cover: float | None
    platform: str | None
    bbox: list[float]
    assets: dict[str, str] = field(default_factory=dict)
    properties: dict[str, Any] = field(default_factory=dict)
    resolution_m: float | None = None

    @property
    def acquired_date(self) -> str:
        return self.acquired_at.strftime("%Y-%m-%d") if self.acquired_at else "unknown"

    def as_dict(self, include_assets: bool = False) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "id": self.id,
            "provider": self.provider,
            "collection": self.collection,
            "acquired_at": self.acquired_at.isoformat() if self.acquired_at else None,
            "acquired_date": self.acquired_date,
            "cloud_cover": round(self.cloud_cover, 2) if self.cloud_cover is not None else None,
            "platform": self.platform,
            "resolution_m": self.resolution_m,
            "bbox": self.bbox,
        }
        if include_assets:
            payload["assets"] = self.assets
        return payload
