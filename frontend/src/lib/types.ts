export type IndexName = "ndvi" | "ndwi" | "mndwi";

export interface Aoi {
  lat: number;
  lon: number;
  sizeKm: number;
  label: string;
}

export interface Period {
  start: string;
  end: string;
}

export interface IndexStats {
  [key: string]: number | undefined;
  min: number;
  max: number;
  mean: number;
  median: number;
  std: number;
  p10: number;
  p90: number;
  valid_percent: number;
  area_km2: number;
}

export interface HistogramBin {
  bin_start: number;
  bin_end: number;
  count: number;
}

export interface IndexPayload {
  label: string;
  name: string;
  formula: string;
  bands: string;
  measures: string;
  stats: IndexStats;
  histogram: HistogramBin[];
  palette: string[];
  preview_image: string;
  preview_bbox: number[];
  thresholds: Record<string, number>;
}

export interface ScenePayload {
  id: string;
  provider: string;
  collection: string;
  platform: string;
  acquired_at: string | null;
  acquired_date: string;
  cloud_cover: number | null;
  resolution_m: number | null;
  bbox: number[];
}

export interface ImageryPayload {
  image: string;
  bbox: number[];
  mode: string;
  source: string;
  effective_date?: string;
}

export interface PeriodPayload {
  period: { start: string; end: string; label: string };
  scene: ScenePayload;
  imagery: ImageryPayload;
  indices: Record<string, IndexPayload>;
  grid: { width: number; height: number; pixel_area_km2: number };
  valid_percent: number | null;
  warnings: string[];
}

export interface DeltaPayload {
  mean_before: number;
  mean_after: number;
  delta: number;
  delta_percent: number;
  min_before: number;
  min_after: number;
  max_before: number;
  max_after: number;
  area_km2: number;
}

export interface ChangeClass {
  key: string;
  label: string;
  color: string;
  pixels: number;
  area_km2: number;
  percent: number;
}

export interface ChangePayload {
  map_image: string;
  bbox: number[];
  classes: ChangeClass[];
  stats: {
    valid_pixels: number;
    valid_percent: number;
    changed_pixels: number;
    changed_area_km2: number;
    changed_percent_of_valid: number;
  };
  method: string;
  thresholds: Record<string, number>;
}

export interface Provenance {
  live: boolean;
  generated_at: string;
  sources?: { provider: string; collection: string; acquired: string | null; resolution_m: number | null }[];
  processing: string[];
  limitations: string[];
}

export interface AnalysisResult {
  request: {
    before: Period;
    after: Period;
    indices: IndexName[];
    cloud_max: number;
    thresholds: Record<string, number>;
  };
  location: {
    label: string;
    center: [number, number];
    bbox: number[];
    area_km2: number;
    geometry: unknown;
    mode: string | null;
  };
  before: PeriodPayload;
  after: PeriodPayload;
  deltas: Record<string, DeltaPayload>;
  change: ChangePayload | null;
  observations: string[];
  data_quality: {
    valid_percent_before: number;
    valid_percent_after: number;
    min_valid_percent: number;
    confidence: "high" | "moderate" | "low";
  };
  provenance: Provenance;
  analysis_id: number | null;
}

export interface InsightPayload {
  summary: string;
  key_findings: string[];
  numeric_observations: string[];
  affected_area: { description: string; area_km2: number | null };
  hypotheses: string[];
  limitations: string[];
  next_steps: string[];
  confidence: { level: "high" | "moderate" | "low" | string; rationale: string };
  question?: string;
}

export interface InsightResponse {
  insight: InsightPayload & { engine: string; ai_generated: boolean; grounding_note: string };
  analysis_id: number | null;
  context: {
    location: AnalysisResult["location"];
    before: { period: { label: string }; scene: ScenePayload; stats: Record<string, IndexStats>; imagery: ImageryPayload; valid_percent: number | null };
    after: { period: { label: string }; scene: ScenePayload; stats: Record<string, IndexStats>; imagery: ImageryPayload; valid_percent: number | null };
    deltas: Record<string, DeltaPayload>;
    change: ChangePayload | null;
    data_quality: AnalysisResult["data_quality"];
    observations: string[];
    provenance: Provenance;
    thresholds: Record<string, number>;
  };
}

export interface SeriesPoint {
  month: string;
  label: string;
  value: number;
  valid_percent: number;
  scene_date: string;
  cloud_cover: number | null;
  source: string;
}

export interface SeriesResponse {
  index: IndexName;
  meta: { label: string; name: string; formula: string };
  location: { label: string; center: [number, number]; bbox: number[]; area_km2: number };
  points: SeriesPoint[];
  skipped_months: string[];
  range: { from: string; to: string };
  trend: {
    direction: "increasing" | "decreasing" | "stable" | "insufficient_data";
    slope_per_month: number;
    change: number;
    change_percent?: number;
  };
  provenance: Provenance;
}

