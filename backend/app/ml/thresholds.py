"""Configurable reference thresholds for water-quality parameters.

These are *reference* bands assembled from widely used drinking-water and
aquatic-life guideline values (WHO / BIS / EPA style ranges). They are
heuristics for prioritising investigation — they are not site-specific
regulatory limits, and every API response that uses them is labelled as
sample/demo data unless real measurements are loaded.
"""

from __future__ import annotations

from typing import Any

# direction: "above"  → too high is bad
#            "below"  → too low is bad
#            "outside_range" → both sides are bad (bounds in warn/critical pairs)
PARAMETERS: dict[str, dict[str, Any]] = {
    "ph": {
        "label": "pH",
        "unit": "pH",
        "ideal": 7.0,
        "min_valid": 6.5,
        "max_valid": 8.5,
        "warn": 6.5,
        "critical": 6.0,
        "warn_high": 8.5,
        "critical_high": 9.0,
        "direction": "outside_range",
        "weight": 0.10,
        "description": "Acidity/alkalinity. Aquatic life and treatment are sensitive outside 6.5-8.5.",
    },
    "turbidity_ntu": {
        "label": "Turbidity",
        "unit": "NTU",
        "ideal": 1.0,
        "min_valid": 0.0,
        "max_valid": 5.0,
        "warn": 10.0,
        "critical": 25.0,
        "direction": "above",
        "weight": 0.10,
        "description": "Cloudiness from suspended solids; often rises with runoff or discharge.",
    },
    "dissolved_oxygen_mg_l": {
        "label": "Dissolved oxygen",
        "unit": "mg/L",
        "ideal": 7.0,
        "min_valid": 5.0,
        "max_valid": 14.0,
        "warn": 5.0,
        "critical": 3.0,
        "direction": "below",
        "weight": 0.15,
        "description": "Oxygen available to aquatic life; low values often indicate organic pollution.",
    },
    "conductivity_us_cm": {
        "label": "Conductivity",
        "unit": "µS/cm",
        "ideal": 300.0,
        "min_valid": 50.0,
        "max_valid": 1000.0,
        "warn": 1000.0,
        "critical": 2000.0,
        "direction": "above",
        "weight": 0.08,
        "description": "Ion concentration; elevated values can indicate industrial or saline influence.",
    },
    "tds_mg_l": {
        "label": "Total dissolved solids",
        "unit": "mg/L",
        "ideal": 200.0,
        "min_valid": 30.0,
        "max_valid": 500.0,
        "warn": 500.0,
        "critical": 1000.0,
        "direction": "above",
        "weight": 0.08,
        "description": "Dissolved material load; tracks with conductivity.",
    },
    "bod_mg_l": {
        "label": "Biochemical oxygen demand",
        "unit": "mg/L",
        "ideal": 1.0,
        "min_valid": 0.0,
        "max_valid": 3.0,
        "warn": 3.0,
        "critical": 6.0,
        "direction": "above",
        "weight": 0.12,
        "description": "Organic pollution load; high BOD depletes oxygen downstream.",
    },
    "nitrate_mg_l": {
        "label": "Nitrate",
        "unit": "mg/L",
        "ideal": 0.5,
        "min_valid": 0.0,
        "max_valid": 10.0,
        "warn": 10.0,
        "critical": 50.0,
        "direction": "above",
        "weight": 0.12,
        "description": "Nutrient pollution, commonly from fertiliser or sewage.",
    },
    "phosphate_mg_l": {
        "label": "Phosphate",
        "unit": "mg/L",
        "ideal": 0.05,
        "min_valid": 0.0,
        "max_valid": 0.5,
        "warn": 0.5,
        "critical": 2.0,
        "direction": "above",
        "weight": 0.07,
        "description": "Nutrient pollution driving algal growth.",
    },
    "coliform_mpn": {
        "label": "Total coliform",
        "unit": "MPN/100mL",
        "ideal": 0.0,
        "min_valid": 0.0,
        "max_valid": 100.0,
        "warn": 100.0,
        "critical": 1000.0,
        "direction": "above",
        "weight": 0.18,
        "description": "Faecal contamination indicator; strongest single health-risk signal.",
    },
}

PARAMETER_KEYS: list[str] = list(PARAMETERS.keys())

# sanity: weights must sum to 1.0 so risk scores stay on a 0-100 scale
assert abs(sum(p["weight"] for p in PARAMETERS.values()) - 1.0) < 1e-9

DISCLAIMER = (
    "Readings in this dataset are sample values from a synthetic demonstration "
    "dataset. They are not laboratory measurements and must not be used for "
    "regulatory or health decisions."
)


def evaluate_severity(key: str, value: float | None) -> str:
    """Classify one value: ``ok`` | ``warn`` | ``critical`` (None → ``ok``)."""
    if value is None:
        return "ok"
    spec = PARAMETERS[key]
    direction = spec["direction"]
    if direction == "above":
        if value > spec["critical"]:
            return "critical"
        if value > spec["warn"]:
            return "warn"
        return "ok"
    if direction == "below":
        if value < spec["critical"]:
            return "critical"
        if value < spec["warn"]:
            return "warn"
        return "ok"
    # outside_range: distance beyond each bound
    if value < spec["critical"] or value > spec["critical_high"]:
        return "critical"
    if value < spec["warn"] or value > spec["warn_high"]:
        return "warn"
    return "ok"


def exceedance(key: str, value: float | None) -> float:
    """How far past the warn band a value sits, normalised to 0..1+.

    0 = within the warn band, 1 = at the critical bound, >1 beyond critical.
    """
    if value is None:
        return 0.0
    spec = PARAMETERS[key]
    direction = spec["direction"]
    if direction == "above":
        span = spec["critical"] - spec["warn"]
        return max(0.0, (value - spec["warn"]) / span) if span else 0.0
    if direction == "below":
        span = spec["warn"] - spec["critical"]
        return max(0.0, (spec["warn"] - value) / span) if span else 0.0
    if value > spec["warn_high"]:
        span = spec["critical_high"] - spec["warn_high"]
        return max(0.0, (value - spec["warn_high"]) / span) if span else 0.0
    if value < spec["warn"]:
        span = spec["warn"] - spec["critical"]
        return max(0.0, (spec["warn"] - value) / span) if span else 0.0
    return 0.0


def severity_order(label: str) -> int:
    return {"ok": 0, "info": 0, "low": 1, "moderate": 2, "warn": 2, "high": 3, "critical": 4}.get(
        label, 0
    )
