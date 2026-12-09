"""API contract tests. External providers are mocked: no network access."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture(scope="module")
def client() -> TestClient:
    with TestClient(app) as test_client:
        yield test_client


def test_health_reports_database_and_providers(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["database"]["connected"] is True
    assert body["providers"]["sentinel_2_stac"]["status"] == "available"


def test_meta_never_claims_ai_without_llm(client: TestClient) -> None:
    body = client.get("/api/meta").json()
    assert body["capabilities"]["live_satellite_processing"] is True
    assert body["capabilities"]["ai_insights"] == "rule-based fallback"


def test_indicator_definitions_are_documented(client: TestClient) -> None:
    body = client.get("/api/indicators/definitions").json()
    for key in ("ndvi", "ndwi", "mndwi"):
        assert key in body["indices"]
        assert body["indices"][key]["formula"]
    assert "heuristic" in body["threshold_note"].lower()


def test_comparison_rejects_inverted_windows(client: TestClient) -> None:
    payload = {
        "aoi": {"lat": -3.119, "lon": -60.02, "size_km": 10},
        "before": {"start": "2025-01-01", "end": "2025-02-01"},
        "after": {"start": "2024-01-01", "end": "2024-02-01"},
        "indices": ["ndvi"],
    }
    response = client.post("/api/comparison", json=payload)
    assert response.status_code == 422


def test_oversized_area_is_rejected(client: TestClient) -> None:
    payload = {
        "aoi": {"lat": 0.0, "lon": 0.0, "size_km": 400},
        "before": {"start": "2024-01-01", "end": "2024-02-01"},
        "after": {"start": "2025-01-01", "end": "2025-02-01"},
    }
    response = client.post("/api/comparison", json=payload)
    assert response.status_code == 422


def test_missing_index_choice_is_rejected(client: TestClient) -> None:
    payload = {
        "aoi": {"lat": 0.0, "lon": 0.0, "size_km": 10},
        "before": {"start": "2024-01-01", "end": "2024-02-01"},
        "after": {"start": "2025-01-01", "end": "2025-02-01"},
        "indices": [],
    }
    assert client.post("/api/comparison", json=payload).status_code == 422


def test_report_endpoints_are_separated(client: TestClient) -> None:
    """Community reports live at /api/reports, PDF exports at /api/exports."""
    community = client.get("/api/reports").json()
    assert set(community) == {"count", "reports"}
    assert isinstance(community["reports"], list)
    exports = client.get("/api/reports/exports").json()
    assert set(exports) == {"count", "reports"}
    assert isinstance(exports["reports"], list)


def test_unknown_report_download_is_404(client: TestClient) -> None:
    assert client.get("/api/reports/999999/download").status_code == 404


def test_insight_is_grounded_in_computed_values(monkeypatch: pytest.MonkeyPatch, client: TestClient) -> None:
    """The comparison is mocked; the narrative must still cite its numbers."""

    async def fake_compare(aoi, before, after, **_kwargs):  # noqa: ANN001
        return {
            "request": {"before": before, "after": after, "indices": ["ndvi"], "cloud_max": 40,
                        "thresholds": {"veg_change": 0.1, "veg_presence": 0.2, "water_presence": 0.1, "water_change": 0.08}},
            "location": {"label": "Test area", "center": [0.0, 0.0], "bbox": [-1, -1, 1, 1],
                         "area_km2": 100.0, "geometry": None, "mode": "point"},
            "before": {
                "period": {"start": before["start"], "end": before["end"], "label": "a"},
                "scene": {"id": "SCENE_A", "provider": "test", "collection": "c", "platform": "p",
                          "acquired_at": "2024-01-10T00:00:00", "acquired_date": "2024-01-10",
                          "cloud_cover": 4.0, "resolution_m": 10, "bbox": [-1, -1, 1, 1]},
                "imagery": {"image": "data:image/png;base64,", "bbox": [-1, -1, 1, 1], "mode": "truecolor", "source": "test"},
                "indices": {"ndvi": {"stats": {"mean": 0.62, "min": 0.1, "max": 0.9, "median": 0.6,
                                               "std": 0.1, "p10": 0.4, "p90": 0.8, "valid_percent": 94.0,
                                               "area_km2": 100.0, "valid_pixels": 9, "total_pixels": 10}}},
                "grid": {"width": 10, "height": 10, "pixel_area_km2": 0.01},
                "valid_percent": 94.0, "warnings": [],
            },
            "after": {
                "period": {"start": after["start"], "end": after["end"], "label": "b"},
                "scene": {"id": "SCENE_B", "provider": "test", "collection": "c", "platform": "p",
                          "acquired_at": "2025-01-10T00:00:00", "acquired_date": "2025-01-10",
                          "cloud_cover": 8.0, "resolution_m": 10, "bbox": [-1, -1, 1, 1]},
                "imagery": {"image": "data:image/png;base64,", "bbox": [-1, -1, 1, 1], "mode": "truecolor", "source": "test"},
                "indices": {"ndvi": {"stats": {"mean": 0.41, "min": 0.0, "max": 0.8, "median": 0.4,
                                               "std": 0.1, "p10": 0.2, "p90": 0.7, "valid_percent": 91.0,
                                               "area_km2": 100.0, "valid_pixels": 9, "total_pixels": 10}}},
                "grid": {"width": 10, "height": 10, "pixel_area_km2": 0.01},
                "valid_percent": 91.0, "warnings": [],
            },
            "deltas": {"ndvi": {"mean_before": 0.62, "mean_after": 0.41, "delta": -0.21,
                                "delta_percent": -33.87, "min_before": 0.1, "min_after": 0.0,
                                "max_before": 0.9, "max_after": 0.8, "area_km2": 100.0}},
            "change": {"map_image": "data:image/png;base64,", "bbox": [-1, -1, 1, 1],
                       "classes": [{"key": "vegetation_decrease", "label": "Vegetation decrease",
                                    "color": "#FF806D", "pixels": 40, "area_km2": 12.5, "percent": 33.0}],
                       "stats": {"changed_pixels": 40, "changed_percent_of_valid": 33.0,
                                 "changed_area_km2": 12.5, "valid_pixels": 121, "valid_percent": 91.0},
                       "method": "thresholded differencing",
                       "thresholds": {"veg_change": 0.1, "veg_presence": 0.2, "water_presence": 0.1, "water_change": 0.08}},
            "observations": ["Mean NDVI decreased from 0.620 to 0.410."],
            "data_quality": {"valid_percent_before": 94.0, "valid_percent_after": 91.0,
                             "min_valid_percent": 91.0, "confidence": "high"},
            "provenance": {"live": True, "generated_at": "2025-02-01T00:00:00", "sources": [],
                           "processing": [], "limitations": []},
        }

    monkeypatch.setattr("app.api.insights.compare", fake_compare)

    response = client.post(
        "/api/insights",
        json={
            "question": "What changed between these dates?",
            "aoi": {"lat": 0.0, "lon": 0.0, "size_km": 10},
            "before": {"start": "2024-01-01", "end": "2024-01-20"},
            "after": {"start": "2025-01-01", "end": "2025-01-20"},
            "indices": ["ndvi"],
        },
    )
    assert response.status_code == 200
    body = response.json()
    insight = body["insight"]
    assert insight["ai_generated"] is False
    assert "rule-based" in insight["engine"]
    assert insight["confidence"]["level"] == "high"
    assert any("0.620" in item or "0.62" in item for item in insight["numeric_observations"])
    assert body["context"]["deltas"]["ndvi"]["delta"] == pytest.approx(-0.21)
