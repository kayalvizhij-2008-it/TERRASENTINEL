"""TerraSentinel ML / risk-intelligence package.

Modules:

- ``thresholds`` — configurable reference thresholds and per-parameter severity.
- ``risk``       — weighted water-quality index, risk score and classification.
- ``anomaly``    — robust z-score + IsolationForest anomaly detection.
- ``trends``     — Theil-Sen trend estimation and worsening-direction logic.
- ``synthetic``  — deterministic synthetic demonstration dataset generator.
- ``analyze``    — the explainable risk-analysis pipeline behind POST /api/ai/analyze.

Everything here is data-driven and replaceable: point the seeder at a real
sensor/laboratory CSV (``WATER_QUALITY_CSV``) and the same pipeline runs on it.
"""

from app.ml.risk import (  # noqa: F401
    classify_risk,
    grade_from_index,
    quality_index,
    risk_score_from_reading,
)
from app.ml.thresholds import PARAMETER_KEYS, PARAMETERS, evaluate_severity  # noqa: F401
