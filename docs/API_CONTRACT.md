# TerraSentinel — Environmental Intelligence API Contract (v2)

FROZEN CONTRACT. Backend and frontend both implement exactly this.

Base URL: `/api` (dev: Vite proxy → `http://127.0.0.1:8000`; prod: `VITE_API_BASE_URL` + `/api`).

## Conventions

- All responses JSON, `snake_case` keys.
- Errors: FastAPI standard `{ "detail": str | [{msg,...}] }`, plus `hint` where useful.
- Every dataset-backed response includes:
  - `"data_source": "synthetic_demo_dataset"` (or `"sensor"`, `"lab"` when real data is plugged in later)
  - `"disclaimer": "<human sentence stating sample/simulated data>"` (dashboard, water-quality, hotspots, analytics only).
- Severity / risk labels: `"low" | "moderate" | "high" | "critical"`.
- Report status: `"open" | "in_review" | "resolved"`.
- Pollution categories (reports + hotspots):
  `"industrial_effluent" | "sewage_waste" | "agricultural_runoff" | "solid_waste_dumping" | "oil_fuel_spill" | "heavy_metal" | "airborne_deposit" | "other"`.
- Location types: `"river" | "lake" | "groundwater" | "wetland" | "coastal" | "industrial_zone" | "residential" | "agricultural"`.
- Water-quality parameters (column → unit):
  `ph` (pH), `turbidity_ntu` (NTU), `dissolved_oxygen_mg_l` (mg/L), `conductivity_us_cm` (µS/cm),
  `tds_mg_l` (mg/L), `bod_mg_l` (mg/L), `nitrate_mg_l` (mg/L), `phosphate_mg_l` (mg/L), `coliform_mpn` (MPN/100mL).

## Endpoints

### Existing (kept, two paths renamed)

| Method | Path | Change |
| --- | --- | --- |
| GET | `/api/health` | kept |
| GET | `/api/meta` | kept |
| POST | `/api/reports/generate` | kept (satellite PDF) |
| GET | `/api/reports/exports` | was `GET /api/reports` (PDF list) — response shape unchanged: `{count, reports:[...]}` |
| GET | `/api/reports/exports/{id}` | was `GET /api/reports/{id}` (PDF detail) |
| GET | `/api/reports/{id}/download` | kept (PDF bytes) |

Router registration order: PDF router (`app/api/reports.py`) BEFORE community router, so
`/api/reports/exports*` resolves to the PDF router. Community routes are `GET/POST /api/reports`
and `GET /api/reports/{id}` (PDF downloads stay at `GET /api/reports/{id}/download`).

### New

#### GET /api/dashboard
```json
{
  "generated_at": "ISO8601",
  "overall": {"risk_score": 0-100, "risk_label": "low|moderate|high|critical",
               "change_vs_previous": number|null, "trend": "improving|worsening|stable"},
  "water_quality": {"avg_index": 0-100, "grade": "A|B|C|D|F", "locations_assessed": int,
                     "parameters_out_of_range": [{"parameter","location","value","threshold","severity"}]},
  "hotspots": {"total": int, "by_severity": {"low","moderate","high","critical": int},
                "new_last_7_days": int, "emerging": int},
  "reports": {"total": int, "open": int, "in_review": int, "resolved": int,
               "recent": [CommunityReportSummary, ...max 5]},
  "risk_trend": [{"date": "YYYY-MM-DD", "score": number}],
  "alerts": [{"id","title","detail","severity","alert_type","location_name","created_at"}],
  "insights": [{"title","detail","severity":"info|warning|critical","factor"}],
  "data_source": "synthetic_demo_dataset",
  "disclaimer": "string"
}
```

#### GET /api/locations
Query: `?type=&risk_label=&limit=100`
```json
{"count": int, "locations": [{
  "id","name","region","type","lat","lon",
  "risk_score": 0-100, "risk_label": "...",
  "latest_reading_at": "ISO|null", "parameters_out_of_range": int,
  "avg_index": number, "report_count": int}]}
```

#### GET /api/water-quality
Query: `?location_id=&parameter=&days=90&limit=500`
```json
{
 "count": int, "days": int, "parameter": str|null,
 "parameter_definitions": {param: {"label","unit","ideal","min_valid","max_valid","description"}},
 "thresholds": {param: {"warn": number, "critical": number, "direction": "outside_range|above|below"}},
 "readings": [{"id","location_id","location_name","recorded_at",
   "ph","turbidity_ntu","dissolved_oxygen_mg_l","conductivity_us_cm","tds_mg_l",
   "bod_mg_l","nitrate_mg_l","phosphate_mg_l","coliform_mpn","data_source"}],
 "summary": {"overall_index_avg": number,
   "by_parameter": {param: {"min","max","mean","latest",
     "trend":"rising|falling|stable","trend_delta": number,
     "threshold_breaches": int, "anomalies": int}}},
 "data_source": "synthetic_demo_dataset",
 "disclaimer": "string"
}
```
`parameter` filters readings server-side to that column + `location_id`/`days`/`limit`.

