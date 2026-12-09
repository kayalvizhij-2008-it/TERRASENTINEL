"""AI insights grounded in a freshly computed analysis."""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.entities import AIInsight, EnvironmentalAnalysis
from app.schemas.requests import InsightIn
from app.services.ai_service import generate_insight
from app.services.environmental_analysis import compare
from app.utils.geo import GeometryError, normalize_aoi

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["insights"])


@router.post("/insights")
async def insights(body: InsightIn, db: Session = Depends(get_db)):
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

    narrative, ai_generated, engine = await generate_insight(body.question, analysis)

    analysis_id: int | None = None
    try:
        record = EnvironmentalAnalysis(
            aoi_geometry=aoi["geometry"],
            bbox=aoi["bbox"],
            date_before=analysis["before"]["scene"]["acquired_date"],
            date_after=analysis["after"]["scene"]["acquired_date"],
            indices=list(body.indices),
            results={
                "deltas": analysis["deltas"],
                "change": analysis.get("change"),
                "data_quality": analysis["data_quality"],
                "observations": analysis["observations"],
            },
            parameters={
                "cloud_max": body.cloud_max,
                "question": body.question,
            },
            valid_pixel_percent=float(analysis["data_quality"]["min_valid_percent"] or 0),
        )
        db.add(record)
        db.flush()
        analysis_id = record.id
        db.add(
            AIInsight(
                analysis_id=record.id,
                question=body.question,
                response=narrative,
                model=engine,
                ai_generated=ai_generated,
            )
        )
        db.commit()
    except Exception as exc:  # noqa: BLE001 - insight delivery is the priority
        db.rollback()
        logger.warning("Could not persist insight: %s", exc)

    return {
        "insight": {
            **narrative,
            "engine": engine,
            "ai_generated": ai_generated,
            "grounding_note": (
                "Every figure below was computed by TerraSentinel from satellite pixels for this "
                "area and date pair. The language model only explains those numbers."
            ),
        },
        "analysis_id": analysis_id,
        "context": {
            "location": analysis["location"],
            "before": {
                "period": analysis["before"]["period"],
                "scene": analysis["before"]["scene"],
                "stats": {
                    key: value["stats"] for key, value in analysis["before"]["indices"].items()
                },
                "imagery": analysis["before"]["imagery"],
                "warnings": analysis["before"]["warnings"],
                "valid_percent": analysis["before"]["valid_percent"],
            },
            "after": {
                "period": analysis["after"]["period"],
                "scene": analysis["after"]["scene"],
                "stats": {
                    key: value["stats"] for key, value in analysis["after"]["indices"].items()
                },
                "imagery": analysis["after"]["imagery"],
                "warnings": analysis["after"]["warnings"],
                "valid_percent": analysis["after"]["valid_percent"],
            },
            "deltas": analysis["deltas"],
            "change": analysis.get("change"),
            "data_quality": analysis["data_quality"],
            "observations": analysis["observations"],
            "provenance": analysis["provenance"],
            "thresholds": analysis["request"]["thresholds"],
        },
    }
