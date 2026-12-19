"""Contract tests for forecast, early-warning and copilot endpoints (no network)."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture(scope="module")
def client() -> TestClient:
    with TestClient(app) as test_client:
        yield test_client


def test_risk_forecast_is_labelled_and_bounded(client: TestClient) -> None:
    response = client.get("/api/risk-forecast")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["kind"] == "forecast"
    assert body["data_source"] == "synthetic_demo_dataset"
    assert body["horizon_weeks"] == 4
    assert len(body["observed"]) >= 4
    assert len(body["forecast"]) == 4
    assert all(point["kind"] == "observed" for point in body["observed"])
    for point in body["observed"]:
        assert 0 <= point["score"] <= 100
        assert point["kind"] == "observed"
    for point in body["forecast"]:
        assert point["kind"] == "forecast"
        assert 0 <= point["score_low"] <= point["score"] <= point["score_high"] <= 100
    assert body["confidence"]["level"] in ("low", "moderate", "high")
    assert body["confidence"]["score"] <= 0.85
    assert body["trend"]["n_weeks"] == len(body["observed"])
    assert isinstance(body["limitations"], list) and body["limitations"]


def test_risk_forecast_location_filter_and_validation(client: TestClient) -> None:
    location = client.get("/api/locations").json()["locations"][0]
    one = client.get(
        "/api/risk-forecast", params={"location_id": location["id"], "horizon_weeks": 2}
    )
    assert one.status_code == 200, one.text
    body = one.json()
    assert body["scope"]["location_id"] == location["id"]
    assert body["scope"]["locations"] == 1
    assert len(body["forecast"]) == 2
    assert client.get("/api/risk-forecast", params={"location_id": 999999}).status_code == 404
    assert client.get("/api/risk-forecast", params={"horizon_weeks": 0}).status_code == 422
    assert client.get("/api/risk-forecast", params={"horizon_weeks": 99}).status_code == 422
    assert client.get("/api/risk-forecast", params={"location_id": 0}).status_code == 422


def test_early_warnings_shape_and_filters(client: TestClient) -> None:
    response = client.get("/api/early-warnings")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["count"] >= 1
    assert body["data_source"] == "synthetic_demo_dataset"
    assert "synthetic" in body["disclaimer"].lower()
    for key in ("critical", "high", "moderate", "low", "by_category"):
        assert key in body["summary"]
    warning = body["warnings"][0]
    for key in ("id", "category", "severity", "title", "reason", "location", "evidence", "recommendation", "kind"):
        assert key in warning
    assert warning["evidence"] and warning["recommendation"]
    assert warning["kind"] in ("observed", "derived", "forecast")
    ranks = {"critical": 3, "high": 2, "moderate": 1, "low": 0}
    order = [ranks[item["severity"]] for item in body["warnings"]]
    assert order == sorted(order, reverse=True)

    critical = client.get("/api/early-warnings", params={"severity": "critical"}).json()
    assert all(item["severity"] == "critical" for item in critical["warnings"])

    forecast_only = client.get("/api/early-warnings", params={"category": "forecast"}).json()
    assert all(item["category"] == "forecast" for item in forecast_only["warnings"])
    assert all(item["kind"] == "forecast" for item in forecast_only["warnings"])

    assert client.get("/api/early-warnings", params={"category": "nope"}).status_code == 422
    assert client.get("/api/early-warnings", params={"severity": "nope"}).status_code == 422
    limited = client.get("/api/early-warnings", params={"limit": 2}).json()
    assert limited["count"] <= 2


def test_copilot_answers_are_grounded(client: TestClient) -> None:
    ranking = client.post("/api/copilot/ask", json={"question": "Which location has the highest risk?"})
    assert ranking.status_code == 200, ranking.text
    body = ranking.json()
    assert body["intent"] == "ranking"
    assert body["ai_generated"] is False
    assert body["evidence"]
    assert any(item["source"] == "GET /api/locations" for item in body["evidence"])
    assert "risk score" in body["answer"].lower()

    forecast = client.post("/api/copilot/ask", json={"question": "Forecast the risk for next month"}).json()
    assert forecast["intent"] == "forecast"
    assert any(item["source"] == "GET /api/risk-forecast" for item in forecast["evidence"])

    warnings = client.post("/api/copilot/ask", json={"question": "What are the current early warnings?"}).json()
    assert warnings["intent"] == "warnings"
    assert any(item["source"] == "GET /api/early-warnings" for item in warnings["evidence"])

    hotspots = client.post("/api/copilot/ask", json={"question": "Show emerging hotspots"}).json()
    assert hotspots["intent"] == "hotspots"

    location = client.get("/api/locations").json()["locations"][0]
    name_part = location["name"].split("—")[0].strip()
    brief = client.post("/api/copilot/ask", json={"question": f"Tell me about {name_part}"}).json()
    assert brief["intent"] == "location"
    assert location["name"] in brief["answer"]
    assert brief["evidence"]

    fallback = client.post("/api/copilot/ask", json={"question": "hello there"}).json()
    assert fallback["intent"] == "help"
    assert fallback["suggestions"]


def test_copilot_validation(client: TestClient) -> None:
    assert client.post("/api/copilot/ask", json={"question": "hi"}).status_code == 422
    assert client.post("/api/copilot/ask", json={"question": "x" * 501}).status_code == 422
    assert client.post("/api/copilot/ask", json={}).status_code == 422
