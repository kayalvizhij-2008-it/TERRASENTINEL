"""AI risk intelligence endpoints: POST /api/ai/analyze, GET /api/ai/analyses."""

from __future__ import annotations

import logging
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api._common import utc_iso
from app.database.session import get_db
from app.ml.analyze import run_analysis
from app.models.entities import AIAnalysis

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/ai", tags=["ai"])


class AIAnalyzeIn(BaseModel):
    scope: Literal["location", "region", "all"] = "all"
    location_id: int | None = Field(None, ge=1)
    region: str | None = Field(None, min_length=2, max_length=120)
    focus_parameter: str | None = Field(None, max_length=60)
    notes: str | None = Field(None, max_length=1000)

    @model_validator(mode="after")
    def _require_scope_target(self) -> "AIAnalyzeIn":
        if self.scope == "location" and self.location_id is None:
            raise ValueError("location_id is required when scope is 'location'")
        if self.scope == "region" and not (self.region and self.region.strip()):
            raise ValueError("region is required when scope is 'region'")
        return self


@router.post("/analyze", tags=["ai"])
async def analyze(body: AIAnalyzeIn, db: Session = Depends(get_db)) -> dict[str, Any]:
    try:
        payload = run_analysis(db, body.model_dump())
    except ValueError as exc:
        message = str(exc)
        status = 404 if "not found" in message.lower() or "no monitoring" in message.lower() else 422
        raise HTTPException(status_code=status, detail=message) from exc
    logger.info(
        "AI analysis #%s: risk=%s (%s, confidence %.2f)",
        payload.get("analysis_id"),
        payload["risk"]["score"],
        payload["risk"]["class"],
        payload["risk"]["confidence"],
    )
    return payload


@router.get("/analyses", tags=["ai"])
async def list_analyses(
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    rows = list(
        db.scalars(select(AIAnalysis).order_by(AIAnalysis.created_at.desc()).limit(limit)).all()
    )
    analyses = [
        {
            "analysis_id": row.id,
            "created_at": utc_iso(row.created_at),
            "scope": row.scope,
            "risk": {
                "score": row.risk_score,
                "class": row.risk_class,
                "confidence": row.confidence,
            },
            "ai_generated": row.ai_generated,
            "engine": row.engine,
        }
        for row in rows
    ]
    return {"count": len(analyses), "analyses": analyses}
