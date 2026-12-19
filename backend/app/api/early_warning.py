"""Early-warning endpoints: GET /api/early-warnings, POST /api/copilot/ask."""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.services import cache as ttl_cache
from app.services.copilot_service import answer_question
from app.services.early_warning import build_early_warnings

router = APIRouter(prefix="/api", tags=["early-warning"])

WARNING_CATEGORIES = ("threshold", "trend", "forecast", "hotspot", "community")


@router.get("/early-warnings", tags=["early-warning"])
async def early_warnings(
    severity: Literal["critical", "high", "moderate", "low"] | None = Query(None),
    category: Literal["threshold", "trend", "forecast", "hotspot", "community"] | None = Query(None),
    limit: int = Query(100, ge=1, le=300),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Warnings generated from stored readings, trends, forecasts and reports."""
    key = f"early-warnings:{severity}:{category}:{limit}"
    cached = ttl_cache.get(key)
    if cached is not None:
        return cached
    payload = build_early_warnings(db, severity=severity, category=category, limit=limit)
    return ttl_cache.set(key, payload, 60)


class CopilotQuestion(BaseModel):
    question: str = Field(min_length=3, max_length=500)


@router.post("/copilot/ask", tags=["copilot"])
async def copilot_ask(body: CopilotQuestion, db: Session = Depends(get_db)) -> dict[str, Any]:
    """Answer a natural-language question from stored data only (no LLM)."""
    key = f"copilot:{body.question.strip().lower()}"
    cached = ttl_cache.get(key)
    if cached is not None:
        return cached
    payload = answer_question(db, body.question)
    return ttl_cache.set(key, payload, 30)
