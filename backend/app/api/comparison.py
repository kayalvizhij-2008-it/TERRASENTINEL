"""Date-to-date comparison and change detection."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.entities import ChangeDetectionResult, EnvironmentalAnalysis
from app.schemas.requests import ChangeDetectionIn, ComparisonIn
from app.services.environmental_analysis import compare
from app.utils.geo import GeometryError, normalize_aoi

router = APIRouter(prefix="/api", tags=["comparison"])


def _normalize(aoi_in) -> dict:
    return normalize_aoi(aoi_in.model_dump(exclude_none=True))


def _persist(db: Session, body: ComparisonIn, aoi: dict, result: dict) -> int | None:
    try:
        record = EnvironmentalAnalysis(
            project_id=body.project_id,
            aoi_geometry=aoi["geometry"],
            bbox=aoi["bbox"],
            date_before=result["before"]["scene"]["acquired_date"],
            date_after=result["after"]["scene"]["acquired_date"],
            indices=result["request"]["indices"],
            results={
                "deltas": result["deltas"],
                "data_quality": result["data_quality"],
                "observations": result["observations"],
                "location": result["location"],
            },
            parameters=result["request"],
            valid_pixel_percent=float(result["data_quality"]["min_valid_percent"] or 0),
        )
        db.add(record)
        db.flush()
        change = result.get("change")
        if change:
            db.add(
                ChangeDetectionResult(
                    analysis_id=record.id,
                    method=change["method"],
                    thresholds=change["thresholds"],
                    stats=change["stats"],
                    classes=change["classes"],
                )
            )
        db.commit()
        return record.id
    except Exception:  # noqa: BLE001 - persistence must not break the analysis
        db.rollback()
        return None


@router.post("/comparison")
async def comparison(body: ComparisonIn, db: Session = Depends(get_db)):
    try:
        aoi = _normalize(body.aoi)
    except GeometryError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    result = await compare(
        aoi,
        {"start": body.before.start.isoformat(), "end": body.before.end.isoformat()},
        {"start": body.after.start.isoformat(), "end": body.after.end.isoformat()},
        index_names=list(body.indices),
        cloud_max=body.cloud_max,
        thresholds=body.thresholds,
    )
    result["analysis_id"] = _persist(db, body, aoi, result)
    return result


@router.post("/change-detection")
async def change_detection(body: ChangeDetectionIn, db: Session = Depends(get_db)):
    try:
        aoi = _normalize(body.aoi)
    except GeometryError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    result = await compare(
        aoi,
        {"start": body.before.start.isoformat(), "end": body.before.end.isoformat()},
        {"start": body.after.start.isoformat(), "end": body.after.end.isoformat()},
        index_names=list(body.indices),
        cloud_max=body.cloud_max,
        thresholds=body.thresholds,
    )
    analysis_id = _persist(db, body, aoi, result)
    if not result.get("change"):
        raise HTTPException(
            status_code=422,
            detail="Change classification requires a usable NDVI pair for both dates.",
        )
    return {
        "analysis_id": analysis_id,
        "location": result["location"],
        "periods": {"before": result["before"]["period"], "after": result["after"]["period"]},
        "scenes": {"before": result["before"]["scene"], "after": result["after"]["scene"]},
        "deltas": result["deltas"],
        "change": result["change"],
        "data_quality": result["data_quality"],
        "observations": result["observations"],
        "provenance": result["provenance"],
    }
