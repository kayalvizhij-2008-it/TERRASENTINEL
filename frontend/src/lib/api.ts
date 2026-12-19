import type {
  AiAnalysisResult,
  AiAnalysisSummary,
  AiAnalyzeRequest,
  AlertRecord,
  AnalyticsResponse,
  AnalysisResult,
  Aoi,
  CommunityReport,
  CommunityReportDetail,
  CopilotResponse,
  DashboardPayload,
  EarlyWarningsResponse,
  RiskForecastResponse,
  HealthResponse,
  Hotspot,
  IndexName,
  IndicatorDefinition,
  InsightResponse,
  LayerCatalogEntry,
  LocationRecord,
  ReportRecord,
  SeriesResponse,
  Period,
  WaterQualityResponse,
} from "./types";

const BASE =
  ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "").replace(/\/+$/, "") + "/api";

export class ApiError extends Error {
  status: number;
  hint?: string;
  constructor(message: string, status: number, hint?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.hint = hint;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    // FormData must keep the browser-generated multipart boundary, so never
    // force a Content-Type header onto it.
    const headers =
      init?.headers ?? (init?.body instanceof FormData ? {} : { "Content-Type": "application/json" });
    response = await fetch(`${BASE}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(
      "The TerraSentinel API is unreachable. Confirm the backend is running on port 8000.",
      0,
    );
  }

  if (!response.ok) {
    let detail = `Request failed with status ${response.status}.`;
    let hint: string | undefined;
    try {
      const body = (await response.json()) as { detail?: unknown; hint?: string };
      if (typeof body.detail === "string") detail = body.detail;
      else if (Array.isArray(body.detail)) {
        detail = body.detail
          .map((item: { msg?: string }) => item.msg ?? "invalid input")
          .join("; ");
      }
      hint = body.hint;
    } catch {
      /* response had no JSON body */
    }
    throw new ApiError(detail, response.status, hint);
  }

  return (await response.json()) as T;
}

function aoiPayload(aoi: Aoi) {
  return {
    mode: "point",
    lat: aoi.lat,
    lon: aoi.lon,
    size_km: aoi.sizeKm,
    name: aoi.label,
  } as const;
}

function iso(period: Period) {
  return { start: period.start, end: period.end };
}

export const api = {
  health: () => request<HealthResponse>("/health"),

  searchLocations: (query: string) =>
    request<{ query: string; count: number; results: { name: string; lat: number; lon: number; country?: string; type?: string; source?: string }[] }>(
      `/locations/search?q=${encodeURIComponent(query)}`,
    ),

  reverse: (lat: number, lon: number) =>
    request<{ lat: number; lon: number; display_name: string }>(
      `/locations/reverse?lat=${lat}&lon=${lon}`,
    ),

  layers: () =>
    request<{ gibs: LayerCatalogEntry[]; sentinel_hub_configured: boolean; attribution: string }>(
      "/imagery/layers",
    ),

  indicatorDefinitions: () =>
    request<{ indices: Record<IndexName, IndicatorDefinition>; threshold_note: string }>(
      "/indicators/definitions",
    ),

  comparison: (input: {
    aoi: Aoi;
    before: Period;
    after: Period;
    indices: IndexName[];
    cloudMax: number;
  }) =>
    request<AnalysisResult>("/comparison", {
      method: "POST",
      body: JSON.stringify({
        aoi: aoiPayload(input.aoi),
        before: iso(input.before),
        after: iso(input.after),
        indices: input.indices,
        cloud_max: input.cloudMax,
      }),
    }),

  timeseries: (input: { aoi: Aoi; index: IndexName; months: number; cloudMax?: number }) =>
    request<SeriesResponse>("/indicators/timeseries", {
      method: "POST",
      body: JSON.stringify({
        aoi: aoiPayload(input.aoi),
        index: input.index,
        months: input.months,
        cloud_max: input.cloudMax ?? 55,
      }),
    }),

  insight: (input: {
    question: string;
    aoi: Aoi;
    before: Period;
    after: Period;
    indices: IndexName[];
    cloudMax: number;
  }) =>
    request<InsightResponse>("/insights", {
      method: "POST",
      body: JSON.stringify({
        question: input.question,
        aoi: aoiPayload(input.aoi),
        before: iso(input.before),
        after: iso(input.after),
        indices: input.indices,
        cloud_max: input.cloudMax,
      }),
    }),

  generateReport: (input: {
    aoi: Aoi;
    before: Period;
    after: Period;
    indices: IndexName[];
    cloudMax: number;
    title?: string;
    includeAi: boolean;
  }) =>
    request<{
      report: ReportRecord;
      analysis_summary: {
        location: AnalysisResult["location"];
        deltas: Record<string, import("./types").DeltaPayload>;
        observations: string[];
        data_quality: AnalysisResult["data_quality"];
        scenes: { before: import("./types").ScenePayload; after: import("./types").ScenePayload };
        provenance: import("./types").Provenance;
      };
    }>("/reports/generate", {
      method: "POST",
      body: JSON.stringify({
        aoi: aoiPayload(input.aoi),
        before: iso(input.before),
        after: iso(input.after),
        indices: input.indices,
        cloud_max: input.cloudMax,
        title: input.title?.trim() || null,
        include_ai: input.includeAi,
      }),
    }),

  listReports: () => request<{ count: number; reports: ReportRecord[] }>("/reports/exports"),

  downloadUrl: (id: number) => `${BASE}/reports/${id}/download`,
};

function query(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

/* ── Environmental intelligence endpoints (docs/API_CONTRACT.md v2) ───── */

export function dashboard(): Promise<DashboardPayload> {
  return request<DashboardPayload>("/dashboard");
}

export function locations(
  params: { type?: string; risk_label?: string; limit?: number } = {},
): Promise<{ count: number; locations: LocationRecord[] }> {
  return request(`/locations${query(params)}`);
}

export function waterQuality(
  params: { location_id?: number; parameter?: string; days?: number; limit?: number } = {},
): Promise<WaterQualityResponse> {
  return request(`/water-quality${query(params)}`);
}

export function hotspots(
  params: { severity?: string; type?: string; status?: string; limit?: number } = {},
): Promise<{ count: number; hotspots: Hotspot[]; data_source: string; disclaimer: string }> {
  return request(`/pollution-hotspots${query(params)}`);
}

/** POST multipart/form-data — FormData body, browser sets the boundary. */
export function submitCommunityReport(formData: FormData): Promise<CommunityReport> {
  return request<CommunityReport>("/reports", { method: "POST", body: formData });
}

export function communityReports(
  params: { status?: string; category?: string; location_name?: string; limit?: number; offset?: number } = {},
): Promise<{ count: number; reports: CommunityReport[] }> {
  return request(`/reports${query(params)}`);
}

export function communityReport(id: number): Promise<CommunityReportDetail> {
  return request<CommunityReportDetail>(`/reports/${id}`);
}

export function analytics(params: { days?: number } = {}): Promise<AnalyticsResponse> {
  return request(`/analytics${query(params)}`);
}

export function aiAnalyze(payload: AiAnalyzeRequest): Promise<AiAnalysisResult> {
  return request<AiAnalysisResult>("/ai/analyze", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function aiAnalyses(limit = 20): Promise<{ count: number; analyses: AiAnalysisSummary[] }> {
  return request(`/ai/analyses${query({ limit })}`);
}

export function alerts(
  params: { status?: string; limit?: number } = {},
): Promise<{ count: number; alerts: AlertRecord[] }> {
  return request(`/alerts${query(params)}`);
}

export function riskForecast(
  params: { location_id?: number; horizon_weeks?: number } = {},
): Promise<RiskForecastResponse> {
  return request(`/risk-forecast${query(params)}`);
}

export function earlyWarnings(
  params: { severity?: string; category?: string; limit?: number } = {},
): Promise<EarlyWarningsResponse> {
  return request(`/early-warnings${query(params)}`);
}

export function copilotAsk(question: string): Promise<CopilotResponse> {
  return request("/copilot/ask", {
    method: "POST",
    body: JSON.stringify({ question }),
  });
}

export type { AnalysisResult };
