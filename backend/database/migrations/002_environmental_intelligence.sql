-- 002: environmental intelligence tables (locations, water quality,
-- community reports, hotspots, AI analyses, alerts).
--
-- Base.metadata.create_all() also creates these on startup; this migration
-- exists for the docker-compose / managed-PostgreSQL path where SQL files in
-- database/migrations are applied on first boot.

CREATE TABLE IF NOT EXISTS locations (
    id              SERIAL PRIMARY KEY,
    name            VARCHAR(200) NOT NULL UNIQUE,
    region          VARCHAR(200) NOT NULL DEFAULT '',
    type            VARCHAR(40)  NOT NULL DEFAULT 'river',
    lat             DOUBLE PRECISION NOT NULL,
    lon             DOUBLE PRECISION NOT NULL,
    description     TEXT,
    risk_score      DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    risk_label      VARCHAR(16) NOT NULL DEFAULT 'low',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_locations_type ON locations (type);
CREATE INDEX IF NOT EXISTS ix_locations_risk_label ON locations (risk_label);
CREATE INDEX IF NOT EXISTS ix_locations_risk_score ON locations (risk_score);

CREATE TABLE IF NOT EXISTS water_quality_readings (
    id                    SERIAL PRIMARY KEY,
    location_id           INTEGER NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
    recorded_at           TIMESTAMPTZ NOT NULL,
    ph                    DOUBLE PRECISION,
    turbidity_ntu         DOUBLE PRECISION,
    dissolved_oxygen_mg_l DOUBLE PRECISION,
    conductivity_us_cm    DOUBLE PRECISION,
    tds_mg_l              DOUBLE PRECISION,
    bod_mg_l              DOUBLE PRECISION,
    nitrate_mg_l          DOUBLE PRECISION,
    phosphate_mg_l        DOUBLE PRECISION,
    coliform_mpn          DOUBLE PRECISION,
    data_source           VARCHAR(40) NOT NULL DEFAULT 'synthetic_demo_dataset',
    source_note           VARCHAR(300),
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_wq_readings_location ON water_quality_readings (location_id);
CREATE INDEX IF NOT EXISTS ix_wq_readings_recorded_at ON water_quality_readings (recorded_at);

CREATE TABLE IF NOT EXISTS pollution_hotspots (
    id               SERIAL PRIMARY KEY,
    location_id      INTEGER REFERENCES locations(id) ON DELETE SET NULL,
    name             VARCHAR(200) NOT NULL,
    region           VARCHAR(200) NOT NULL DEFAULT '',
    lat              DOUBLE PRECISION NOT NULL,
    lon              DOUBLE PRECISION NOT NULL,
    severity         VARCHAR(16) NOT NULL DEFAULT 'moderate',
    score            DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    pollution_type   VARCHAR(60) NOT NULL DEFAULT 'other',
    status           VARCHAR(24) NOT NULL DEFAULT 'active',
    drivers          JSON NOT NULL DEFAULT '[]',
    report_count     INTEGER NOT NULL DEFAULT 0,
    latest_summary   TEXT NOT NULL DEFAULT '',
    last_observed_at TIMESTAMPTZ,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_hotspots_severity ON pollution_hotspots (severity);
CREATE INDEX IF NOT EXISTS ix_hotspots_type ON pollution_hotspots (pollution_type);
CREATE INDEX IF NOT EXISTS ix_hotspots_status ON pollution_hotspots (status);

CREATE TABLE IF NOT EXISTS pollution_reports (
    id             SERIAL PRIMARY KEY,
    location_name  VARCHAR(160) NOT NULL,
    lat            DOUBLE PRECISION,
    lon            DOUBLE PRECISION,
    category       VARCHAR(60) NOT NULL,
    severity       VARCHAR(16) NOT NULL DEFAULT 'moderate',
    description    TEXT NOT NULL,
    status         VARCHAR(16) NOT NULL DEFAULT 'open',
    reporter_name  VARCHAR(80),
    -- stored for follow-up only; never returned by any API response
    contact_email  VARCHAR(255),
    image_path     TEXT,
    hotspot_id     INTEGER REFERENCES pollution_hotspots(id) ON DELETE SET NULL,
    source         VARCHAR(24) NOT NULL DEFAULT 'community',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_reports_location_name ON pollution_reports (location_name);
CREATE INDEX IF NOT EXISTS ix_reports_category ON pollution_reports (category);
CREATE INDEX IF NOT EXISTS ix_reports_severity ON pollution_reports (severity);
CREATE INDEX IF NOT EXISTS ix_reports_status ON pollution_reports (status);
CREATE INDEX IF NOT EXISTS ix_reports_created_at ON pollution_reports (created_at);

CREATE TABLE IF NOT EXISTS pollution_report_events (
    id          SERIAL PRIMARY KEY,
    report_id   INTEGER NOT NULL REFERENCES pollution_reports(id) ON DELETE CASCADE,
    status      VARCHAR(16) NOT NULL,
    note        VARCHAR(400),
    changed_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_report_events_report ON pollution_report_events (report_id);

CREATE TABLE IF NOT EXISTS ai_analysis (
    id           SERIAL PRIMARY KEY,
    scope        JSON NOT NULL DEFAULT '{}',
    risk_score   DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    risk_class   VARCHAR(16) NOT NULL DEFAULT 'low',
    confidence   DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    payload      JSON NOT NULL DEFAULT '{}',
    ai_generated BOOLEAN NOT NULL DEFAULT TRUE,
    engine       VARCHAR(60) NOT NULL DEFAULT 'ml_pipeline_v1',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_ai_analysis_risk_class ON ai_analysis (risk_class);
CREATE INDEX IF NOT EXISTS ix_ai_analysis_created_at ON ai_analysis (created_at);

CREATE TABLE IF NOT EXISTS environmental_alerts (
    id            SERIAL PRIMARY KEY,
    alert_type    VARCHAR(48) NOT NULL,
    severity      VARCHAR(16) NOT NULL DEFAULT 'info',
    title         VARCHAR(240) NOT NULL,
    detail        TEXT NOT NULL DEFAULT '',
    location_id   INTEGER REFERENCES locations(id) ON DELETE SET NULL,
    location_name VARCHAR(200),
    status        VARCHAR(16) NOT NULL DEFAULT 'active',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_alerts_type ON environmental_alerts (alert_type);
CREATE INDEX IF NOT EXISTS ix_alerts_severity ON environmental_alerts (severity);
CREATE INDEX IF NOT EXISTS ix_alerts_status ON environmental_alerts (status);
