"""Grounded AI explanations for computed environmental analyses.

The model only ever sees numbers this backend computed. If no LLM is
configured, a deterministic rule-based summary is produced and explicitly
flagged as not AI-generated. The analysis endpoints never depend on the LLM.
"""

from __future__ import annotations

import json
import logging
from typing import Any

from app.config import settings
from app.services.http import get_client

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """You are TerraSentinel's environmental analyst.
You receive JSON produced by deterministic satellite analysis (Sentinel-2/Landsat reflectance indices).
Absolute rules:
1. Use ONLY numbers present in the input. Never invent measurements, dates, place names or events.
2. Never state or imply deforestation, drought, fire, flooding, pollution or illegal activity as fact.
   Frame such possibilities as hypotheses and say what evidence would be needed.
3. Clearly separate observed measurement from interpretation.
4. Respect data-quality limits: if valid pixel coverage is low or cloud cover is high, say the result is uncertain.
5. Be precise, calm and non-alarmist. No marketing language.
Return ONLY a JSON object with exactly these keys:
{"summary": string, "key_findings": [string], "numeric_observations": [string],
 "affected_area": {"description": string, "area_km2": number|null},
 "hypotheses": [string], "limitations": [string], "next_steps": [string],
 "confidence": {"level": "high"|"moderate"|"low", "rationale": string}}
"""


def _snapshot_context(snapshot: dict[str, Any]) -> dict[str, Any]:
    """Trim the analysis payload to the numbers the model is allowed to cite."""
    before = snapshot.get("before", {})
    after = snapshot.get("after", {})
    return {
        "location": snapshot.get("location"),
        "periods": {
            "before": before.get("period"),
            "after": after.get("period"),
        },
        "scenes": {
            "before": before.get("scene"),
            "after": after.get("scene"),
        },
        "indices": {
            "before": {k: v.get("stats") for k, v in (before.get("indices") or {}).items()},
            "after": {k: v.get("stats") for k, v in (after.get("indices") or {}).items()},
            "deltas": snapshot.get("deltas"),
            "thresholds": snapshot.get("request", {}).get("thresholds"),
        },
        "change": {
            "classes": (snapshot.get("change") or {}).get("classes"),
            "stats": (snapshot.get("change") or {}).get("stats"),
            "method": (snapshot.get("change") or {}).get("method"),
        },
        "data_quality": snapshot.get("data_quality"),
        "computed_observations": snapshot.get("observations"),
        "sources": snapshot.get("provenance", {}).get("sources"),
        "known_limitations": snapshot.get("provenance", {}).get("limitations"),
    }


