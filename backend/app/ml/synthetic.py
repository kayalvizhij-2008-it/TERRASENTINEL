"""Deterministic synthetic demonstration dataset.

IMPORTANT: every value produced here is simulated. The dataset exists so the
platform can be demonstrated and tested without live sensors. It is labelled
``synthetic_demo_dataset`` on every API response, and it is structurally
identical to what a real sensor/laboratory import would produce (same columns,
same units), so it can be swapped for real data later without code changes.

The same generator writes ``datasets/*.csv`` (see ``ml/generate_dataset.py``)
and seeds the database on first boot, so CSV and database can never diverge.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

import numpy as np

from app.ml.thresholds import PARAMETER_KEYS

SEED = 20261208
DAYS = 180
DATA_SOURCE = "synthetic_demo_dataset"

# ---------------------------------------------------------------------------
# profiles: baseline values per parameter for a site "type"
# ---------------------------------------------------------------------------
BASE_PROFILES: dict[str, dict[str, float]] = {
    "background": {
        "ph": 7.2, "turbidity_ntu": 2.0, "dissolved_oxygen_mg_l": 8.2,
        "conductivity_us_cm": 240.0, "tds_mg_l": 150.0, "bod_mg_l": 0.9,
        "nitrate_mg_l": 0.5, "phosphate_mg_l": 0.05, "coliform_mpn": 12.0,
    },
    "sewage": {
        "ph": 7.0, "turbidity_ntu": 12.0, "dissolved_oxygen_mg_l": 3.6,
        "conductivity_us_cm": 720.0, "tds_mg_l": 460.0, "bod_mg_l": 5.8,
        "nitrate_mg_l": 4.5, "phosphate_mg_l": 0.75, "coliform_mpn": 480.0,
    },
    "industrial": {
        "ph": 5.9, "turbidity_ntu": 14.0, "dissolved_oxygen_mg_l": 4.1,
        "conductivity_us_cm": 1550.0, "tds_mg_l": 940.0, "bod_mg_l": 4.2,
        "nitrate_mg_l": 2.8, "phosphate_mg_l": 0.35, "coliform_mpn": 130.0,
    },
    "agricultural": {
        "ph": 7.3, "turbidity_ntu": 5.5, "dissolved_oxygen_mg_l": 6.2,
        "conductivity_us_cm": 520.0, "tds_mg_l": 330.0, "bod_mg_l": 2.2,
        "nitrate_mg_l": 7.5, "phosphate_mg_l": 0.55, "coliform_mpn": 90.0,
    },
    "urban_runoff": {
        "ph": 7.1, "turbidity_ntu": 9.0, "dissolved_oxygen_mg_l": 5.1,
        "conductivity_us_cm": 660.0, "tds_mg_l": 420.0, "bod_mg_l": 3.1,
        "nitrate_mg_l": 2.4, "phosphate_mg_l": 0.3, "coliform_mpn": 210.0,
    },
    "wetland": {
        "ph": 6.8, "turbidity_ntu": 5.0, "dissolved_oxygen_mg_l": 5.4,
        "conductivity_us_cm": 380.0, "tds_mg_l": 240.0, "bod_mg_l": 2.0,
        "nitrate_mg_l": 1.4, "phosphate_mg_l": 0.18, "coliform_mpn": 55.0,
    },
    "estuary": {
        "ph": 7.4, "turbidity_ntu": 7.0, "dissolved_oxygen_mg_l": 6.0,
        "conductivity_us_cm": 780.0, "tds_mg_l": 480.0, "bod_mg_l": 2.4,
        "nitrate_mg_l": 1.8, "phosphate_mg_l": 0.22, "coliform_mpn": 70.0,
    },
}

# ---------------------------------------------------------------------------
# monitoring sites (fictionalised demo sites placed on real coordinates so the
# map renders plausibly). drift = total change over the 180-day window.
# ---------------------------------------------------------------------------
LOCATIONS: list[dict[str, Any]] = [
    {
        "name": "Yamuna River — Wazirabad Stretch",
        "region": "Delhi NCR", "type": "river", "lat": 28.705, "lon": 77.205,
        "profile": "sewage",
        "description": "Urban river stretch receiving treated and untreated sewage inflow (simulated site).",
        "drift": {"bod_mg_l": 1.6, "coliform_mpn": 220.0, "dissolved_oxygen_mg_l": -0.7},
        "spikes": {96: {"coliform_mpn": 2.6, "turbidity_ntu": 2.0}},
    },
    {
        "name": "Upper Lake — Bhopal",
        "region": "Madhya Pradesh", "type": "lake", "lat": 23.242, "lon": 77.362,
        "profile": "background",
        "description": "Surface water reservoir with low observed pressure (simulated site).",
        "drift": {"turbidity_ntu": 1.2, "phosphate_mg_l": 0.06},
        "spikes": {},
    },
    {
        "name": "Periyar River — Eloor Belt",
        "region": "Kerala", "type": "river", "lat": 10.064, "lon": 76.303,
        "profile": "industrial",
        "description": "River reach downstream of a dense industrial belt (simulated site).",
        "drift": {"conductivity_us_cm": 320.0, "tds_mg_l": 190.0, "ph": -0.35},
        "spikes": {42: {"ph": 0.85, "conductivity_us_cm": 1.6, "bod_mg_l": 1.8}},
    },
    {
        "name": "Cooum River — Chennai Reach",
        "region": "Tamil Nadu", "type": "river", "lat": 13.063, "lon": 80.277,
        "profile": "sewage",
        "description": "City river channel with limited flow (simulated site).",
        "drift": {"dissolved_oxygen_mg_l": -0.5, "bod_mg_l": 0.9},
        "spikes": {130: {"bod_mg_l": 1.7, "dissolved_oxygen_mg_l": 0.65}},
    },
    {
        "name": "Mula-Mutha Confluence — Pune",
        "region": "Maharashtra", "type": "river", "lat": 18.521, "lon": 73.872,
        "profile": "urban_runoff",
        "description": "Confluence of two urban rivers (simulated site).",
        "drift": {"turbidity_ntu": 2.5, "coliform_mpn": 90.0},
        "spikes": {74: {"turbidity_ntu": 2.4}},
    },
    {
        "name": "Coimbatore Groundwater Zone",
        "region": "Tamil Nadu", "type": "groundwater", "lat": 11.017, "lon": 76.967,
        "profile": "agricultural",
        "description": "Shallow groundwater used for irrigation and domestic supply (simulated site).",
        "drift": {"nitrate_mg_l": 3.2, "phosphate_mg_l": 0.15},
        "spikes": {110: {"nitrate_mg_l": 1.6}},
    },
    {
        "name": "Howrah Industrial Belt",
        "region": "West Bengal", "type": "industrial_zone", "lat": 22.596, "lon": 88.324,
        "profile": "industrial",
        "description": "Drainage channel through a manufacturing cluster (simulated site).",
        "drift": {"bod_mg_l": 1.2, "coliform_mpn": 140.0, "ph": -0.25},
        "spikes": {58: {"coliform_mpn": 2.2}},
    },
    {
        "name": "Karnal Agricultural Belt",
        "region": "Haryana", "type": "agricultural", "lat": 29.686, "lon": 76.985,
        "profile": "agricultural",
        "description": "Drainage from intensively farmed fields (simulated site).",
        "drift": {"nitrate_mg_l": 2.6, "phosphate_mg_l": 0.12},
        "spikes": {88: {"nitrate_mg_l": 1.6}},
    },
    {
        "name": "Pulicat Wetland Channel",
        "region": "Tamil Nadu / Andhra Pradesh", "type": "wetland", "lat": 13.623, "lon": 80.331,
        "profile": "wetland",
        "description": "Lagoon wetland channel with seasonal flow (simulated site).",
        "drift": {"dissolved_oxygen_mg_l": -0.35, "turbidity_ntu": 1.0},
        "spikes": {150: {"turbidity_ntu": 2.2, "dissolved_oxygen_mg_l": 0.7}},
    },
    {
        "name": "Kollam Estuary Mixing Zone",
        "region": "Kerala", "type": "coastal", "lat": 8.888, "lon": 76.615,
        "profile": "estuary",
        "description": "Estuarine mixing zone upstream of a harbour (simulated site).",
        "drift": {"turbidity_ntu": 1.4, "coliform_mpn": 60.0},
        "spikes": {66: {"coliform_mpn": 2.4}},
    },
]

# ---------------------------------------------------------------------------
# hotspots (sample)
# ---------------------------------------------------------------------------
HOTSPOTS: list[dict[str, Any]] = [
    {"location": "Yamuna River — Wazirabad Stretch", "name": "Wazirabad Sewage Outfall",
     "lat_off": 0.004, "lon_off": 0.006, "severity": "critical", "score": 92.0,
     "pollution_type": "sewage_waste", "status": "active",
     "drivers": ["Sewage outfall", "Low river flow", "High coliform"],
     "summary": "Persistent high coliform and low dissolved oxygen across recent sample readings."},
    {"location": "Periyar River — Eloor Belt", "name": "Eloor Effluent Confluence",
     "lat_off": -0.003, "lon_off": 0.005, "severity": "critical", "score": 88.0,
     "pollution_type": "industrial_effluent", "status": "active",
     "drivers": ["Industrial discharge", "Elevated conductivity", "Low pH"],
     "summary": "Conductivity and TDS trending upward with pH drifting below the reference band."},
    {"location": "Howrah Industrial Belt", "name": "Howrah Channel Discharge",
     "lat_off": 0.005, "lon_off": -0.004, "severity": "high", "score": 78.0,
     "pollution_type": "heavy_metal", "status": "emerging",
     "drivers": ["Metalworking effluent", "Colour odour complaints", "Rising BOD"],
     "summary": "Newly flagged: repeated community reports plus a BOD jump in the latest window."},
    {"location": "Cooum River — Chennai Reach", "name": "Cooum Downstream Reach",
     "lat_off": 0.006, "lon_off": 0.003, "severity": "high", "score": 74.0,
     "pollution_type": "sewage_waste", "status": "active",
     "drivers": ["Untreated sewage", "Stagnant flow", "Odour reports"],
     "summary": "Sustained organic pollution signature: high BOD with oxygen depression."},
    {"location": "Mula-Mutha Confluence — Pune", "name": "Confluence Turbidity Zone",
     "lat_off": -0.004, "lon_off": 0.004, "severity": "moderate", "score": 58.0,
     "pollution_type": "sewage_waste", "status": "monitoring",
     "drivers": ["Stormwater mixing", "Turbidity spikes"],
     "summary": "Intermittent turbidity spikes after rainfall events; otherwise moderate."},
    {"location": "Coimbatore Groundwater Zone", "name": "Western Nitrate Plume",
     "lat_off": 0.007, "lon_off": -0.005, "severity": "high", "score": 71.0,
     "pollution_type": "agricultural_runoff", "status": "emerging",
     "drivers": ["Fertiliser application", "Shallow water table", "Rising nitrate"],
     "summary": "Nitrate increasing steadily over the analysis window; early-pattern flag raised."},
    {"location": "Karnal Agricultural Belt", "name": "Field Drain Outlet",
     "lat_off": -0.005, "lon_off": 0.006, "severity": "moderate", "score": 62.0,
     "pollution_type": "agricultural_runoff", "status": "active",
     "drivers": ["Seasonal runoff", "Nitrate loading"],
     "summary": "Nutrient loading visible in sample readings during the irrigation season."},
    {"location": "Pulicat Wetland Channel", "name": "Wetland Inflow Channel",
     "lat_off": 0.003, "lon_off": 0.005, "severity": "moderate", "score": 54.0,
     "pollution_type": "solid_waste_dumping", "status": "monitoring",
     "drivers": ["Solid waste at banks", "Turbidity drift"],
     "summary": "Bank-side dumping reported; water-quality drift remains moderate."},
    {"location": "Kollam Estuary Mixing Zone", "name": "Harbour Approach Channel",
     "lat_off": -0.006, "lon_off": 0.003, "severity": "moderate", "score": 56.0,
     "pollution_type": "oil_fuel_spill", "status": "monitoring",
     "drivers": ["Harbour activity", "Occasional sheen reports"],
     "summary": "Intermittent community reports of surface sheen near the harbour approach."},
    {"location": "Upper Lake — Bhopal", "name": "Lakeshore Runoff Edge",
     "lat_off": 0.005, "lon_off": -0.006, "severity": "low", "score": 30.0,
     "pollution_type": "solid_waste_dumping", "status": "resolved",
     "drivers": ["Litter accumulation"],
     "summary": "Cleanup completed; sample readings remain within reference bands."},
    {"location": "Yamuna River — Wazirabad Stretch", "name": "Drain No. 14 Junction",
     "lat_off": -0.006, "lon_off": -0.004, "severity": "high", "score": 76.0,
     "pollution_type": "sewage_waste", "status": "active",
     "drivers": ["Open drain confluence", "Faecal contamination"],
     "summary": "Coliform repeatedly beyond the critical reference band in sample readings."},
    {"location": "Howrah Industrial Belt", "name": "Ash Road Storm Drain",
     "lat_off": -0.005, "lon_off": 0.006, "severity": "moderate", "score": 52.0,
     "pollution_type": "industrial_effluent", "status": "emerging",
     "drivers": ["Untreated drain discharge", "Colour complaints"],
     "summary": "Emerging: two community reports in the last fortnight plus elevated conductivity."},
]

# ---------------------------------------------------------------------------
# community reports (sample)
# ---------------------------------------------------------------------------
_REPORT_TEMPLATES: list[dict[str, Any]] = [
    ("Yamuna River — Wazirabad Stretch", "sewage_waste", "critical", "resolved",
     "Large untreated sewage inflow visible at the outfall, strong odour reported by residents.", 68),
    ("Yamuna River — Wazirabad Stretch", "sewage_waste", "high", "in_review",
     "Foam formation on the river surface near the ghat after overnight discharge.", 21),
    ("Periyar River — Eloor Belt", "industrial_effluent", "critical", "in_review",
     "Discoloured effluent entering the river from the outfall behind the compound wall.", 14),
    ("Periyar River — Eloor Belt", "industrial_effluent", "high", "open",
     "Acrid smell reported by households along the bank during early morning hours.", 6),
    ("Howrah Industrial Belt", "heavy_metal", "high", "open",
     "Grey sludge deposits at the channel bank; fish carcasses observed downstream.", 3),
    ("Howrah Industrial Belt", "industrial_effluent", "moderate", "in_review",
     "Yellowish water flowing through the storm drain after factory discharge hours.", 9),
    ("Cooum River — Chennai Reach", "sewage_waste", "high", "resolved",
     "Standing sewage with heavy odour near the bridge; complaint raised with local body.", 55),
    ("Cooum River — Chennai Reach", "sewage_waste", "moderate", "open",
     "Garbage plus black water accumulating at the channel edge.", 11),
    ("Mula-Mutha Confluence — Pune", "sewage_waste", "moderate", "in_review",
     "Grey water entering from two storm drains after light rainfall.", 17),
    ("Mula-Mutha Confluence — Pune", "solid_waste_dumping", "moderate", "open",
     "Construction debris dumped on the riverbank, leaching into the water.", 8),
    ("Coimbatore Groundwater Zone", "agricultural_runoff", "high", "open",
     "Borewell water reported salty and discoloured by nearby residents.", 5),
    ("Coimbatore Groundwater Zone", "agricultural_runoff", "moderate", "in_review",
     "Fertiliser bags stored beside the open well; runoff channel blocked.", 24),
    ("Karnal Agricultural Belt", "agricultural_runoff", "moderate", "resolved",
     "Canal water turning green with algal growth after field discharge.", 47),
    ("Karnal Agricultural Belt", "agricultural_runoff", "low", "open",
     "Drain clogged with crop residue slowing the flow into the canal.", 13),
    ("Pulicat Wetland Channel", "solid_waste_dumping", "moderate", "in_review",
     "Plastic waste dumped along the bund; some of it floating into the channel.", 19),
    ("Pulicat Wetland Channel", "other", "low", "open",
     "Encroachment of the wetland margin reported by a local volunteer group.", 30),
    ("Kollam Estuary Mixing Zone", "oil_fuel_spill", "moderate", "open",
     "Thin oily sheen observed near the harbour approach after vessel movement.", 7),
    ("Kollam Estuary Mixing Zone", "other", "low", "resolved",
     "Fishing net entangled waste reported and cleaned by volunteers.", 41),
    ("Upper Lake — Bhopal", "solid_waste_dumping", "low", "resolved",
     "Litter accumulation at the lakeshore cleaned by a community drive.", 52),
    ("Upper Lake — Bhopal", "sewage_waste", "moderate", "open",
     "Grey water trickling into the lake near the bathing ghat.", 10),
    ("Yamuna River — Wazirabad Stretch", "sewage_waste", "high", "open",
     "Fresh discharge marks on the bank with dead fish floating downstream.", 2),
    ("Cooum River — Chennai Reach", "sewage_waste", "high", "in_review",
     "Blocked culvert causing sewage overflow onto the pedestrian path.", 4),
    ("Periyar River — Eloor Belt", "industrial_effluent", "moderate", "open",
     "Pipe discharging dark liquid into the tributary during night hours.", 16),
    ("Howrah Industrial Belt", "industrial_effluent", "high", "resolved",
     "Drain watercolour change reported; factory temporarily routed discharge.", 35),
    ("Coimbatore Groundwater Zone", "agricultural_runoff", "moderate", "open",
     "Well water smell reported after heavy pumping near the fields.", 12),
    ("Mula-Mutha Confluence — Pune", "sewage_waste", "high", "in_review",
     "Sewage plume visible at the confluence mixing zone after rain.", 1),
    ("Karnal Agricultural Belt", "agricultural_runoff", "moderate", "open",
     "Foamy discharge in the field drain entering the canal.", 6),
    ("Pulicat Wetland Channel", "solid_waste_dumping", "moderate", "open",
     "Dumping of household waste at two points along the channel reported.", 15),
    ("Kollam Estuary Mixing Zone", "oil_fuel_spill", "high", "in_review",
     "Black patches with strong fuel smell collected near the mooring point.", 5),
    ("Upper Lake — Bhopal", "other", "low", "open",
     "Algal bloom patch spotted near the inlet after warm weather.", 9),
]

_ALERTS: list[dict[str, Any]] = [
    {"alert_type": "emerging_hotspot", "severity": "warning",
     "title": "Emerging hotspot: Howrah Channel Discharge",
     "detail": "Two community reports in 14 days combined with a BOD jump in sample readings. Verification recommended.",
     "location": "Howrah Industrial Belt"},
    {"alert_type": "anomaly_cluster", "severity": "critical",
     "title": "Anomaly cluster at Yamuna — Wazirabad",
     "detail": "IsolationForest flagged multivariate anomalies in recent sample readings (coliform spike with oxygen depression).",
     "location": "Yamuna River — Wazirabad Stretch"},
    {"alert_type": "trend_worsening", "severity": "warning",
     "title": "Worsening trend: nitrate in Coimbatore groundwater",
     "detail": "Robust regression shows a sustained nitrate rise across the analysis window in sample readings.",
     "location": "Coimbatore Groundwater Zone"},
    {"alert_type": "community_report", "severity": "info",
     "title": "High-severity report under review",
     "detail": "A critical-severity community report is in review near the Eloor industrial belt.",
     "location": "Periyar River — Eloor Belt"},
]


def _noise(rng: np.random.Generator, scale: float) -> float:
    return float(rng.normal(0.0, scale))


def generate() -> dict[str, list[dict[str, Any]]]:
    """Build the full synthetic dataset. Deterministic for a given SEED."""
    rng = np.random.default_rng(SEED)
    start = datetime(2026, 6, 12, tzinfo=timezone.utc)

    locations: list[dict[str, Any]] = []
    readings: list[dict[str, Any]] = []
    reading_id = 0

    for loc in LOCATIONS:
        locations.append(
            {
                "name": loc["name"],
                "region": loc["region"],
                "type": loc["type"],
                "lat": loc["lat"],
                "lon": loc["lon"],
                "description": loc["description"],
            }
        )
        base = BASE_PROFILES[loc["profile"]]
        drift = loc.get("drift", {})
        spikes = loc.get("spikes", {})
        noise_scale = {k: max(abs(v) * 0.07, 1e-3) for k, v in base.items()}

        for day in range(DAYS):
            frac = day / (DAYS - 1)
            recorded = start + timedelta(days=day, hours=8)
            row: dict[str, Any] = {
                "location_name": loc["name"],
                "recorded_at": recorded,
                "data_source": DATA_SOURCE,
            }
            for key in PARAMETER_KEYS:
                value = base[key] + drift.get(key, 0.0) * frac
                # gentle seasonality on the physical parameters
                if key in ("dissolved_oxygen_mg_l", "turbidity_ntu"):
                    value += 0.03 * base[key] * np.sin(2 * np.pi * day / 90.0)
                value += _noise(rng, noise_scale[key])
                # injected spike events (sample anomalies the ML must find)
                for spike_day, multipliers in spikes.items():
                    if day in (spike_day, spike_day + 1):
                        factor = multipliers.get(key)
                        if factor:
                            value *= factor * (1.0 if day == spike_day else 0.6)
                if key != "ph":
                    value = max(value, 0.0)
                row[key] = round(float(value), 3)
            reading_id += 1
            row["id"] = reading_id
            readings.append(row)

    hotspots: list[dict[str, Any]] = []
    loc_by_name = {l["name"]: l for l in LOCATIONS}
    for idx, hs in enumerate(HOTSPOTS, start=1):
        loc = loc_by_name[hs["location"]]
        observed = start + timedelta(days=DAYS - 3 - (idx * 3) % 30, hours=10)
        hotspots.append(
            {
                "location_name": hs["location"],
                "name": hs["name"],
                "region": loc["region"],
                "lat": round(loc["lat"] + hs["lat_off"], 5),
                "lon": round(loc["lon"] + hs["lon_off"], 5),
                "severity": hs["severity"],
                "score": hs["score"],
                "pollution_type": hs["pollution_type"],
                "status": hs["status"],
                "drivers": hs["drivers"],
                "latest_summary": hs["summary"],
                "last_observed_at": observed,
                "report_count": 0,  # computed below from reports
            }
        )

    reports: list[dict[str, Any]] = []
    for idx, (loc_name, category, severity, status, description, age_days) in enumerate(
        _REPORT_TEMPLATES, start=1
    ):
        loc = loc_by_name[loc_name]
        created = start + timedelta(days=DAYS - age_days, hours=6 + idx % 12)
        updated = created + timedelta(days=2) if status != "open" else created
        reports.append(
            {
                "location_name": loc_name,
                "lat": round(loc["lat"] + float(rng.uniform(-0.01, 0.01)), 5),
                "lon": round(loc["lon"] + float(rng.uniform(-0.01, 0.01)), 5),
                "category": category,
                "severity": severity,
                "description": description,
                "status": status,
                "reporter_name": f"Community reporter {idx}",
                "contact_email": None,
                "image_path": None,
                "source": "community",
                "created_at": created,
                "updated_at": updated,
            }
        )
        # attach to nearest matching hotspot of the same location
        candidates = [h for h in hotspots if h["location_name"] == loc_name]
        if candidates:
            candidates[0]["report_count"] += 1

    alerts: list[dict[str, Any]] = []
    for item in _ALERTS:
        loc = loc_by_name[item["location"]]
        alerts.append(
            {
                "alert_type": item["alert_type"],
                "severity": item["severity"],
                "title": item["title"],
                "detail": item["detail"],
                "location_name": item["location"],
                "lat": loc["lat"],
                "lon": loc["lon"],
                "status": "active",
                "created_at": start + timedelta(days=DAYS - 2, hours=7),
            }
        )

    return {
        "locations": locations,
        "readings": readings,
        "hotspots": hotspots,
        "reports": reports,
        "alerts": alerts,
    }
