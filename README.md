# 🌍 TerraSentinel

**Intelligent Environmental Monitoring, Pollution Risk Prediction & Community Protection.**

TerraSentinel is a full-stack environmental intelligence platform with two connected halves:

1. **Satellite environmental intelligence** — real Sentinel-2 / Landsat scene discovery, windowed
   raster processing, NDVI / NDWI / MNDWI computation, change detection, grounded explanations and
   PDF reporting (original core of this repository, preserved and extended).
2. **Pollution risk intelligence (new)** — water-quality monitoring, groundwater/industrial
   contamination risk, pollution hotspots, community pollution reporting, anomaly detection,
   early-pattern detection and explainable AI risk analysis.

```
TERRASENTINEL/
├── frontend/     React 19 + TypeScript + Vite + Tailwind v4 + Recharts + MapLibre + Lucide
├── backend/      FastAPI + SQLAlchemy + scikit-learn/pandas + SQLite/PostgreSQL
├── ml/           dataset generator + ML entry scripts (backend/app/ml is the engine)
├── datasets/     clearly-labelled synthetic demonstration CSVs + swap-instructions
├── docs/         API contract, deployment guide
├── render.yaml   Render backend deployment
└── docker-compose.yml   optional PostGIS + API stack
```

## Data honesty (read this first)

- Water-quality readings, community reports, hotspots and alerts ship as a **synthetic
  demonstration dataset** (`data_source: "synthetic_demo_dataset"`), labelled on **every** API
  response with an explicit disclaimer.
- Nothing is presented as a laboratory measurement. Reference thresholds are configurable
  heuristics, not site-specific regulatory limits.
- The AI/ML output is a **deterministic, inspectable pipeline** (weighted water-quality index,
  robust z-score + IsolationForest anomalies, Theil-Sen trends). It ranks concern; it does not
  claim scientific validation or causation. Confidence reflects data volume and recency.
- Real sensor / laboratory data can be swapped in later without code changes — see
  [`datasets/README.md`](datasets/README.md) (`WATER_QUALITY_CSV`).

## Quick start

### Backend

```bash
cd backend
python -m venv .venv
# Windows
./.venv/Scripts/python.exe -m pip install -r requirements.txt
./.venv/Scripts/python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
# macOS / Linux
source .venv/bin/activate && pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

- API: `http://127.0.0.1:8000` · Swagger: `http://127.0.0.1:8000/api/docs` · health: `/api/health`
- On first boot the database (SQLite, `backend/storage/terrasentinel.db`) is created **and seeded**
  with the demonstration dataset automatically.

### Frontend

```bash
cd frontend
npm install
npm run dev        # http://127.0.0.1:5173
```

Vite proxies `/api` → `http://127.0.0.1:8000`. Both servers must run.

### Optional: Docker + PostGIS

```bash
cp .env.example backend/.env    # optional integrations only
docker compose up --build
```

## Pages

| Route | Page | Backed by |
| --- | --- | --- |
| `/` | Landing — problem, solution, features, live statistics, CTAs | `GET /api/dashboard` |
| `/dashboard` | Main dashboard — risk score, water quality, hotspots, reports, trend, insights | `GET /api/dashboard`, `/api/locations` |
| `/map` | Interactive pollution map — markers by risk/severity, filters, click-through details | `GET /api/locations`, `/api/pollution-hotspots`, `/api/reports` |
| `/water-quality` | pH, turbidity, DO, conductivity, TDS, BOD, nitrate, phosphate, coliform with trend charts + reference thresholds | `GET /api/water-quality` |
| `/intelligence` | Explainable AI risk analysis — score, factors, patterns, recommendations, confidence, limitations | `POST /api/ai/analyze`, `GET /api/ai/analyses` |
| `/community` | Community reporting — submit (with image), filter, track status timeline | `POST/GET /api/reports` |
| `/reports` | Reports & analytics — trends, distributions, location comparison, CSV export, satellite PDF exports | `GET /api/analytics`, `/api/exports` |
| `/explore` `/compare` `/indicators` `/insights` | Satellite change-detection suite (original) | `POST /api/comparison`, `/api/indicators/*`, `/api/insights` |
| `/about` | Problem, technology, methodology, limitations, impact | — |

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | service, database, provider status |
| GET | `/api/meta` | advertised capabilities |
| GET | `/api/dashboard` | overall risk, water quality, hotspots, reports, trend, insights |
| GET | `/api/locations` | monitoring locations with risk + filters |
| GET | `/api/water-quality` | readings, definitions, thresholds, per-parameter summary |
| GET | `/api/pollution-hotspots` | hotspots with severity/type/status filters |
| POST | `/api/reports` | submit a community pollution report (multipart, optional image) |
| GET | `/api/reports` | list community reports (filters, pagination) |
| GET | `/api/reports/{id}` | report detail + status timeline + related hotspot |
| GET | `/api/reports/images/{file}` | served report images |
| GET | `/api/analytics` | trends, distributions, location comparison, report stats |
| POST | `/api/ai/analyze` | explainable risk analysis (persisted) |
| GET | `/api/ai/analyses` | past analyses |
| GET | `/api/alerts` | environmental alerts |
| GET | `/api/reports/exports` | satellite PDF export list (was `GET /api/reports`) |
| POST | `/api/reports/generate` | generate a satellite-change PDF |
| GET | `/api/reports/{id}/download` | PDF bytes |
| POST | `/api/comparison` · `/api/change-detection` · `/api/indicators/*` · `/api/insights` · `/api/imagery/*` · `/api/locations/search` · `/api/projects` | satellite engine (see `/api/docs`) |

