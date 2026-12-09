"""Community pollution reporting: submit, list and track reports.

POST /api/reports · GET /api/reports · GET /api/reports/{id} ·
GET /api/reports/images/{filename}

Reports submitted near an existing hotspot are linked to it and counted, so
multiple communities contribute to one shared risk picture.
"""

from __future__ import annotations

import logging
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api._common import DISCLAIMER, SYNTHETIC_SOURCE, haversine_deg, serialize_report, utc_iso
from app.config import settings
from app.database.session import get_db
from app.models.entities import (
    PollutionHotspot,
    PollutionReport,
    PollutionReportEvent,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/reports", tags=["community-reports"])

CATEGORIES = {
    "industrial_effluent", "sewage_waste", "agricultural_runoff",
    "solid_waste_dumping", "oil_fuel_spill", "heavy_metal",
    "airborne_deposit", "other",
}
SEVERITIES = {"low", "moderate", "high", "critical"}
STATUSES = {"open", "in_review", "resolved"}
MAX_IMAGE_BYTES = 5 * 1024 * 1024
CONTENT_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}
HOTSPOT_LINK_DISTANCE_KM = 2.5


class ReportListResponse(BaseModel):
    count: int
    reports: list[dict]


def _uploads_path() -> Path:
    path = settings.storage_path / "uploads"
    path.mkdir(parents=True, exist_ok=True)
    return path


def _serialize_detail(report: PollutionReport, db: Session) -> dict:
    payload = serialize_report(report)
    payload["status_timeline"] = [
        {
            "status": event.status,
            "changed_at": utc_iso(event.changed_at),
            "note": event.note,
        }
        for event in sorted(report.events, key=lambda e: utc_iso(e.changed_at) or "")
    ]
    hotspot = None
    if report.hotspot_id:
        hs = db.get(PollutionHotspot, report.hotspot_id)
        if hs:
            hotspot = {
                "id": hs.id,
                "name": hs.name,
                "severity": hs.severity,
                "score": round(hs.score, 1),
                "status": hs.status,
                "pollution_type": hs.pollution_type,
            }
    payload["related_hotspot"] = hotspot
    payload["data_source"] = SYNTHETIC_SOURCE
    payload["disclaimer"] = DISCLAIMER
    return payload


def _link_hotspot(db: Session, report: PollutionReport) -> None:
    """Community-to-community intelligence: attach the report to a nearby hotspot."""
    if report.lat is None or report.lon is None:
        return
    hotspots = list(db.scalars(select(PollutionHotspot)).all())
    best = None
    best_distance = HOTSPOT_LINK_DISTANCE_KM
    for hs in hotspots:
        distance = haversine_deg(report.lat, report.lon, hs.lat, hs.lon)
        if distance <= best_distance:
            best, best_distance = hs, distance
    if best is None:
        return
    report.hotspot_id = best.id
    best.report_count = (best.report_count or 0) + 1
    best.latest_summary = (
        f"Latest community report ({report.severity}): "
        + report.description[:180].replace("\n", " ")
    )
    best.last_observed_at = report.created_at or best.last_observed_at
    if report.severity in ("high", "critical") and best.status == "monitoring":
        best.status = "active"


