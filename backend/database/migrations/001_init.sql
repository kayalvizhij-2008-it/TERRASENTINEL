-- TerraSentinel initial schema (PostgreSQL + PostGIS).
-- The SQLAlchemy models can also create these tables on SQLite for local use;
-- this migration is the authoritative PostGIS definition.

CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS monitoring_projects (
    id              SERIAL PRIMARY KEY,
    name            VARCHAR(200) NOT NULL,
    description     TEXT,
    location_name   VARCHAR(300),
    center_lat      DOUBLE PRECISION,
    center_lon      DOUBLE PRECISION,
    bbox            JSONB,
    area_km2        DOUBLE PRECISION,
    monitoring_start VARCHAR(20),
    monitoring_end  VARCHAR(20),
    status          VARCHAR(32) NOT NULL DEFAULT 'active',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS areas_of_interest (
    id              SERIAL PRIMARY KEY,
    project_id      INTEGER NOT NULL REFERENCES monitoring_projects(id) ON DELETE CASCADE,
    name            VARCHAR(300),
    geometry        JSONB,
    geom            GEOMETRY(POLYGON, 4326),
    bbox            JSONB,
    centroid_lat    DOUBLE PRECISION,
    centroid_lon    DOUBLE PRECISION,
    area_km2        DOUBLE PRECISION,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS areas_of_interest_geom_idx ON areas_of_interest USING GIST (geom);

CREATE TABLE IF NOT EXISTS environmental_analyses (
    id                  SERIAL PRIMARY KEY,
    project_id          INTEGER REFERENCES monitoring_projects(id) ON DELETE SET NULL,
    aoi_geometry        JSONB,
    bbox                JSONB,
    date_before         VARCHAR(20),
    date_after          VARCHAR(20),
    indices             JSONB,
    results             JSONB,
    parameters          JSONB,
    valid_pixel_percent DOUBLE PRECISION,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS environmental_analyses_created_idx
    ON environmental_analyses (created_at DESC);

CREATE TABLE IF NOT EXISTS change_detection_results (
    id          SERIAL PRIMARY KEY,
    analysis_id INTEGER NOT NULL REFERENCES environmental_analyses(id) ON DELETE CASCADE,
    method      TEXT,
    thresholds  JSONB,
    stats       JSONB,
    classes     JSONB,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ai_insights (
    id           SERIAL PRIMARY KEY,
    analysis_id  INTEGER REFERENCES environmental_analyses(id) ON DELETE CASCADE,
    question     TEXT,
    response     JSONB,
    model        VARCHAR(120),
    ai_generated BOOLEAN NOT NULL DEFAULT FALSE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reports (
    id            SERIAL PRIMARY KEY,
    project_id    INTEGER REFERENCES monitoring_projects(id) ON DELETE SET NULL,
    title         VARCHAR(200) NOT NULL,
    location_name VARCHAR(300),
    date_before   VARCHAR(20),
    date_after    VARCHAR(20),
    indices       JSONB,
    parameters    JSONB,
    summary       JSONB,
    file_path     TEXT,
    size_bytes    INTEGER,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
