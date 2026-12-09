"""Contract tests for the environmental-intelligence endpoints.

The lifespan seeds the throwaway test database with the synthetic
demonstration dataset, so these tests exercise the real pipeline end to end.
No network access.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture(scope="module")
def client() -> TestClient:
    with TestClient(app) as test_client:
        yield test_client


# ---------------------------------------------------------------------------
# dashboard / locations
# ---------------------------------------------------------------------------
def test_dashboard_shape_and_honesty(client: TestClient) -> None:
    body = client.get("/api/dashboard").json()
    assert body["overall"]["risk_label"] in ("low", "moderate", "high", "critical")
    assert 0 <= body["overall"]["risk_score"] <= 100
    assert body["water_quality"]["grade"] in ("A", "B", "C", "D", "F")
    assert body["hotspots"]["total"] > 0
    assert body["reports"]["total"] > 0
    assert isinstance(body["risk_trend"], list) and body["risk_trend"]
    assert isinstance(body["insights"], list) and body["insights"]
    # sample data must be labelled
    assert body["data_source"] == "synthetic_demo_dataset"
    assert "synthetic" in body["disclaimer"].lower()


def test_locations_are_sorted_by_risk(client: TestClient) -> None:
    body = client.get("/api/locations").json()
    assert body["count"] >= 10
    scores = [item["risk_score"] for item in body["locations"]]
    assert scores == sorted(scores, reverse=True)
    first = body["locations"][0]
    for key in ("id", "name", "region", "type", "lat", "lon", "risk_label", "avg_index"):
        assert key in first
    # filter works
    filtered = client.get("/api/locations", params={"type": "river"}).json()
    assert filtered["count"] >= 1
    assert all(item["type"] == "river" for item in filtered["locations"])


# ---------------------------------------------------------------------------
# water quality
# ---------------------------------------------------------------------------
def test_water_quality_returns_readings_and_summary(client: TestClient) -> None:
    body = client.get("/api/water-quality", params={"days": 90}).json()
    assert body["count"] > 0
    reading = body["readings"][0]
    for key in ("ph", "turbidity_ntu", "dissolved_oxygen_mg_l", "conductivity_us_cm",
                "tds_mg_l", "bod_mg_l", "nitrate_mg_l", "phosphate_mg_l", "coliform_mpn"):
        assert key in reading
    assert reading["data_source"] == "synthetic_demo_dataset"
    assert len(body["parameter_definitions"]) == 9
    assert body["thresholds"]["ph"]["direction"] == "outside_range"
    assert body["summary"]["overall_index_avg"] is not None
    assert "nitrate_mg_l" in body["summary"]["by_parameter"]
    trend = body["summary"]["by_parameter"]["nitrate_mg_l"]
    assert trend["trend"] in ("rising", "falling", "stable")


def test_water_quality_filters(client: TestClient) -> None:
    all_rows = client.get("/api/water-quality").json()
    limited = client.get("/api/water-quality", params={"limit": 5}).json()
    assert limited["count"] <= 5
    assert limited["count"] < all_rows["count"]

    locations = client.get("/api/locations").json()["locations"]
    one = client.get(
        "/api/water-quality", params={"location_id": locations[0]["id"]}
    ).json()
    assert one["count"] > 0
    assert all(r["location_id"] == locations[0]["id"] for r in one["readings"])


def test_water_quality_validation(client: TestClient) -> None:
    assert client.get("/api/water-quality", params={"parameter": "nope"}).status_code == 422
    assert client.get("/api/water-quality", params={"location_id": 999999}).status_code == 404
    assert client.get("/api/water-quality", params={"days": 0}).status_code == 422


# ---------------------------------------------------------------------------
# hotspots
# ---------------------------------------------------------------------------
def test_hotspots_and_filters(client: TestClient) -> None:
    body = client.get("/api/pollution-hotspots").json()
    assert body["count"] >= 10
    hs = body["hotspots"][0]
    for key in ("id", "name", "lat", "lon", "severity", "score", "pollution_type",
                "status", "drivers", "report_count"):
        assert key in hs
    critical = client.get("/api/pollution-hotspots", params={"severity": "critical"}).json()
    assert critical["count"] >= 1
    assert all(item["severity"] == "critical" for item in critical["hotspots"])
    emerging = client.get("/api/pollution-hotspots", params={"status": "emerging"}).json()
    assert emerging["count"] >= 1


# ---------------------------------------------------------------------------
# community reports
# ---------------------------------------------------------------------------
def _report_payload(**overrides) -> dict:
    payload = {
        "location_name": "Test River Reach",
        "category": "sewage_waste",
        "severity": "high",
        "description": "Dark water observed flowing from the outfall near the bridge.",
        "lat": "28.70",
        "lon": "77.20",
        "reporter_name": "Test Reporter",
    }
    payload.update(overrides)
    return payload


def test_submit_list_and_detail_report(client: TestClient) -> None:
    created = client.post("/api/reports", data=_report_payload())
    assert created.status_code == 201, created.text
    body = created.json()
    report_id = body["id"]
    assert body["status"] == "open"
    assert body["source"] == "community"
    assert "contact_email" not in body  # never serialised

    listed = client.get("/api/reports", params={"status": "open"}).json()
    assert listed["count"] >= 1
    assert any(item["id"] == report_id for item in listed["reports"])

    detail = client.get(f"/api/reports/{report_id}").json()
    assert detail["id"] == report_id
    assert len(detail["status_timeline"]) >= 1
    assert detail["status_timeline"][0]["status"] == "open"
    assert "related_hotspot" in detail

    filtered = client.get("/api/reports", params={"category": "sewage_waste"}).json()
    assert all(item["category"] == "sewage_waste" for item in filtered["reports"])


def test_report_validation_rejects_bad_input(client: TestClient) -> None:
    bad_category = client.post("/api/reports", data=_report_payload(category="made_up"))
    assert bad_category.status_code == 422

    short_description = client.post(
        "/api/reports", data=_report_payload(description="too short")
    )
    assert short_description.status_code == 422

    bad_severity = client.post("/api/reports", data=_report_payload(severity="apocalyptic"))
    assert bad_severity.status_code == 422

    bad_lat = client.post("/api/reports", data=_report_payload(lat="999"))
    assert bad_lat.status_code == 422

    assert client.get("/api/reports/999999").status_code == 404


def test_report_image_upload_and_serving(client: TestClient) -> None:
    # 1x1 PNG
    png = bytes.fromhex(
        "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489"
        "0000000d4944415478da63fcffbf0006030200c1ff5a1e0d0000000049454e44ae426082"
    )
    created = client.post(
        "/api/reports",
        data=_report_payload(),
        files={"image": ("evidence.png", png, "image/png")},
    )
    assert created.status_code == 201, created.text
    image_url = created.json()["image_url"]
    assert image_url and image_url.startswith("/api/reports/images/")
    served = client.get(image_url)
    assert served.status_code == 200
    assert served.headers["content-type"] == "image/png"


def test_report_rejects_non_image_upload(client: TestClient) -> None:
    created = client.post(
        "/api/reports",
        data=_report_payload(),
        files={"image": ("notes.txt", b"not an image", "text/plain")},
    )
    assert created.status_code == 422


# ---------------------------------------------------------------------------
# analytics / alerts
# ---------------------------------------------------------------------------
def test_analytics_shape(client: TestClient) -> None:
    body = client.get("/api/analytics", params={"days": 90}).json()
    assert body["period"]["days"] == 90
    assert isinstance(body["risk_trend"], list) and body["risk_trend"]
    assert len(body["location_comparison"]) >= 10
    comparison = body["location_comparison"][0]
    for key in ("location_id", "location_name", "risk_score", "risk_label",
                "avg_index", "report_count", "open_reports", "trend"):
        assert key in comparison
    assert body["report_stats"]["total"] > 0
    assert body["hotspots"]["total"] > 0
    assert body["data_source"] == "synthetic_demo_dataset"


def test_alerts_list(client: TestClient) -> None:
    body = client.get("/api/alerts").json()
    assert body["count"] >= 1
    alert = body["alerts"][0]
    for key in ("id", "alert_type", "severity", "title", "detail", "status", "created_at"):
        assert key in alert


# ---------------------------------------------------------------------------
# AI risk intelligence
# ---------------------------------------------------------------------------
def test_ai_analyze_all_scope(client: TestClient) -> None:
    response = client.post("/api/ai/analyze", json={"scope": "all"})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["analysis_id"] >= 1
    assert 0 <= body["risk"]["score"] <= 100
    assert body["risk"]["class"] in ("low", "moderate", "high", "critical")
    assert 0 < body["risk"]["confidence"] <= 1
    assert body["risk"]["confidence_label"] in ("low", "moderate", "high")
    assert body["explanations"], "explainable AI must return contributing factors"
    total = sum(item["contribution"] for item in body["explanations"])
    assert 99.0 <= total <= 101.0  # contributions are percentages of the score
    assert body["recommendations"]
    assert all(
        item["action"] in ("verification", "lab_testing", "authority_report",
                           "community_follow_up", "monitoring")
        for item in body["recommendations"]
    )
    assert len(body["limitations"]) >= 3
    assert body["data_points_used"] > 0
    assert body["engine"] == "ml_pipeline_v1"
    assert body["model"]["sklearn_version"]


def test_ai_analyze_location_scope_and_persistence(client: TestClient) -> None:
    location = client.get("/api/locations").json()["locations"][0]
    response = client.post(
        "/api/ai/analyze", json={"scope": "location", "location_id": location["id"]}
    )
    assert response.status_code == 200, response.text
    assert response.json()["scope"]["resolved"].startswith("location:")

    analyses = client.get("/api/ai/analyses").json()
    assert analyses["count"] >= 1
    assert analyses["analyses"][0]["risk"]["class"] in ("low", "moderate", "high", "critical")


def test_ai_analyze_validation(client: TestClient) -> None:
    assert client.post("/api/ai/analyze", json={"scope": "location"}).status_code == 422
    assert client.post("/api/ai/analyze", json={"scope": "region"}).status_code == 422
    assert (
        client.post("/api/ai/analyze", json={"scope": "location", "location_id": 999999}).status_code
        == 404
    )
    assert (
        client.post("/api/ai/analyze", json={"scope": "region", "region": "Nowhereville"}).status_code
        == 404
    )


# ---------------------------------------------------------------------------
# route separation (community reports vs PDF exports)
# ---------------------------------------------------------------------------
def test_community_and_pdf_routes_do_not_collide(client: TestClient) -> None:
    community = client.get("/api/reports")
    assert community.status_code == 200
    exports = client.get("/api/reports/exports")
    assert exports.status_code == 200
    assert set(exports.json()) == {"count", "reports"}
    # unknown community detail id → 404, unknown PDF export → 404
    assert client.get("/api/reports/999999").status_code == 404
    assert client.get("/api/reports/exports/999999").status_code == 404
