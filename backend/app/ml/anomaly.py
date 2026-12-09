"""Anomaly detection for water-quality readings.

Two complementary methods, both computed on demand (no training artefacts):

1. Robust z-score per parameter (median / MAD) — catches single-parameter spikes.
2. IsolationForest (scikit-learn) on the standardised multi-parameter matrix —
   catches multivariate oddities such as "conductivity up while oxygen down".
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest

from app.ml.thresholds import PARAMETER_KEYS

ROBUST_Z_THRESHOLD = 3.5
RANDOM_STATE = 42


def _robust_z(values: np.ndarray) -> np.ndarray:
    median = np.median(values)
    mad = np.median(np.abs(values - median))
    if mad > 0:
        return 0.6745 * (values - median) / mad
    std = np.std(values)
    if std > 0:
        return (values - np.mean(values)) / std
    return np.zeros_like(values, dtype=float)


def detect_anomalies(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Detect anomalies across ordered reading rows.

    Each row needs ``id`` plus the parameter columns. Returns anomaly records:
    ``{reading_id, parameter, value, method, score}`` where ``parameter`` is
    ``"multivariate"`` for IsolationForest hits.
    """
    if len(rows) < 8:
        return []  # not enough context to call anything anomalous

    frame = pd.DataFrame(rows)
    anomalies: list[dict[str, Any]] = []

    # 1) robust z-score per parameter
    for key in PARAMETER_KEYS:
        series = frame[key].astype(float)
        valid = series.notna()
        if valid.sum() < 8:
            continue
        values = series[valid].to_numpy()
        z = _robust_z(values)
        ids = frame.loc[valid, "id"].to_numpy()
        for reading_id, value, score in zip(ids, values, z):
            if abs(float(score)) >= ROBUST_Z_THRESHOLD:
                anomalies.append(
                    {
                        "reading_id": int(reading_id),
                        "parameter": key,
                        "value": round(float(value), 3),
                        "method": "robust_zscore",
                        "score": round(abs(float(score)), 2),
                    }
                )

    # 2) IsolationForest on the standardised parameter matrix
    matrix = frame[PARAMETER_KEYS].astype(float)
    complete = matrix.dropna()
    if len(complete) >= 8:
        means = complete.mean()
        stds = complete.std().replace(0, 1.0)
        standard = (complete - means) / stds
        model = IsolationForest(
            n_estimators=100,
            contamination=0.05,
            random_state=RANDOM_STATE,
        )
        labels = model.fit_predict(standard.to_numpy())
        scores = model.decision_function(standard.to_numpy())
        ids = frame.loc[complete.index, "id"].to_numpy()
        for reading_id, label, score in zip(ids, labels, scores):
            if int(label) == -1:
                anomalies.append(
                    {
                        "reading_id": int(reading_id),
                        "parameter": "multivariate",
                        "value": None,
                        "method": "isolation_forest",
                        "score": round(float(-score), 3),
                    }
                )

    anomalies.sort(key=lambda a: -a["score"])
    return anomalies
