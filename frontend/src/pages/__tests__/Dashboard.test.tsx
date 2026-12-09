import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import Dashboard from "../Dashboard";
import type { DashboardPayload } from "../../lib/types";

const DASHBOARD: DashboardPayload = {
  generated_at: "2026-12-01T10:00:00Z",
  overall: { risk_score: 62, risk_label: "high", change_vs_previous: 4.5, trend: "worsening" },
  water_quality: {
    avg_index: 71.4,
    grade: "B",
    locations_assessed: 12,
    parameters_out_of_range: [
      { parameter: "nitrate_mg_l", location: "River Delta", value: 12.4, threshold: 10, severity: "high" },
    ],
  },
  hotspots: { total: 18, by_severity: { low: 4, moderate: 7, high: 5, critical: 2 }, new_last_7_days: 3, emerging: 2 },
  reports: { total: 24, open: 9, in_review: 6, resolved: 9, recent: [] },
  risk_trend: [
    { date: "2026-11-24", score: 55 },
    { date: "2026-11-25", score: 58 },
    { date: "2026-11-26", score: 62 },
  ],
  alerts: [
    {
      id: 1,
      title: "Nitrate spike",
      detail: "Nitrate exceeded the critical reference threshold.",
      severity: "critical",
      alert_type: "threshold",
      location_name: "River Delta",
      created_at: "2026-11-30T08:00:00Z",
    },
  ],
  insights: [{ title: "Emerging cluster", detail: "Three reports in seven days.", severity: "warning", factor: "reports" }],
  data_source: "synthetic_demo_dataset",
  disclaimer: "Sample/simulated data for demonstration.",
};

function jsonResponse(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Dashboard page", () => {
  it("shows the loading panel, then renders the payload", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/dashboard")) return Promise.resolve(jsonResponse(DASHBOARD));
      if (url.includes("/api/locations")) return Promise.resolve(jsonResponse({ count: 0, locations: [] }));
      return Promise.resolve(jsonResponse({}));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    expect(screen.getByText(/loading environmental dashboard/i)).toBeInTheDocument();

    expect(await screen.findByText("Overall environmental risk")).toBeInTheDocument();
    expect(screen.getByText("62")).toBeInTheDocument();
    expect(screen.getByText(/high risk/i)).toBeInTheDocument();
    expect(screen.getAllByText(/synthetic_demo_dataset/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Sample\/simulated data/i).length).toBeGreaterThan(0);
  });

  it("renders an error panel when the API fails", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("network down"));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/unreachable/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /retry analysis/i })).toBeInTheDocument();
  });
});