export interface ReportRecord {
  id: number;
  title: string;
  location_name: string;
  date_before: string;
  date_after: string;
  indices: IndexName[];
  created_at: string | null;
  size_bytes: number;
  download_url: string;
  status: string;
}

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  environment: string;
  timestamp: string;
  database: { connected: boolean; engine: string; error: string | null };
  providers: Record<string, { status: string; auth?: string; model?: string | null }>;
  limits: { max_aoi_size_km: number; max_raster_pixels: number; rate_limit_per_minute: number };
}

export interface LayerCatalogEntry {
  key: string;
  id: string;
  label: string;
  description: string;
  tile_url_template: string;
  attribution: string;
}

export interface IndicatorDefinition {
  label: string;
  name: string;
  formula: string;
  bands: string;
  interpretation: string;
  reference: string;
}

/* ── Environmental intelligence (docs/API_CONTRACT.md v2) ─────────────── */

export type SeverityLevel = "low" | "moderate" | "high" | "critical";
export type PollutionCategory =
  | "industrial_effluent"
  | "sewage_waste"
  | "agricultural_runoff"
  | "solid_waste_dumping"
  | "oil_fuel_spill"
  | "heavy_metal"
  | "airborne_deposit"
  | "other";
export type CommunityStatus = "open" | "in_review" | "resolved";
export type LocationType =
  | "river"
  | "lake"
  | "groundwater"
  | "wetland"
  | "coastal"
  | "industrial_zone"
  | "residential"
  | "agricultural";

export interface CommunityReport {
  id: number;
  location_name: string;
  lat: number | null;
  lon: number | null;
  category: PollutionCategory;
  severity: SeverityLevel;
  description: string;
  status: CommunityStatus;
  reporter_name: string | null;
  image_url: string | null;
  created_at: string;
  updated_at: string;
  source: string;
  hotspot_id: number | null;
}

export type CommunityReportSummary = CommunityReport;

export interface CommunityReportDetail extends CommunityReport {
  status_timeline: { status: CommunityStatus; changed_at: string; note: string | null }[];
  related_hotspot: Hotspot | null;
}

export interface LocationRecord {
  id: number;
  name: string;
  region: string | null;
  type: LocationType | string;
  lat: number;
  lon: number;
  risk_score: number;
  risk_label: SeverityLevel | string;
  latest_reading_at: string | null;
  parameters_out_of_range: number;
  avg_index: number;
  report_count: number;
}

export interface Hotspot {
  id: number;
  name: string;
  region: string | null;
  lat: number;
  lon: number;
  severity: SeverityLevel;
  score: number;
  pollution_type: PollutionCategory | string;
  status: "emerging" | "active" | "monitoring" | "resolved";
  drivers: string[];
  report_count: number;
  latest_summary: string;
  last_observed_at: string | null;
}

export interface DashboardPayload {
  generated_at: string;
  overall: {
    risk_score: number;
    risk_label: SeverityLevel;
    change_vs_previous: number | null;
    trend: "improving" | "worsening" | "stable";
  };
  water_quality: {
    avg_index: number;
    grade: string;
    locations_assessed: number;
    parameters_out_of_range: {
      parameter: string;
      location: string;
      value: number;
      threshold: number;
      severity: SeverityLevel;
    }[];
  };
  hotspots: {
    total: number;
    by_severity: Record<string, number>;
    new_last_7_days: number;
    emerging: number;
  };
  reports: {
    total: number;
    open: number;
    in_review: number;
    resolved: number;
    recent: CommunityReportSummary[];
  };
  risk_trend: { date: string; score: number }[];
  alerts: {
    id: number;
    title: string;
    detail: string;
    severity: string;
    alert_type: string;
    location_name: string | null;
    created_at: string;
  }[];
  insights: { title: string; detail: string; severity: "info" | "warning" | "critical"; factor: string }[];
  data_source: string;
  disclaimer: string;
}

export interface WaterQualityResponse {
  count: number;
  days: number;
  parameter: string | null;
  parameter_definitions: Record<
    string,
    { label: string; unit: string; ideal: string; min_valid: number; max_valid: number; description: string }
  >;
  thresholds: Record<string, { warn: number; critical: number; direction: "outside_range" | "above" | "below" }>;
  readings: {
    id: number;
    location_id: number;
    location_name: string;
    recorded_at: string;
    ph: number | null;
    turbidity_ntu: number | null;
    dissolved_oxygen_mg_l: number | null;
    conductivity_us_cm: number | null;
    tds_mg_l: number | null;
    bod_mg_l: number | null;
    nitrate_mg_l: number | null;
    phosphate_mg_l: number | null;
    coliform_mpn: number | null;
    data_source: string;
  }[];
  summary: {
    overall_index_avg: number;
    by_parameter: Record<
      string,
      {
        min: number;
        max: number;
        mean: number;
        latest: number;
        trend: "rising" | "falling" | "stable";
        trend_delta: number;
        threshold_breaches: number;
        anomalies: number;
      }
    >;
  };
  data_source: string;
  disclaimer: string;
}