# ---------------------------------------------------------------------------
# POST /api/reports
# ---------------------------------------------------------------------------
@router.post("", status_code=201, tags=["community-reports"])
async def create_report(
    location_name: str = Form(..., min_length=3, max_length=160),
    category: str = Form(...),
    severity: str = Form(...),
    description: str = Form(..., min_length=10, max_length=2000),
    lat: float | None = Form(None),
    lon: float | None = Form(None),
    reporter_name: str | None = Form(None, min_length=2, max_length=80),
    contact_email: str | None = Form(None, max_length=255),
    image: UploadFile | None = File(None),
    db: Session = Depends(get_db),
):
    if category not in CATEGORIES:
        raise HTTPException(
            status_code=422, detail=f"Invalid category '{category}'. Valid: {sorted(CATEGORIES)}"
        )
    if severity not in SEVERITIES:
        raise HTTPException(
            status_code=422, detail=f"Invalid severity '{severity}'. Valid: {sorted(SEVERITIES)}"
        )
    if lat is not None and not -90 <= lat <= 90:
        raise HTTPException(status_code=422, detail="lat must be between -90 and 90")
    if lon is not None and not -180 <= lon <= 180:
        raise HTTPException(status_code=422, detail="lon must be between -180 and 180")
    if contact_email and "@" not in contact_email:
        raise HTTPException(status_code=422, detail="contact_email must be a valid email address")

    image_path: str | None = None
    if image is not None and image.filename:
        content_type = (image.content_type or "").lower()
        if content_type not in CONTENT_TYPES:
            raise HTTPException(
                status_code=422,
                detail="image must be a JPEG, PNG or WebP file",
            )
        content = await image.read(MAX_IMAGE_BYTES + 1)
        if len(content) > MAX_IMAGE_BYTES:
            raise HTTPException(status_code=422, detail="image must be 5 MB or smaller")
        if not content:
            raise HTTPException(status_code=422, detail="uploaded image is empty")
        filename = f"{uuid.uuid4().hex}{CONTENT_TYPES[content_type]}"
        destination = _uploads_path() / filename
        destination.write_bytes(content)
        image_path = str(destination)

    report = PollutionReport(
        location_name=location_name.strip(),
        lat=lat,
        lon=lon,
        category=category,
        severity=severity,
        description=description.strip(),
        status="open",
        reporter_name=reporter_name.strip() if reporter_name else None,
        contact_email=contact_email.strip() if contact_email else None,
        image_path=image_path,
        source="community",
    )
    db.add(report)
    db.flush()
    db.add(
        PollutionReportEvent(
            report_id=report.id,
            status="open",
            note="Report submitted through the community portal.",
        )
    )
    _link_hotspot(db, report)
    db.commit()
    db.refresh(report)

    logger.info("Community report #%s created (%s at %s)", report.id, severity, report.location_name)
    return {**serialize_report(report), "data_source": SYNTHETIC_SOURCE, "disclaimer": DISCLAIMER}


# ---------------------------------------------------------------------------
# GET /api/reports  (community list — PDF exports live under /api/exports)
# ---------------------------------------------------------------------------
@router.get("", response_model=ReportListResponse, tags=["community-reports"])
async def list_reports(
    status: str | None = None,
    category: str | None = None,
    location_name: str | None = None,
    limit: int = 50,
    offset: int = 0,
    db: Session = Depends(get_db),
):
    if status and status not in STATUSES:
        raise HTTPException(status_code=422, detail=f"Invalid status '{status}'. Valid: {sorted(STATUSES)}")
    if category and category not in CATEGORIES:
        raise HTTPException(
            status_code=422, detail=f"Invalid category '{category}'. Valid: {sorted(CATEGORIES)}"
        )
    query = select(PollutionReport)
    if status:
        query = query.where(PollutionReport.status == status)
    if category:
        query = query.where(PollutionReport.category == category)
    if location_name:
        query = query.where(PollutionReport.location_name.ilike(f"%{location_name}%"))
    total = len(list(db.scalars(query).all()))
    rows = list(
        db.scalars(
            query.order_by(PollutionReport.created_at.desc())
            .offset(max(offset, 0))
            .limit(min(max(limit, 1), 200))
        ).all()
    )
    return {"count": total, "reports": [serialize_report(r) for r in rows]}


# ---------------------------------------------------------------------------
# GET /api/reports/images/{filename}
# ---------------------------------------------------------------------------
@router.get("/images/{filename}", tags=["community-reports"])
async def report_image(filename: str):
    if "/" in filename or "\\" in filename or ".." in filename:
        raise HTTPException(status_code=400, detail="Invalid image path")
    path = (_uploads_path() / filename).resolve()
    if not path.is_file() or path.parent != _uploads_path().resolve():
        raise HTTPException(status_code=404, detail="Image not found")
    suffix = path.suffix.lower()
    media = {".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}.get(suffix)
    if media is None:
        raise HTTPException(status_code=415, detail="Unsupported image type")
    return FileResponse(str(path), media_type=media)


# ---------------------------------------------------------------------------
# GET /api/reports/{id}
# ---------------------------------------------------------------------------
@router.get("/{report_id}", tags=["community-reports"])
async def get_report(report_id: int, db: Session = Depends(get_db)):
    report = db.get(PollutionReport, report_id)
    if not report:
        raise HTTPException(status_code=404, detail="Community report not found")
    return _serialize_detail(report, db)