#### GET /api/pollution-hotspots
Query: `?severity=&type=&status=&limit=100`
```json
{"count": int, "hotspots": [{
  "id","name","region","lat","lon","severity","score": 0-100,
  "pollution_type": "<category>", "status": "emerging|active|monitoring|resolved",
  "drivers": ["str"], "report_count": int, "latest_summary": str,
  "last_observed_at": "ISO|null"}],
 "data_source": "synthetic_demo_dataset", "disclaimer": "string"}
```

#### POST /api/reports  (community pollution report) — `multipart/form-data`
Fields: `location_name` (req, 3–160), `lat` (opt, -90..90), `lon` (opt, -180..180),
`category` (req, enum above), `severity` (req, enum above), `description` (req, 10–2000),
`reporter_name` (opt, 2–80), `contact_email` (opt, email — stored, NEVER serialized back),
`image` (opt file: jpeg/png/webp, ≤ 5 MB, stored at `storage/uploads/`, served by image URL below).
Response `201`: `CommunityReport` object (below). Validation errors: `422`.

`CommunityReport`:
```json
{"id","location_name","lat","lon","category","severity","description",
 "status","reporter_name","image_url": "/api/reports/images/{file}"|null,
 "created_at","updated_at","source":"community","hotspot_id": int|null}
```

#### GET /api/reports  (community list)
Query: `?status=&category=&location_name=&limit=50&offset=0`
→ `{"count": int, "reports": [CommunityReport, ...]}`  (ordered newest first)

#### GET /api/reports/{id}
→ CommunityReport + `"status_timeline": [{"status","changed_at","note"}]` +
`"related_hotspot": {...}|null` → 404 if missing.

#### GET /api/reports/images/{filename}
FileResponse of stored upload (whitelist extension, no path traversal).

#### GET /api/analytics
Query: `?days=90`
```json
{
 "period": {"days","start","end"},
 "risk_trend": [{"date","score","label"}],
 "category_distribution": [{"category","count","share"}],
 "severity_distribution": [{"severity","count"}],
 "location_comparison": [{"location_id","location_name","risk_score","risk_label",
    "avg_index","report_count","open_reports","trend"}],
 "parameter_trends": {param: [{"date","mean"}]},   // limited to 4 worst parameters
 "hotspots": {"total": int, "by_severity": [...], "by_type": [{"type","count"}]},
 "report_stats": {"total","open","in_review","resolved","avg_resolution_days"},
 "data_source": "synthetic_demo_dataset",
 "disclaimer": "string"
}
```

#### POST /api/ai/analyze
Request:
```json
{"scope": "location"|"region"|"all", "location_id": int|null,
 "region": str|null, "focus_parameter": str|null, "notes": str|null (≤1000)}
```
Response `200` (persisted to `ai_analysis`):
```json
{
 "analysis_id": int, "created_at": "ISO",
 "scope": {...echo},
 "risk": {"score": 0-100, "class": "low|moderate|high|critical",
           "confidence": 0-1, "confidence_label": "low|moderate|high"},
 "explanations": [{"factor","contribution": 0-100,"detail","direction":"worsening|ok"}],
 "patterns": [{"type":"anomaly|trend|report_cluster|emerging_hotspot",
                "detail","detected_at": "date|null","severity"}],
 "recommendations": [{"action":"verification|lab_testing|authority_report|community_follow_up|monitoring",
                       "priority":"low|medium|high","detail"}],
 "limitations": ["str"],
 "data_points_used": int,
 "ai_generated": bool,
 "engine": "ml_pipeline_v1",
 "model": {"risk_classifier":"...","sklearn_version":"..."}
}
```
Validation: `scope=location` requires `location_id`; `scope=region` requires `region`.
404 if location unknown. 422 on bad enum/types.

#### GET /api/ai/analyses?limit=20
→ `{"count", "analyses": [{"analysis_id","created_at","scope","risk","ai_generated","engine"}]}`

#### GET /api/alerts?status=&limit=50
→ `{"count", "alerts": [{"id","alert_type","severity","title","detail","location_name","status","created_at"}]}`

## Database tables (new)

`locations`, `water_quality_readings`, `pollution_reports`, `pollution_hotspots`,
`ai_analysis`, `environmental_alerts` (+ existing `users`, …).
Timestamps `created_at`/`updated_at`, FKs, validation in Pydantic. SQLite default,
`DATABASE_URL` → PostgreSQL (Supabase) with `database/migrations/002_environmental_intelligence.sql`.

## Frontend API client

`frontend/src/lib/api.ts`: `const BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/,"") + "/api"` (unset → `"/api"`, proxied in dev).
Community report submit uses `FormData` (no `Content-Type` header set manually).