Full request/response shapes: [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md). Interactive
documentation: `/api/docs` (Swagger) and `/api/redoc`.

## AI / ML

Engine in `backend/app/ml/`:

- **Risk classification** (`risk.py`) — configurable per-parameter reference thresholds →
  exceedance → weighted 0–100 risk score with per-factor contributions (fully explainable).
- **Anomaly detection** (`anomaly.py`) — robust z-score (median/MAD) per parameter plus
  scikit-learn IsolationForest on the standardised multi-parameter matrix.
- **Trend / early-pattern detection** (`trends.py`, `analyze.py`) — Theil-Sen robust regression
  per parameter, anomaly clusters in the last 14 days, report clusters, emerging hotspots.
- **Explainable analysis** (`analyze.py`) — score + factor contributions + detected patterns +
  prioritised community-action recommendations (verification, lab testing, authority reporting,
  community follow-up, monitoring) + honest confidence and limitations.
- **Synthetic dataset** (`synthetic.py`) — deterministic (seed `20261208`), 10 sites × 180 days,
  injected anomaly events the pipeline must find. Regenerate CSVs with `python ml/generate_dataset.py`.

## Tests

```bash
cd backend
./.venv/Scripts/python.exe -m pytest -q     # Windows
.venv/bin/pytest -q                          # macOS / Linux

cd frontend
npx vitest run        # interaction tests
npm run typecheck     # tsc
npm run build         # production build
```

The backend suite runs offline: ML unit tests against known inputs, API contract tests via
`TestClient` with the seeded throwaway database, image upload/serving, validation and route
separation between community reports and PDF exports.

## Configuration

Copy `.env.example` → `backend/.env` (backend) — key values:

| Variable | Default | Notes |
| --- | --- | --- |
| `DATABASE_URL` | SQLite in `backend/storage` | `postgresql+psycopg://…` for Supabase/Postgres |
| `CORS_ORIGINS` | localhost:5173 | comma separated; set to your Vercel domain in production |
| `WATER_QUALITY_CSV` | — | ingest a real dataset instead of the sample data |
| `STORAGE_DIR` | `./storage` | PDFs, uploaded report images, SQLite file |
| `LLM_API_KEY` / `_BASE_URL` / `_MODEL` | — | optional LLM narratives (falls back to rule-based) |
| `RATE_LIMIT_PER_MINUTE` | 90 | per client IP |

Frontend: `VITE_API_BASE_URL` (absolute backend origin in production; unset → relative `/api`,
proxied in development).

**Secrets never reach the frontend.** `.env` is git-ignored; only `.env.example` is committed.

## Deployment

See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — Vercel (frontend) + Render (backend) +
Supabase PostgreSQL, including the exact environment variables and post-deploy smoke tests.

## Known limitations

- Optical satellite imagery cannot see through cloud; valid-pixel coverage is reported with every
  satellite result.
- A single satellite acquisition is a snapshot, not a seasonal baseline; index thresholds
  (0.10 NDVI / 0.08 water) are heuristics that flag candidates, not confirmed events.
- The pollution-risk pipeline runs on **sample data** until a real dataset is loaded; its
  thresholds are reference bands, and it has not been validated against laboratory ground truth.
- Community reports are unverified observations until field/laboratory confirmation — the AI
  explicitly recommends verification before escalation.
- No authentication layer yet: report contact details are accepted, stored and **never returned**
  by any API response, but a production deployment should add user accounts and moderation.

---

**TerraSentinel — Protecting Our Environment Through Intelligence.** 🌱
