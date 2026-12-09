"""Report generation, listing and download."""

from __future__ import annotations

import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.config import settings
from app.database.session import get_db
from app.models.entities import Report
from app.schemas.requests import ReportIn
from app.services.ai_service import generate_insight
from app.services.environmental_analysis import compare
from app.services.report_service import build_report
from app.utils.geo import GeometryError, normalize_aoi

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/reports", tags=["reports"])


def _serialize(report: Report) -> dict:
    return {
        "id": report.id,
        "title": report.title,
        "location_name": report.location_name,
        "date_before": report.date_before,
        "date_after": report.date_after,
        "indices": report.indices,
        "created_at": report.created_at.isoformat() if report.created_at else None,
        "size_bytes": report.size_bytes,
        "download_url": f"/api/reports/{report.id}/download",
        "status": "ready",
    }


@router.get("/exports")
async def list_reports(db: Session = Depends(get_db), limit: int = 25):
    """List generated satellite-change PDF exports (community pollution reports
    live at GET /api/reports)."""
    rows = db.query(Report).order_by(Report.created_at.desc()).limit(min(limit, 100)).all()
    return {"count": len(rows), "reports": [_serialize(row) for row in rows]}


@router.post("/generate")
async def generate(body: ReportIn, db: Session = Depends(get_db)):
    try:
        aoi = normalize_aoi(body.aoi.model_dump(exclude_none=True))
    except GeometryError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    analysis = await compare(
        aoi,
        {"start": body.before.start.isoformat(), "end": body.before.end.isoformat()},
        {"start": body.after.start.isoformat(), "end": body.after.end.isoformat()},
        index_names=list(body.indices),
        cloud_max=body.cloud_max,
    )

    narrative: dict | None = None
    if body.include_ai:
        question = (
            f"Explain the environmental changes between {analysis['before']['scene']['acquired_date']} "
            f"and {analysis['after']['scene']['acquired_date']} for {aoi['label']}, and state what "
            "should be investigated next."
        )
        payload, ai_generated, engine = await generate_insight(question, analysis)
        narrative = {**payload, "engine": engine, "ai_generated": ai_generated}

    title = body.title or f"Environmental change report - {aoi['label']}"
    pdf = build_report(analysis, title, narrative)

    stamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    filename = f"terrasentinel-{stamp}.pdf"
    path = settings.reports_path / filename
    path.write_bytes(pdf)

    report = Report(
        project_id=body.project_id,
        title=title,
        location_name=aoi["label"],
        date_before=analysis["before"]["scene"]["acquired_date"],
        date_after=analysis["after"]["scene"]["acquired_date"],
        indices=list(body.indices),
        parameters={
            "before": body.before.model_dump(mode="json"),
            "after": body.after.model_dump(mode="json"),
            "cloud_max": body.cloud_max,
            "include_ai": body.include_ai,
        },
        summary={
            "deltas": analysis["deltas"],
            "change": analysis.get("change", {}).get("stats") if analysis.get("change") else None,
            "observations": analysis["observations"],
            "data_quality": analysis["data_quality"],
            "narrative_engine": narrative.get("engine") if narrative else None,
        },
        file_path=str(path),
        size_bytes=len(pdf),
    )
    db.add(report)
    db.commit()
    db.refresh(report)

    return {
        "report": _serialize(report),
        "analysis_summary": {
            "location": analysis["location"],
            "deltas": analysis["deltas"],
            "change": analysis.get("change", {}).get("stats") if analysis.get("change") else None,
            "observations": analysis["observations"],
            "data_quality": analysis["data_quality"],
            "narrative": narrative,
            "imagery": {
                "before": analysis["before"]["imagery"],
                "after": analysis["after"]["imagery"],
                "change_map": (analysis.get("change") or {}).get("map_image"),
            },
            "scenes": {
                "before": analysis["before"]["scene"],
                "after": analysis["after"]["scene"],
            },
            "provenance": analysis["provenance"],
        },
    }


@router.get("/exports/{report_id}")
async def get_report(report_id: int, db: Session = Depends(get_db)):
    report = db.get(Report, report_id)
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    return {**_serialize(report), "summary": report.summary}


@router.get("/{report_id}/download")
async def download_report(report_id: int, db: Session = Depends(get_db)):
    report = db.get(Report, report_id)
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    from pathlib import Path

    path = Path(report.file_path)
    if not path.exists():
        raise HTTPException(
            status_code=410,
            detail="The report file is no longer on disk. Regenerate it from the Reports page.",
        )
    return FileResponse(
        str(path),
        media_type="application/pdf",
        filename=f"terrasentinel-report-{report.id}.pdf",
    )
