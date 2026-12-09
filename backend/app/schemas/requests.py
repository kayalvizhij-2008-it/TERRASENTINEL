"""Pydantic request schemas. Validation happens before any provider call."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator, model_validator

IndexName = Literal["ndvi", "ndwi", "mndwi"]


class PeriodIn(BaseModel):
    start: date
    end: date

    @model_validator(mode="after")
    def _check(self) -> "PeriodIn":
        if self.end < self.start:
            raise ValueError("period end must be on or after period start")
        if (self.end - self.start) > timedelta(days=400):
            raise ValueError("period must be 400 days or shorter")
        if self.start > date.today() + timedelta(days=1):
            raise ValueError("period start cannot be in the future")
        return self


class AOIIn(BaseModel):
    mode: Literal["point", "bbox", "polygon"] | None = None
    lat: float | None = Field(default=None, ge=-90, le=90)
    lon: float | None = Field(default=None, ge=-180, le=180)
    size_km: float | None = Field(default=None, gt=0, le=120)
    bbox: list[float] | None = None
    polygon: dict[str, Any] | None = None
    name: str | None = Field(default=None, max_length=200)

    @field_validator("bbox")
    @classmethod
    def _bbox_len(cls, value: list[float] | None) -> list[float] | None:
        if value is not None and len(value) != 4:
            raise ValueError("bbox must be [west, south, east, north]")
        return value


class ImagerySearchIn(BaseModel):
    aoi: AOIIn
    period: PeriodIn
    cloud_max: float = Field(default=40, ge=0, le=100)
    limit: int = Field(default=12, ge=1, le=50)
    source: Literal["earth-search", "cdse", "landsat"] = "earth-search"


class ImageryProcessIn(BaseModel):
    aoi: AOIIn
    period: PeriodIn
    mode: Literal["truecolor", "falsecolor", "ndvi", "ndwi", "mndwi"] = "truecolor"
    cloud_max: float = Field(default=40, ge=0, le=100)
    width: int = Field(default=1024, ge=128, le=2048)
    height: int = Field(default=768, ge=128, le=2048)


class ComparisonIn(BaseModel):
    aoi: AOIIn
    before: PeriodIn
    after: PeriodIn
    indices: list[IndexName] = Field(default_factory=lambda: ["ndvi", "ndwi"])
    cloud_max: float = Field(default=40, ge=0, le=100)
    thresholds: dict[str, float] | None = None
    project_id: int | None = None

    @field_validator("indices")
    @classmethod
    def _dedupe(cls, value: list[str]) -> list[str]:
        seen: list[str] = []
        for item in value:
            if item not in seen:
                seen.append(item)
        if not seen:
            raise ValueError("at least one index is required")
        return seen

    @model_validator(mode="after")
    def _order(self) -> "ComparisonIn":
        if self.after.start <= self.before.start:
            raise ValueError("the 'after' window must start after the 'before' window")
        return self


class ChangeDetectionIn(ComparisonIn):
    pass


class SingleIndexIn(BaseModel):
    aoi: AOIIn
    period: PeriodIn
    cloud_max: float = Field(default=40, ge=0, le=100)


class TimeseriesIn(BaseModel):
    aoi: AOIIn
    index: IndexName = "ndvi"
    months: int = Field(default=6, ge=2, le=12)
    end: date | None = None
    cloud_max: float = Field(default=55, ge=0, le=100)


class InsightIn(BaseModel):
    question: str = Field(min_length=3, max_length=800)
    aoi: AOIIn
    before: PeriodIn
    after: PeriodIn
    indices: list[IndexName] = Field(default_factory=lambda: ["ndvi", "ndwi"])
    cloud_max: float = Field(default=40, ge=0, le=100)


class ReportIn(BaseModel):
    aoi: AOIIn
    before: PeriodIn
    after: PeriodIn
    indices: list[IndexName] = Field(default_factory=lambda: ["ndvi", "ndwi"])
    cloud_max: float = Field(default=40, ge=0, le=100)
    title: str | None = Field(default=None, max_length=180)
    include_ai: bool = True
    project_id: int | None = None


class ProjectIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    aoi: AOIIn
    monitoring_start: date | None = None
    monitoring_end: date | None = None


class LocationQuery(BaseModel):
    q: str = Field(min_length=2, max_length=120)
    limit: int = Field(default=6, ge=1, le=12)
