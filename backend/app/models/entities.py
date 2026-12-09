"""Persistence models.

Geometry is stored as GeoJSON (JSON/JSONB) so the same models run on SQLite
for local development and on PostgreSQL + PostGIS in production, where the
migration in ``database/migrations/001_init.sql`` adds a real ``geography``
column and GiST index for spatial queries.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.session import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    display_name: Mapped[str] = mapped_column(String(120), default="Explorer")
    organisation: Mapped[str | None] = mapped_column(String(160), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    projects: Mapped[list[MonitoringProject]] = relationship(back_populates="owner")


class MonitoringProject(Base):
    __tablename__ = "monitoring_projects"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    name: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    location_name: Mapped[str | None] = mapped_column(String(240), nullable=True)
    center_lat: Mapped[float] = mapped_column(Float)
    center_lon: Mapped[float] = mapped_column(Float)
    bbox: Mapped[list[float]] = mapped_column(JSON)
    area_km2: Mapped[float] = mapped_column(Float, default=0.0)
    monitoring_start: Mapped[str | None] = mapped_column(String(10), nullable=True)
    monitoring_end: Mapped[str | None] = mapped_column(String(10), nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="active")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow
    )

    owner: Mapped[User | None] = relationship(back_populates="projects")
    areas: Mapped[list[AreaOfInterest]] = relationship(
        back_populates="project", cascade="all, delete-orphan"
    )
    analyses: Mapped[list[EnvironmentalAnalysis]] = relationship(
        back_populates="project", cascade="all, delete-orphan"
    )


class AreaOfInterest(Base):
    __tablename__ = "areas_of_interest"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("monitoring_projects.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(String(240), default="Area of interest")
    geometry: Mapped[dict[str, Any]] = mapped_column(JSON)
    bbox: Mapped[list[float]] = mapped_column(JSON)
    centroid_lat: Mapped[float] = mapped_column(Float)
    centroid_lon: Mapped[float] = mapped_column(Float)
    area_km2: Mapped[float] = mapped_column(Float, default=0.0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    project: Mapped[MonitoringProject] = relationship(back_populates="areas")


class SatelliteScene(Base):
    __tablename__ = "satellite_scenes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    provider: Mapped[str] = mapped_column(String(60))
    collection: Mapped[str] = mapped_column(String(60))
    scene_id: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    acquired_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    cloud_cover: Mapped[float | None] = mapped_column(Float, nullable=True)
    platform: Mapped[str | None] = mapped_column(String(40), nullable=True)
    resolution_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    bbox: Mapped[list[float] | None] = mapped_column(JSON, nullable=True)
    assets: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    metadata_rows: Mapped[list[ImageMetadata]] = relationship(
        back_populates="scene", cascade="all, delete-orphan"
    )


class ImageMetadata(Base):
    __tablename__ = "image_metadata"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    scene_id: Mapped[int] = mapped_column(ForeignKey("satellite_scenes.id", ondelete="CASCADE"))
    asset_key: Mapped[str] = mapped_column(String(40))
    band: Mapped[str | None] = mapped_column(String(20), nullable=True)
    href: Mapped[str] = mapped_column(Text)
    resolution_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    scene: Mapped[SatelliteScene] = relationship(back_populates="metadata_rows")


class EnvironmentalAnalysis(Base):
    __tablename__ = "environmental_analyses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    project_id: Mapped[int | None] = mapped_column(
        ForeignKey("monitoring_projects.id", ondelete="CASCADE"), nullable=True
    )
    aoi_geometry: Mapped[dict[str, Any]] = mapped_column(JSON)
    bbox: Mapped[list[float]] = mapped_column(JSON)
    date_before: Mapped[str] = mapped_column(String(10))
    date_after: Mapped[str] = mapped_column(String(10))
    indices: Mapped[list[str]] = mapped_column(JSON)
    results: Mapped[dict[str, Any]] = mapped_column(JSON)
    parameters: Mapped[dict[str, Any]] = mapped_column(JSON)
    valid_pixel_percent: Mapped[float] = mapped_column(Float, default=0.0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    project: Mapped[MonitoringProject | None] = relationship(back_populates="analyses")
    change_results: Mapped[list[ChangeDetectionResult]] = relationship(
        back_populates="analysis", cascade="all, delete-orphan"
    )
    insights: Mapped[list[AIInsight]] = relationship(
        back_populates="analysis", cascade="all, delete-orphan"
    )


class IndicatorTimeSeries(Base):
    __tablename__ = "indicator_time_series"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    project_id: Mapped[int | None] = mapped_column(
        ForeignKey("monitoring_projects.id", ondelete="CASCADE"), nullable=True
    )
    index_name: Mapped[str] = mapped_column(String(12))
    observed_at: Mapped[str] = mapped_column(String(10))
    value: Mapped[float] = mapped_column(Float)
    valid_percent: Mapped[float] = mapped_column(Float, default=0.0)
    scene_ref: Mapped[str | None] = mapped_column(String(320), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class ChangeDetectionResult(Base):
    __tablename__ = "change_detection_results"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    analysis_id: Mapped[int] = mapped_column(
        ForeignKey("environmental_analyses.id", ondelete="CASCADE")
    )
    method: Mapped[str] = mapped_column(String(80))
    thresholds: Mapped[dict[str, Any]] = mapped_column(JSON)
    stats: Mapped[dict[str, Any]] = mapped_column(JSON)
    classes: Mapped[list[dict[str, Any]]] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    analysis: Mapped[EnvironmentalAnalysis] = relationship(back_populates="change_results")


class AIInsight(Base):
    __tablename__ = "ai_insights"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    analysis_id: Mapped[int | None] = mapped_column(
        ForeignKey("environmental_analyses.id", ondelete="CASCADE"), nullable=True
    )
    question: Mapped[str] = mapped_column(Text)
    response: Mapped[dict[str, Any]] = mapped_column(JSON)
    model: Mapped[str | None] = mapped_column(String(80), nullable=True)
    ai_generated: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    analysis: Mapped[EnvironmentalAnalysis | None] = relationship(back_populates="insights")


class Location(Base):
    """Environmental monitoring location (water, groundwater, industrial, ...)."""

    __tablename__ = "locations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(200), unique=True, index=True)
    region: Mapped[str] = mapped_column(String(200), default="")
    type: Mapped[str] = mapped_column(String(40), default="river", index=True)
    lat: Mapped[float] = mapped_column(Float)
    lon: Mapped[float] = mapped_column(Float)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    risk_score: Mapped[float] = mapped_column(Float, default=0.0, index=True)
    risk_label: Mapped[str] = mapped_column(String(16), default="low", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow
    )

    readings: Mapped[list[WaterQualityReading]] = relationship(
        back_populates="location", cascade="all, delete-orphan"
    )
    hotspots: Mapped[list[PollutionHotspot]] = relationship(
        back_populates="location", cascade="all, delete-orphan"
    )


class WaterQualityReading(Base):
    """A single water-quality observation.

    ``data_source`` records provenance: ``synthetic_demo_dataset`` (sample data),
    ``sensor``, ``lab`` or ``import``. Sample readings are never laboratory results.
    """

    __tablename__ = "water_quality_readings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    location_id: Mapped[int] = mapped_column(
        ForeignKey("locations.id", ondelete="CASCADE"), index=True
    )
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    ph: Mapped[float | None] = mapped_column(Float, nullable=True)
    turbidity_ntu: Mapped[float | None] = mapped_column(Float, nullable=True)
    dissolved_oxygen_mg_l: Mapped[float | None] = mapped_column(Float, nullable=True)
    conductivity_us_cm: Mapped[float | None] = mapped_column(Float, nullable=True)
    tds_mg_l: Mapped[float | None] = mapped_column(Float, nullable=True)
    bod_mg_l: Mapped[float | None] = mapped_column(Float, nullable=True)
    nitrate_mg_l: Mapped[float | None] = mapped_column(Float, nullable=True)
    phosphate_mg_l: Mapped[float | None] = mapped_column(Float, nullable=True)
    coliform_mpn: Mapped[float | None] = mapped_column(Float, nullable=True)
    data_source: Mapped[str] = mapped_column(String(40), default="synthetic_demo_dataset")
    source_note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    location: Mapped[Location] = relationship(back_populates="readings")


class PollutionHotspot(Base):
    __tablename__ = "pollution_hotspots"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    location_id: Mapped[int | None] = mapped_column(
        ForeignKey("locations.id", ondelete="SET NULL"), nullable=True, index=True
    )
    name: Mapped[str] = mapped_column(String(200))
    region: Mapped[str] = mapped_column(String(200), default="")
    lat: Mapped[float] = mapped_column(Float)
    lon: Mapped[float] = mapped_column(Float)
    severity: Mapped[str] = mapped_column(String(16), default="moderate", index=True)
    score: Mapped[float] = mapped_column(Float, default=0.0)
    pollution_type: Mapped[str] = mapped_column(String(60), default="other", index=True)
    status: Mapped[str] = mapped_column(String(24), default="active", index=True)
    drivers: Mapped[list[Any]] = mapped_column(JSON, default=list)
    report_count: Mapped[int] = mapped_column(Integer, default=0)
    latest_summary: Mapped[str] = mapped_column(Text, default="")
    last_observed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow
    )

    location: Mapped[Location | None] = relationship(back_populates="hotspots")
    reports: Mapped[list[PollutionReport]] = relationship(back_populates="hotspot")


class PollutionReport(Base):
    """Community-submitted pollution report.

    ``contact_email`` is stored for follow-up only and is NEVER returned by any
    API response.
    """

    __tablename__ = "pollution_reports"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    location_name: Mapped[str] = mapped_column(String(160), index=True)
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lon: Mapped[float | None] = mapped_column(Float, nullable=True)
    category: Mapped[str] = mapped_column(String(60), index=True)
    severity: Mapped[str] = mapped_column(String(16), default="moderate", index=True)
    description: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), default="open", index=True)
    reporter_name: Mapped[str | None] = mapped_column(String(80), nullable=True)
    contact_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    image_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    hotspot_id: Mapped[int | None] = mapped_column(
        ForeignKey("pollution_hotspots.id", ondelete="SET NULL"), nullable=True
    )
    source: Mapped[str] = mapped_column(String(24), default="community")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, index=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow
    )

    events: Mapped[list[PollutionReportEvent]] = relationship(
        back_populates="report", cascade="all, delete-orphan"
    )
    hotspot: Mapped[PollutionHotspot | None] = relationship(back_populates="reports")


class PollutionReportEvent(Base):
    __tablename__ = "pollution_report_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    report_id: Mapped[int] = mapped_column(
        ForeignKey("pollution_reports.id", ondelete="CASCADE"), index=True
    )
    status: Mapped[str] = mapped_column(String(16))
    note: Mapped[str | None] = mapped_column(String(400), nullable=True)
    changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    report: Mapped[PollutionReport] = relationship(back_populates="events")


class AIAnalysis(Base):
    """Persisted result of POST /api/ai/analyze."""

    __tablename__ = "ai_analysis"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    scope: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    risk_score: Mapped[float] = mapped_column(Float, default=0.0)
    risk_class: Mapped[str] = mapped_column(String(16), default="low", index=True)
    confidence: Mapped[float] = mapped_column(Float, default=0.0)
    payload: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    ai_generated: Mapped[bool] = mapped_column(Boolean, default=True)
    engine: Mapped[str] = mapped_column(String(60), default="ml_pipeline_v1")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, index=True
    )


class EnvironmentalAlert(Base):
    __tablename__ = "environmental_alerts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    alert_type: Mapped[str] = mapped_column(String(48), index=True)
    severity: Mapped[str] = mapped_column(String(16), default="info", index=True)
    title: Mapped[str] = mapped_column(String(240))
    detail: Mapped[str] = mapped_column(Text, default="")
    location_id: Mapped[int | None] = mapped_column(
        ForeignKey("locations.id", ondelete="SET NULL"), nullable=True
    )
    location_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    status: Mapped[str] = mapped_column(String(16), default="active", index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, index=True
    )


class Report(Base):
    __tablename__ = "reports"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    project_id: Mapped[int | None] = mapped_column(
        ForeignKey("monitoring_projects.id", ondelete="SET NULL"), nullable=True
    )
    analysis_id: Mapped[int | None] = mapped_column(
        ForeignKey("environmental_analyses.id", ondelete="SET NULL"), nullable=True
    )
    title: Mapped[str] = mapped_column(String(240))
    location_name: Mapped[str | None] = mapped_column(String(240), nullable=True)
    date_before: Mapped[str] = mapped_column(String(10))
    date_after: Mapped[str] = mapped_column(String(10))
    indices: Mapped[list[str]] = mapped_column(JSON)
    parameters: Mapped[dict[str, Any]] = mapped_column(JSON)
    summary: Mapped[dict[str, Any]] = mapped_column(JSON)
    file_path: Mapped[str] = mapped_column(Text)
    size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