export interface AnalyticsResponse {
  period: { days: number; start: string; end: string };
  risk_trend: { date: string; score: number; label: string }[];
  category_distribution: { category: string; count: number; share: number }[];
  severity_distribution: { severity: string; count: number }[];
  location_comparison: {
    location_id: number;
    location_name: string;
    risk_score: number;
    risk_label: SeverityLevel;
    avg_index: number;
    report_count: number;
    open_reports: number;
    trend: "improving" | "worsening" | "stable";
  }[];
  parameter_trends: Record<string, { date: string; mean: number }[]>;
  hotspots: {
    total: number;
    by_severity: { severity: string; count: number }[];
    by_type: { type: string; count: number }[];
  };
  report_stats: { total: number; open: number; in_review: number; resolved: number; avg_resolution_days: number | null };
  data_source: string;
  disclaimer: string;
}

export interface AiAnalyzeRequest {
  scope: "location" | "region" | "all";
  location_id?: number | null;
  region?: string | null;
  focus_parameter?: string | null;
  notes?: string | null;
}

export interface AiAnalysisResult {
  analysis_id: number;
  created_at: string;
  scope: { scope: string; location_id: number | null; region: string | null; focus_parameter: string | null };
  risk: { score: number; class: SeverityLevel; confidence: number; confidence_label: "low" | "moderate" | "high" };
  explanations: { factor: string; contribution: number; detail: string; direction: "worsening" | "ok" }[];
  patterns: {
    type: "anomaly" | "trend" | "report_cluster" | "emerging_hotspot";
    detail: string;
    detected_at: string | null;
    severity: SeverityLevel;
  }[];
  recommendations: {
    action: "verification" | "lab_testing" | "authority_report" | "community_follow_up" | "monitoring";
    priority: "low" | "medium" | "high";
    detail: string;
  }[];
  limitations: string[];
  data_points_used: number;
  ai_generated: boolean;
  engine: string;
  model: { risk_classifier: string; sklearn_version: string };
}

export interface AiAnalysisSummary {
  analysis_id: number;
  created_at: string;
  scope: { scope: string; location_id: number | null; region: string | null; focus_parameter: string | null };
  risk: { score: number; class: SeverityLevel; confidence: number; confidence_label: string };
  ai_generated: boolean;
  engine: string;
}

/* ── Forecast, early warning and copilot ─────────────────────────────── */

export interface ForecastPoint {
  date: string;
  score: number;
  label: SeverityLevel;
  kind: "observed" | "forecast";
  readings?: number;
  score_low?: number;
  score_high?: number;
}

export interface RiskForecastResponse {
  generated_at: string;
  kind: "forecast";
  scope: { location_id: number | null; location_name: string; locations: number; readings_used: number };
  horizon_weeks: number;
  observed: ForecastPoint[];
  forecast: ForecastPoint[];
  latest_observed: ForecastPoint | null;
  projected_end: ForecastPoint | null;
  trend: { direction: "rising" | "falling" | "stable" | "insufficient_data"; slope_per_week: number; r_squared: number | null; n_weeks: number };
  confidence: { level: "low" | "moderate" | "high"; score: number; rationale: string };
  crossing: { from_label: string; to_label: string; date: string; description: string } | null;
  method: { model: string; interval: string; risk_scale: string };
  limitations: string[];
  data_source: string;
  disclaimer: string;
}

export type WarningCategory = "threshold" | "trend" | "forecast" | "hotspot" | "community";

export interface EarlyWarning {
  id: string;
  category: WarningCategory;
  severity: SeverityLevel;
  title: string;
  reason: string;
  kind: "observed" | "derived" | "forecast";
  location: { id: number | null; name: string; region: string | null; lat: number | null; lon: number | null };
  parameter: { key: string; label: string; unit: string } | null;
  value: number | null;
  threshold: number | null;
  reference_band: string | null;
  observed_at: string | null;
  evidence: string[];
  recommendation: string;
}

export interface EarlyWarningsResponse {
  generated_at: string;
  anchor: string | null;
  count: number;
  total: number;
  summary: { critical: number; high: number; moderate: number; low: number; by_category: Record<string, number> };
  warnings: EarlyWarning[];
  rules: string[];
  data_source: string;
  disclaimer: string;
}

export interface CopilotResponse {
  question: string;
  intent: string;
  answer: string;
  bullets: string[];
  evidence: { label: string; value: string; source: string }[];
  suggestions: string[];
  engine: string;
  ai_generated: boolean;
  grounding_note: string;
  generated_at: string;
  data_source: string;
  disclaimer: string;
}

export interface AlertRecord {
  id: number;
  alert_type: string;
  severity: SeverityLevel | "info" | "warning";
  title: string;
  detail: string;
  location_name: string | null;
  status: string;
  created_at: string;
}
