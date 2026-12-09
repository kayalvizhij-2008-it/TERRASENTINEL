import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Download,
  FileText,
  Loader2,
  RefreshCw,
  Table2,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import { ErrorPanel, LoadingPanel } from "../components/ui/State";
import { Reveal, Rule } from "../components/ui/TextReveal";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { analytics, api, ApiError } from "../lib/api";
import { useAnalysis } from "../state/AnalysisContext";
import { severityColor } from "../lib/risk";
import { INDEX_LABEL, bytes, fmt, km2, pct, shortDate } from "../lib/format";
import type { AnalyticsResponse, ReportRecord } from "../lib/types";

const RANGES = [30, 90, 180, 365];
const PIE_COLORS = ["#38ddf2", "#d5f45b", "#ffb454", "#ff806d", "#b6b8d1", "#7ee0c3", "#8ea4ff", "#f0a3c8"];

export default function Reports() {
  const { aoi, before, after, indices, cloudMax, result } = useAnalysis();

  /* ── Analytics ─────────────────────────────────────────── */
  const [days, setDays] = useState(90);
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; hint?: string } | null>(null);
  const [sortDesc, setSortDesc] = useState(true);
  const [trendParam, setTrendParam] = useState("");

  const loadAnalytics = useCallback(() => {
    setLoading(true);
    setError(null);
    analytics({ days })
      .then((payload) => {
        setData(payload);
        setTrendParam((current) => current || Object.keys(payload.parameter_trends)[0] || "");
      })
      .catch((err: unknown) => {
        const apiErr = err instanceof ApiError ? err : null;
        setError({
          message: apiErr?.message ?? "Analytics could not be loaded.",
          hint: apiErr?.hint,
        });
      })
      .finally(() => setLoading(false));
  }, [days]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const sortedLocations = useMemo(() => {
    if (!data) return [];
    return [...data.location_comparison].sort((a, b) =>
      sortDesc ? b.risk_score - a.risk_score : a.risk_score - b.risk_score,
    );
  }, [data, sortDesc]);

  const trendSeries = useMemo(() => {
    if (!data || !trendParam) return [];
    return (data.parameter_trends[trendParam] ?? []).map((point) => ({
      date: point.date.slice(5),
      mean: point.mean,
    }));
  }, [data, trendParam]);

  /* ── CSV export ────────────────────────────────────────── */
  const exportCsv = () => {
    if (!data) return;
    const rows: string[] = [];
    const push = (row: (string | number)[]) =>
      rows.push(row.map((cell) => (/[",\n]/.test(String(cell)) ? `"${String(cell).replace(/"/g, '""')}"` : String(cell))).join(","));

    push(["TerraSentinel analytics", `days=${data.period.days}`, data.period.start, data.period.end]);
    push(["data_source", data.data_source]);
    push([]);
    push(["risk_trend", "date", "score", "label"]);
    data.risk_trend.forEach((point) => push(["", point.date, point.score, point.label]));
    push([]);
    push(["category_distribution", "category", "count", "share"]);
    data.category_distribution.forEach((row) => push(["", row.category, row.count, row.share]));
    push([]);
    push(["severity_distribution", "severity", "count"]);
    data.severity_distribution.forEach((row) => push(["", row.severity, row.count]));
    push([]);
    push(["location_comparison", "location", "risk_score", "risk_label", "avg_index", "reports", "open", "trend"]);
    data.location_comparison.forEach((row) =>
      push(["", row.location_name, row.risk_score, row.risk_label, row.avg_index, row.report_count, row.open_reports, row.trend]),
    );
    push([]);
    push(["parameter_trends", "parameter", "date", "mean"]);
    for (const [parameter, points] of Object.entries(data.parameter_trends)) {
      points.forEach((point) => push(["", parameter, point.date, point.mean]));
    }

    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `terrasentinel-analytics-${data.period.days}d.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  /* ── Satellite PDF (preserved from the original Reports page) ── */
  const [title, setTitle] = useState("");
  const [includeAi, setIncludeAi] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [created, setCreated] = useState<{
    report: ReportRecord;
    summary: {
      deltas: Record<string, { mean_before: number; mean_after: number; delta: number }>;
      observations: string[];
    };
  } | null>(null);
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [pdfError, setPdfError] = useState<{ message: string; hint?: string } | null>(null);

  const loadReports = useCallback(() => {
    api
      .listReports()
      .then((payload) => setReports(payload.reports))
      .catch(() => setReports([]));
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const generate = async () => {
    setGenerating(true);
    setPdfError(null);
    try {
      const payload = await api.generateReport({
        aoi,
        before,
        after,
        indices,
        cloudMax,
        title,
        includeAi,
      });
      setCreated({ report: payload.report, summary: payload.analysis_summary });
      loadReports();
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setPdfError({
        message: apiErr?.message ?? "The report could not be generated.",
        hint: apiErr?.hint,
      });
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div>
      <PageHeader
        index="06"
        kicker="Reports & analytics"
        title="The whole dataset, exportable."
        description="Range-scoped analytics across risk, categories, severities, locations and parameters — plus the original satellite change PDF generated from live Earth-observation pixels."
        aside={
          <div className="flex flex-wrap items-center gap-2 lg:justify-end">
            <span className="mono inline-flex items-center gap-2 border border-pulse/40 bg-pulse/[0.06] px-3 py-1.5 text-[8px] text-pulse">
              {data ? `data source · ${data.data_source}` : "analytics"}
            </span>
            <button
              type="button"
              onClick={exportCsv}
              disabled={!data}
              className="btn btn-primary !py-2 !px-4 !text-[9px]"
            >
              <Table2 size={12} /> Export analytics (CSV)
            </button>
          </div>
        }
      />

      <div className="mx-auto max-w-[1560px] px-5 py-8 md:px-8">
        {/* ── Range selector ─────────────────────────────────── */}
        <div className="panel flex flex-wrap items-center gap-4 p-4">
          <p className="mono text-[9px] text-signal/70">reporting window</p>
          <div className="flex gap-1.5">
            {RANGES.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setDays(value)}
                aria-pressed={days === value}
                className={[
                  "border px-3 py-2 font-mono text-[10px] tracking-wider transition-colors",
                  days === value
                    ? "border-signal/60 bg-signal/10 text-signal"
                    : "border-mist/20 text-mist/50 hover:border-mist/40 hover:text-paper",
                ].join(" ")}
              >
                {value}d
              </button>
            ))}
          </div>
          {data && (
            <span className="mono ml-auto text-[8px] text-mist/45">
              {data.period.start} → {data.period.end} · {data.report_stats.total} reports
            </span>
          )}
        </div>

        {loading && !data && !error && (
          <div className="mt-4">
            <LoadingPanel
              title="Loading analytics"
              steps={[`aggregating the last ${days} days`, "building distributions", "comparing locations"]}
            />
          </div>
        )}

        {error && !loading && (
          <div className="mt-4">
            <ErrorPanel message={error.message} hint={error.hint} onRetry={loadAnalytics} />
          </div>
        )}

        {data && !error && (
          <div className="mt-6 space-y-6">
            {/* ── Risk trend ──────────────────────────────────── */}
            <Reveal className="panel p-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="mono text-[9px] text-signal/70">risk trend</p>
                  <p className="mt-1 text-sm text-mist/60">
                    Composite risk score per day (0–100, higher = worse), labelled by the backend.
                  </p>
                </div>
                <span className="mono text-[8px] text-mist/40">{data.risk_trend.length} points</span>
              </div>
              <div className="mt-5 h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.risk_trend} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
                    <defs>
                      <linearGradient id="analyticsRiskFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#38ddf2" stopOpacity={0.32} />
                        <stop offset="100%" stopColor="#38ddf2" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="rgba(182,184,209,0.1)" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fill: "#b6b8d1", fontSize: 9, fontFamily: "JetBrains Mono" }}
                      axisLine={{ stroke: "rgba(182,184,209,0.18)" }}
                      tickLine={false}
                      minTickGap={30}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fill: "#b6b8d1", fontSize: 9, fontFamily: "JetBrains Mono" }}
                      axisLine={false}
                      tickLine={false}
                      width={48}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "#080e1c",
                        border: "1px solid rgba(182,184,209,0.2)",
                        borderRadius: 0,
                        fontSize: 10,
                        fontFamily: "JetBrains Mono",
                        color: "#f3f0e8",
                      }}
                      formatter={(value) => [Number(value).toFixed(1), "risk"]}
                    />
                    <Area type="monotone" dataKey="score" stroke="#38ddf2" strokeWidth={1.8} fill="url(#analyticsRiskFill)" dot={false} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Reveal>

            {/* ── Distributions ───────────────────────────────── */}
            <div className="grid gap-4 lg:grid-cols-2">
              <Reveal delay={0.05} className="panel p-6">
                <p className="mono text-[9px] text-signal/70">category distribution</p>
                <div className="mt-4 h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.category_distribution}
                        dataKey="count"
                        nameKey="category"
                        innerRadius={55}
                        outerRadius={95}
                        paddingAngle={2}
                      >
                        {data.category_distribution.map((entry, index) => (
                          <Cell key={entry.category} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          background: "#080e1c",
                          border: "1px solid rgba(182,184,209,0.2)",
                          borderRadius: 0,
                          fontSize: 10,
                          fontFamily: "JetBrains Mono",
                          color: "#f3f0e8",
                        }}
                        formatter={(value, _name, item) => [
                          String(value),
                          String((item?.payload as { category?: string })?.category ?? ""),
                        ]}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
                  {data.category_distribution.map((entry, index) => (
                    <li key={entry.category} className="mono flex items-center gap-1.5 text-[8px] text-mist/60">
                      <span className="h-2 w-2" style={{ background: PIE_COLORS[index % PIE_COLORS.length] }} />
                      {entry.category.replace(/_/g, " ")} · {entry.count} ({(entry.share * 100).toFixed(0)}%)
                    </li>
                  ))}
                </ul>
              </Reveal>

              <Reveal delay={0.1} className="panel p-6">
                <p className="mono text-[9px] text-signal/70">severity distribution</p>
                <div className="mt-5 h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.severity_distribution} margin={{ top: 8, right: 12, bottom: 0, left: -22 }}>
                      <CartesianGrid stroke="rgba(182,184,209,0.1)" vertical={false} />
                      <XAxis
                        dataKey="severity"
                        tick={{ fill: "#b6b8d1", fontSize: 9, fontFamily: "JetBrains Mono" }}
                        axisLine={{ stroke: "rgba(182,184,209,0.18)" }}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fill: "#b6b8d1", fontSize: 9, fontFamily: "JetBrains Mono" }}
                        axisLine={false}
                        tickLine={false}
                        width={44}
                      />
                      <Tooltip
                        cursor={{ fill: "rgba(182,184,209,0.06)" }}
                        contentStyle={{
                          background: "#080e1c",
                          border: "1px solid rgba(182,184,209,0.2)",
                          borderRadius: 0,
                          fontSize: 10,
                          fontFamily: "JetBrains Mono",
                          color: "#f3f0e8",
                        }}
                      />
                      <Bar dataKey="count" radius={0}>
                        {data.severity_distribution.map((entry) => (
                          <Cell key={entry.severity} fill={severityColor(entry.severity)} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <p className="mono mt-3 text-[8px] text-mist/45">
                  {data.hotspots.total} hotspots tracked · {data.report_stats.open} open ·{" "}
                  {data.report_stats.in_review} in review · {data.report_stats.resolved} resolved
                </p>
              </Reveal>
            </div>

            {/* ── Location comparison ─────────────────────────── */}
            <Reveal className="panel overflow-hidden">
              <div className="flex items-center justify-between border-b border-mist/10 px-5 py-4">
                <div>
                  <p className="mono text-[9px] text-signal/70">location comparison</p>
                  <p className="mt-1 text-xs text-mist/50">Sort by risk with the header button.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSortDesc((value) => !value)}
                  className="btn btn-ghost !py-1.5 !px-3 !text-[9px]"
                  aria-label={`Sort by risk score ${sortDesc ? "ascending" : "descending"}`}
                >
                  risk {sortDesc ? "↓" : "↑"}
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left">
                  <thead>
                    <tr className="border-b border-mist/10">
                      {["location", "risk", "avg index", "reports", "open", "trend"].map((heading) => (
                        <th key={heading} className="mono px-5 py-2.5 text-[8px] font-normal text-mist/40">
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sortedLocations.map((row) => (
                      <tr key={row.location_id} className="border-b border-mist/[0.07]">
                        <td className="px-5 py-3 text-sm text-paper/90">{row.location_name}</td>
                        <td className="px-5 py-3">
                          <span className="flex items-center gap-2">
                            <span className="font-mono text-[11px] text-paper/85">{row.risk_score.toFixed(0)}</span>
                            <span
                              className="mono border px-2 py-0.5 text-[7px]"
                              style={{ color: severityColor(row.risk_label), borderColor: `${severityColor(row.risk_label)}55` }}
                            >
                              {row.risk_label}
                            </span>
                          </span>
                        </td>
                        <td className="px-5 py-3 font-mono text-[11px] text-mist/70">{row.avg_index.toFixed(1)}</td>
                        <td className="px-5 py-3 font-mono text-[11px] text-mist/70">{row.report_count}</td>
                        <td className="px-5 py-3 font-mono text-[11px] text-mist/70">{row.open_reports}</td>
                        <td className="px-5 py-3">
                          <span
                            className="mono flex items-center gap-1 text-[10px]"
                            style={{
                              color:
                                row.trend === "worsening" ? "#ff806d" : row.trend === "improving" ? "#d5f45b" : "#b6b8d1",
                            }}
                          >
                            {row.trend === "worsening" ? (
                              <TrendingUp size={11} />
                            ) : row.trend === "improving" ? (
                              <TrendingDown size={11} />
                            ) : (
                              <span>→</span>
                            )}
                            {row.trend}
                          </span>
                        </td>
                      </tr>
                    ))}
                    {sortedLocations.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-5 py-8 text-center text-sm text-mist/50">
                          No locations in this window.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Reveal>

            {/* ── Parameter trends ────────────────────────────── */}
            <Reveal className="panel p-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="mono text-[9px] text-signal/70">parameter trends</p>
                  <p className="mt-1 text-sm text-mist/60">
                    The four worst parameters the backend selected for this window.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {Object.keys(data.parameter_trends).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setTrendParam(key)}
                      aria-pressed={trendParam === key}
                      className={[
                        "border px-2.5 py-1.5 font-mono text-[9px] tracking-wider transition-colors",
                        trendParam === key
                          ? "border-pulse/60 bg-pulse/10 text-pulse"
                          : "border-mist/20 text-mist/50 hover:border-mist/40 hover:text-paper",
                      ].join(" ")}
                    >
                      {key}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-5 h-[220px]">
                {trendSeries.length === 0 ? (
                  <div className="grid h-full place-items-center">
                    <p className="mono text-[9px] text-mist/45">no parameter trend data for this window</p>
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={trendSeries} margin={{ top: 8, right: 12, bottom: 0, left: -14 }}>
                      <CartesianGrid stroke="rgba(182,184,209,0.1)" vertical={false} />
                      <XAxis
                        dataKey="date"
                        tick={{ fill: "#b6b8d1", fontSize: 9, fontFamily: "JetBrains Mono" }}
                        axisLine={{ stroke: "rgba(182,184,209,0.18)" }}
                        tickLine={false}
                        minTickGap={30}
                      />
                      <YAxis
                        tick={{ fill: "#b6b8d1", fontSize: 9, fontFamily: "JetBrains Mono" }}
                        axisLine={false}
                        tickLine={false}
                        width={54}
                      />
                      <Tooltip
                        contentStyle={{
                          background: "#080e1c",
                          border: "1px solid rgba(182,184,209,0.2)",
                          borderRadius: 0,
                          fontSize: 10,
                          fontFamily: "JetBrains Mono",
                          color: "#f3f0e8",
                        }}
                        formatter={(value) => [Number(value).toFixed(2), trendParam]}
                      />
                      <Line type="monotone" dataKey="mean" stroke="#d5f45b" strokeWidth={1.8} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>
            </Reveal>

            {/* ── Data source ─────────────────────────────────── */}
            <div className="grid gap-4 md:grid-cols-[auto_1fr] md:items-center">
              <span className="mono inline-flex w-fit items-center gap-2 border border-pulse/40 bg-pulse/[0.06] px-3 py-1.5 text-[8px] text-pulse">
                <span className="h-1 w-1 rounded-full bg-pulse" />
                {data.data_source}
              </span>
              <div>
                <p className="text-sm text-mist/70">{data.disclaimer}</p>
                <p className="mono mt-1 text-[8px] text-mist/35">
                  Sample/simulated analytics — no figure on this page is hard-coded.
                </p>
              </div>
            </div>

            <Rule />

            {/* ── Satellite change PDF ────────────────────────── */}
            <div className="grid gap-6 lg:grid-cols-[0.85fr_1.15fr]">
              <section className="space-y-5">
                <div>
                  <p className="mono text-[9px] text-signal/70">satellite change pdf</p>
                  <p className="mt-2 text-sm leading-relaxed text-mist/65">
                    Generated from live Sentinel-2 / Landsat pixels for the area currently open in
                    the <Link to="/explore" className="text-signal hover:text-pulse">explorer</Link> —
                    scene records, index deltas, change classes and data-quality caveats.
                  </p>
                </div>

                <div className="border border-mist/15 bg-deep/25 p-6">
                  <p className="mono text-[9px] text-signal/70">new report</p>

                  <label className="mono mt-5 block text-[8px] text-mist/45" htmlFor="report-title">
                    title (optional)
                  </label>
                  <input
                    id="report-title"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder={`Environmental change report — ${aoi.label}`}
                    maxLength={180}
                    className="field mt-2"
                  />

                  <dl className="mt-5 space-y-2">
                    {[
                      ["area", aoi.label],
                      ["before", `${shortDate(before.start)} → ${shortDate(before.end)}`],
                      ["after", `${shortDate(after.start)} → ${shortDate(after.end)}`],
                      ["indices", indices.map((name) => INDEX_LABEL[name]).join(", ")],
                      ["max cloud", `${cloudMax}%`],
                      ["size", `${aoi.sizeKm} km box`],
                    ].map(([label, value]) => (
                      <div key={label} className="flex items-baseline justify-between gap-4 border-b border-mist/[0.07] pb-2">
                        <dt className="mono text-[8px] text-mist/40">{label}</dt>
                        <dd className="max-w-[62%] truncate font-mono text-[10px] text-paper/80">{value}</dd>
                      </div>
                    ))}
                  </dl>

                  <label className="mt-5 flex items-start gap-3 text-xs text-mist/70">
                    <input
                      type="checkbox"
                      checked={includeAi}
                      onChange={(event) => setIncludeAi(event.target.checked)}
                      className="mt-0.5 accent-[#d5f45b]"
                    />
                    <span>Include a grounded narrative section. Disable for the numbers-only report.</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => void generate()}
                    disabled={generating}
                    className="btn btn-primary mt-6 w-full"
                  >
                    {generating ? (
                      <>
                        <Loader2 size={14} className="animate-spin" /> computing + typesetting
                      </>
                    ) : (
                      <>
                        <FileText size={14} /> generate pdf report
                      </>
                    )}
                  </button>
                  <p className="mono mt-3 text-[8px] leading-relaxed text-mist/35">
                    Generating re-reads satellite pixels for both windows, so it can take several
                    seconds.
                  </p>
                </div>

                {pdfError && <ErrorPanel message={pdfError.message} hint={pdfError.hint} onRetry={() => void generate()} />}

                {created && (
                  <div className="border border-pulse/30 bg-pulse/[0.04] p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="mono text-[8px] text-pulse">report ready</p>
                        <p className="mt-2 font-display text-lg text-paper">{created.report.title}</p>
                        <p className="mono mt-1 text-[8px] text-mist/50">
                          {created.report.date_before} → {created.report.date_after} ·{" "}
                          {bytes(created.report.size_bytes)}
                        </p>
                      </div>
                      <a
                        href={api.downloadUrl(created.report.id)}
                        className="btn btn-primary shrink-0 !py-2 !px-4 !text-[9px]"
                        download
                      >
                        <Download size={12} /> pdf
                      </a>
                    </div>
                    {created.summary?.deltas && (
                      <div className="mt-4 grid grid-cols-3 gap-3 border-t border-pulse/20 pt-3">
                        {Object.entries(created.summary.deltas).map(([name, delta]) => (
                          <div key={name}>
                            <p className="mono text-[8px] text-mist/45">{INDEX_LABEL[name] ?? name}</p>
                            <p className="font-mono text-[11px] text-paper/85">
                              {fmt(delta.mean_before, 3)} → {fmt(delta.mean_after, 3)}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {result && result.change && (
                  <div className="border border-mist/15 bg-abyss/50 p-5">
                    <p className="mono text-[9px] text-mist/50">current session summary</p>
                    <div className="mt-3 grid grid-cols-2 gap-3">
                      <Stat label="area analysed" value={km2(result.location.area_km2)} />
                      <Stat label="changed area" value={km2(result.change.stats.changed_area_km2)} />
                      <Stat label="changed share" value={pct(result.change.stats.changed_percent_of_valid, 1)} />
                      <Stat label="confidence" value={result.data_quality.confidence} />
                    </div>
                  </div>
                )}
              </section>

              <section className="border border-mist/15 bg-deep/20">
                <div className="flex items-center justify-between border-b border-mist/10 px-5 py-4">
                  <div>
                    <p className="mono text-[9px] text-signal/70">pdf archive</p>
                    <p className="mt-1 text-xs text-mist/50">Stored server-side with its scene record.</p>
                  </div>
                  <button type="button" onClick={loadReports} className="btn btn-ghost !py-1.5 !px-3 !text-[9px]">
                    <RefreshCw size={11} /> refresh
                  </button>
                </div>

                {reports.length === 0 ? (
                  <div className="grid place-items-center px-6 py-16 text-center">
                    <FileText size={22} className="text-mist/30" />
                    <p className="mt-3 text-sm text-mist/55">No reports generated yet.</p>
                  </div>
                ) : (
                  <ul className="divide-y divide-mist/10">
                    {reports.map((report) => (
                      <li key={report.id} className="flex items-start justify-between gap-4 px-5 py-4">
                        <div className="min-w-0">
                          <p className="truncate font-display text-sm text-paper">{report.title}</p>
                          <p className="mono mt-1 text-[8px] leading-relaxed text-mist/45">
                            #{report.id} · {report.location_name} · {report.date_before} → {report.date_after}
                          </p>
                          <p className="mono mt-0.5 text-[8px] text-mist/30">
                            {report.created_at ? shortDate(report.created_at) : ""} · {bytes(report.size_bytes)} ·{" "}
                            {report.indices.map((name) => INDEX_LABEL[name]).join("/")}
                          </p>
                        </div>
                        <a
                          href={api.downloadUrl(report.id)}
                          className="btn btn-ghost shrink-0 !py-1.5 !px-3 !text-[9px]"
                          download
                          aria-label={`Download report ${report.title}`}
                        >
                          <Download size={11} />
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="mono text-[8px] text-mist/40">{label}</p>
      <p className="mt-1 font-display text-lg text-paper">{value}</p>
    </div>
  );
}
