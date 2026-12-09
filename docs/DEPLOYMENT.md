# Deployment Guide

TerraSentinel deploys as three parts:

| Part | Service | Config |
| --- | --- | --- |
| Frontend | Vercel | `frontend/vercel.json`, env `VITE_API_BASE_URL` |
| Backend | Render | `render.yaml`, env `CORS_ORIGINS`, `DATABASE_URL` |
| Database | Supabase (PostgreSQL) | connection string in `DATABASE_URL` |

## 1. Database — Supabase

1. Create a project at https://supabase.com.
2. Copy the connection string: **Project Settings → Database → Connection string → URI**.
   It looks like `postgresql://postgres.xxxx:PASSWORD@aws-0-....pooler.supabase.com:5432/postgres`.
3. Convert it to the SQLAlchemy/psycopg flavour by inserting `+psycopg`:
   `postgresql+psycopg://postgres.xxxx:PASSWORD@aws-0-....pooler.supabase.com:5432/postgres`.
4. Tables are created automatically on first backend boot
   (`Base.metadata.create_all`). The equivalent hand-written migration lives at
   `backend/database/migrations/002_environmental_intelligence.sql`.

> The backend runs with **zero** configuration on local SQLite; Postgres is
> only needed for durability across deploys.

## 2. Backend — Render

1. Push the repository to GitHub.
2. Render → **New → Web Service** → select the repository.
3. Render auto-detects `render.yaml` (runtime Python, root `backend`,
   health check `/api/health`). Confirm the defaults.
4. Add environment variables:
   - `DATABASE_URL` — the Supabase DSN from step 1 (**secret**)
   - `CORS_ORIGINS` — `https://<your-app>.vercel.app` (update after step 3)
   - `LLM_API_KEY` *(optional)* — secret, for LLM narrative insights
5. Deploy. Verify: `https://<service>.onrender.com/api/health` →
   `"status": "ok"` and `"database": {"connected": true}`.
6. On first boot the API seeds the synthetic demonstration dataset (clearly
   labelled on every response).

> **Render free tier note:** the local disk is ephemeral. Without `DATABASE_URL`
> the seeded data resets on each redeploy — use Supabase for persistence.

## 3. Frontend — Vercel

1. Vercel → **Add New → Project** → import the repository.
2. Set **Root Directory** to `frontend` (Vercel then picks up
   `frontend/vercel.json` automatically when you deploy the subfolder; if you
   deploy from the repo root instead, keep the root `vercel.json` shim).
3. Environment variable:
   - `VITE_API_BASE_URL` = `https://<service>.onrender.com` (no trailing slash)
4. Build command `npm run build`, output `dist` (defaults from Vite are fine).
5. Deploy. Then update the backend `CORS_ORIGINS` to the Vercel domain and
   redeploy the backend (or set it as a secret on first creation).

The frontend calls `${VITE_API_BASE_URL}/api/...`; with the variable unset it
calls the relative `/api/...` (proxied by Vite in development).

## 4. Local production build check

```bash
cd backend && ./.venv/Scripts/python.exe -m pytest -q     # Windows
cd frontend && npm run build && npx vitest run
```

## 5. Smoke test after deploy

```bash
curl https://<service>.onrender.com/api/health
curl https://<service>.onrender.com/api/dashboard | head -c 400
curl https://<your-frontend>.vercel.app/dashboard        # UI loads, data renders
```