def rule_based_summary(snapshot: dict[str, Any], question: str) -> dict[str, Any]:
    """Deterministic explanation derived only from computed values."""
    location = snapshot.get("location") or {}
    before = snapshot.get("before") or {}
    after = snapshot.get("after") or {}
    deltas = snapshot.get("deltas") or {}
    change = snapshot.get("change") or {}
    quality = snapshot.get("data_quality") or {}

    area = location.get("area_km2") or 0
    label = location.get("label") or "the selected area"
    date_before = before.get("scene", {}).get("acquired_date", "n/a")
    date_after = after.get("scene", {}).get("acquired_date", "n/a")

    findings: list[str] = []
    numeric: list[str] = []

    for key in ("ndvi", "ndwi", "mndwi"):
        delta = deltas.get(key)
        if not delta:
            continue
        name = key.upper()
        direction = "increased" if delta["delta"] > 0 else ("decreased" if delta["delta"] < 0 else "was unchanged")
        numeric.append(
            f"Mean {name} {direction} by {delta['delta']:+.3f} "
            f"({delta['delta_percent']:+.1f}%) between {date_before} ({delta['mean_before']:.3f}) "
            f"and {date_after} ({delta['mean_after']:.3f})."
        )

    stats = change.get("stats") or {}
    if stats:
        findings.append(
            f"{stats.get('changed_percent_of_valid', 0):.1f}% of valid pixels "
            f"({stats.get('changed_area_km2', 0):,.1f} km2) crossed the configured change thresholds."
        )
        for row in sorted(
            (change.get("classes") or []),
            key=lambda c: c.get("area_km2", 0),
            reverse=True,
        )[:2]:
            if row.get("key") not in ("no_data", "stable") and row.get("area_km2", 0) > 0:
                findings.append(
                    f"{row['label']}: {row['area_km2']:,.1f} km2 ({row['percent']:.1f}% of valid pixels)."
                )

    ndvi = deltas.get("ndvi") or {}
    if ndvi:
        if ndvi["delta"] <= -0.1:
            summary = (
                f"Mean NDVI across {label} ({area:,.1f} km2) fell by {abs(ndvi['delta_percent']):.1f}% "
                f"between {date_before} and {date_after}, indicating a measurable reduction in "
                "vegetation vigour or cover in the analysed pixels."
            )
        elif ndvi["delta"] >= 0.1:
            summary = (
                f"Mean NDVI across {label} ({area:,.1f} km2) rose by {ndvi['delta_percent']:.1f}% "
                f"between {date_before} and {date_after}, indicating increased vegetation vigour or cover."
            )
        else:
            summary = (
                f"Mean NDVI across {label} ({area:,.1f} km2) changed by {ndvi['delta_percent']:+.1f}% "
                f"between {date_before} and {date_after}, which is within the noise expected from "
                "phenology, atmosphere and acquisition geometry."
            )
    else:
        summary = (
            f"Satellite indices were computed for {label} ({area:,.1f} km2); no NDVI delta is available "
            "for these two acquisitions."
        )

    confidence_level = quality.get("confidence") or "moderate"
    min_valid = quality.get("min_valid_percent") or 0

    next_steps = [
        "Compare against a multi-year seasonal baseline for the same month to separate phenology from structural change.",
        "Inspect higher-resolution imagery (e.g. Planet or airborne survey) for any candidate change hotspots.",
        "Cross-check with land-cover or land-use records and local ground observations before drawing conclusions.",
    ]
    if min_valid < 60:
        next_steps.insert(
            0,
            "Repeat the analysis over a season with less cloud cover to raise valid-pixel coverage.",
        )

    return {
        "summary": summary,
        "key_findings": findings or ["No change class exceeded the configured thresholds."],
        "numeric_observations": numeric,
        "affected_area": {
            "description": f"{label} - bounding box {location.get('bbox')}",
            "area_km2": area,
        },
        "hypotheses": [
            "The measured index change may reflect seasonal phenology, harvest cycles, rainfall variability or land-management decisions.",
            "A real land-cover transition cannot be confirmed from spectral indices alone; it requires corroborating datasets.",
        ],
        "limitations": [
            f"Cloud-free valid coverage: {quality.get('valid_percent_before')}% before, "
            f"{quality.get('valid_percent_after')}% after.",
            "Each date is a single acquisition, not a temporal composite; atmosphere and viewing geometry differ.",
            "Index thresholds are configurable heuristics, not physical event detectors.",
        ],
        "next_steps": next_steps,
        "confidence": {
            "level": confidence_level,
            "rationale": (
                f"Lowest valid-pixel coverage across the two dates is {min_valid:.0f}%. "
                "Confidence reflects data quality only, not the reality of any land-cover event."
            ),
        },
        "question": question,
    }


async def generate_insight(question: str, snapshot: dict[str, Any]) -> tuple[dict[str, Any], bool, str]:
    """Return (payload, ai_generated, engine_label)."""
    if not settings.llm_enabled:
        return rule_based_summary(snapshot, question), False, "rule-based (no LLM configured)"

    context = _snapshot_context(snapshot)
    payload = {
        "model": settings.llm_model,
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {
                "role": "user",
                "content": (
                    f"Question: {question}\n\n"
                    f"Computed analysis JSON:\n{json.dumps(context, default=str)[:24000]}"
                ),
            },
        ],
    }
    try:
        response = await get_client().post(
            f"{settings.llm_base_url.rstrip('/')}/chat/completions",
            json=payload,
            headers={"Authorization": f"Bearer {settings.llm_api_key}"},
            timeout=settings.llm_timeout_seconds,
        )
        if response.status_code != 200:
            raise RuntimeError(f"LLM returned HTTP {response.status_code}: {response.text[:200]}")
        content = response.json()["choices"][0]["message"]["content"]
        parsed = json.loads(content)
        required = ["summary", "key_findings", "numeric_observations", "hypotheses", "limitations", "next_steps"]
        if not all(key in parsed for key in required):
            raise ValueError("LLM response missing required keys")
        return parsed, True, settings.llm_model
    except Exception as exc:  # noqa: BLE001 - degrade instead of failing the page
        logger.warning("LLM insight failed (%s); falling back to rule-based summary", exc)
        fallback = rule_based_summary(snapshot, question)
        fallback["limitations"].append(
            f"The configured language model could not be reached ({type(exc).__name__}); "
            "this summary was generated deterministically from the computed statistics."
        )
        return fallback, False, "rule-based fallback"


__all__ = ["SYSTEM_PROMPT", "generate_insight", "rule_based_summary"]
