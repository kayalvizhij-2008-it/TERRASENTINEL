import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  Droplets,
  Flame,
  MapPin,
  Radio,
  Users,
} from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import { ErrorPanel, LoadingPanel } from "../components/ui/State";
import { Reveal, Rule } from "../components/ui/TextReveal";
import { ApiError, dashboard, locations } from "../lib/api";
import { severityColor, trendArrow } from "../lib/risk";
import { shortDate, signed } from "../lib/format";
import type { DashboardPayload, LocationRecord } from "../lib/types";

const STEPS = [
  "reading environmental index aggregates",
  "collecting hotspot + community report counts",
  "assembling risk trend and alert feed",
];

export default function Dashboard() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [places, setPlaces] = useState<LocationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; hint?: string } | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    Promise.all([dashboard(), locations({ limit: 100 })])
      .then(([payload, locationPayload]) => {
        setData(payload);
        setPlaces(locationPayload.locations);
      })
      .catch((err: unknown) => {
        const apiErr = err instanceof ApiError ? err : null;
        setError({
          message: apiErr?.message ?? "Dashboard data could not be loaded.",
          hint: apiErr?.hint,
        });
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const overall = data?.overall;
  const hotspots = data?.hotspots;
  const reports = data?.reports;
  const water = data?.water_quality;

  return (
    <div>
      <PageHeader
        index="01"
        kicker="Environmental intelligence"
        title="The state of the network, right now."
        description="One strip for overall risk, then the evidence behind it: water-quality readings, pollution hotspots, community reports, alerts and the trend that connects them."
        aside={
          <div className="inline-flex items-center gap-2 border border-mist/15 bg-deep/30 px-4 py-3">
            <Radio size={14} className="text-pulse" />
            <span className="mono text-[8px] text-mist/60">
              {data ? `dataset · ${data.data_source}` : "connecting to dataset"}
            </span>
          </div>
        }
      />

      <div className="mx-auto max-w-[1560px] px-5 py-8 md:px-8">
        {loading && !data && <LoadingPanel title="Loading environmental dashboard" steps={STEPS} />}

        {error && !loading && (
          <ErrorPanel message={error.message} hint={error.hint} onRetry={load} />
        )}

        {data && (
          <div className="space-y-6">
            {/* ── Hero risk strip ─────────────────────────────── */}
            <Reveal className="panel p-6 md:p-8">
              <div className="grid gap-8 md:grid-cols-[auto_1fr] md:items-center">
                <RiskRing score={overall?.risk_score ?? 0} />
                <div>
                  <div className="flex flex-wrap items-center gap-3">
                    <span
                      className="mono border px-3 py-1.5 text-[9px]"
                      style={{
                        color: severityColor(overall?.risk_label),
                        borderColor: `${severityColor(overall?.risk_label)}55`,
                      }}
                    >
                      {overall?.risk_label} risk
                    </span>
                    <span className="mono text-[9px] text-mist/55">
                      trend: {overall?.trend} {trendArrow(overall?.trend)}
                    </span>
                    <span className="mono text-[9px] text-mist/55">
                      vs previous period: {signed(overall?.change_vs_previous, 1)}
                    </span>
                  </div>
                  <h2 className="display mt-4 text-[clamp(1.6rem,3.4vw,2.6rem)] text-paper">
                    Overall environmental risk
                  </h2>
                  <p className="mt-3 max-w-2xl text-sm leading-relaxed text-mist/65">
                    Composite score across {water?.locations_assessed ?? 0} assessed locations,
                    {hotspots?.total ?? 0} tracked hotspots and {reports?.total ?? 0} community
                    reports. Generated {shortDate(data.generated_at)}.
                  </p>

                  <div className="mt-5 flex flex-wrap gap-2">
                    <Link to="/map" className="btn btn-primary !py-2 !px-4 !text-[9px]">
                      <MapPin size={12} /> open map
                    </Link>
                    <Link to="/water-quality" className="btn btn-ghost !py-2 !px-4 !text-[9px]">
                      <Droplets size={12} /> water quality
                    </Link>
                    <Link to="/intelligence" className="btn btn-ghost !py-2 !px-4 !text-[9px]">
                      <Radio size={12} /> run AI analysis
                    </Link>
                    <Link to="/community" className="btn btn-ghost !py-2 !px-4 !text-[9px]">
                      <Users size={12} /> community reports
                    </Link>
                  </div>
                </div>
              </div>
            </Reveal>

            {/* ── KPI cards ───────────────────────────────────── */}
            <div className="grid gap-4 lg:grid-cols-3">
              <Reveal delay={0.05} className="panel p-6">
                <div className="flex items-center justify-between">
                  <p className="mono text-[9px] text-signal/70">water quality</p>
                  <Droplets size={14} className="text-signal/60" />
                </div>
                <div className="mt-4 flex items-end gap-3">
                  <p className="display text-5xl text-paper">{water?.avg_index ?? "—"}</p>
                  <span
                    className="mb-2 font-display text-3xl"
                    style={{ color: severityColor(water?.grade === "A" || water?.grade === "B" ? "low" : water?.grade === "C" ? "moderate" : "high") }}
                  >
                    {water?.grade ?? "—"}
                  </span>
                </div>
                <p className="mono mt-3 text-[8px] leading-relaxed text-mist/45">
                  average index 0–100 · grade letter · {water?.locations_assessed ?? 0} locations
                  assessed
                </p>
                <p className="mono mt-2 text-[8px] text-mist/35">
                  {water?.parameters_out_of_range?.length ?? 0} parameters out of range
                </p>
              </Reveal>

              <Reveal delay={0.1} className="panel p-6">
                <div className="flex items-center justify-between">
                  <p className="mono text-[9px] text-signal/70">pollution hotspots</p>
                  <Flame size={14} className="text-alert/70" />
                </div>
                <p className="display mt-4 text-5xl text-paper">{hotspots?.total ?? "—"}</p>
                <div className="mt-4 space-y-2">
                  {(["critical", "high", "moderate", "low"] as const).map((level) => {
                    const count = hotspots?.by_severity?.[level] ?? 0;
                    const share = hotspots?.total ? (count / hotspots.total) * 100 : 0;
                    return (
                      <div key={level} className="flex items-center gap-3">
                        <span className="mono w-16 shrink-0 text-[8px] text-mist/50">{level}</span>
                        <span className="h-1.5 flex-1 bg-mist/10">
                          <motion.span
                            className="block h-full"
                            style={{ background: severityColor(level) }}
                            initial={{ width: 0 }}
                            whileInView={{ width: `${share}%` }}
                            viewport={{ once: true }}
                            transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                          />
                        </span>
                        <span className="w-6 text-right font-mono text-[10px] text-paper/85">{count}</span>
                      </div>
                    );
                  })}
                </div>
                <p className="mono mt-3 text-[8px] text-mist/35">
                  {hotspots?.new_last_7_days ?? 0} new · {hotspots?.emerging ?? 0} emerging
                </p>
              </Reveal>

              <Reveal delay={0.15} className="panel p-6">
                <div className="flex items-center justify-between">
                  <p className="mono text-[9px] text-signal/70">community reports</p>
                  <Users size={14} className="text-pulse/70" />
                </div>
                <p className="display mt-4 text-5xl text-paper">{reports?.total ?? "—"}</p>
                <div className="mt-4 grid grid-cols-3 gap-2">
                  {([
                    ["open", reports?.open ?? 0],
                    ["in review", reports?.in_review ?? 0],
                    ["resolved", reports?.resolved ?? 0],
                  ] as const).map(([label, count]) => (
                    <div key={label} className="border border-mist/10 bg-abyss/40 px-2 py-3 text-center">
                      <p className="font-display text-xl text-paper">{count}</p>
                      <p className="mono mt-1 text-[7px] text-mist/45">{label}</p>
                    </div>
                  ))}
                </div>
                <Link to="/community" className="mono mt-4 inline-flex items-center gap-1 text-[8px] text-signal hover:text-pulse">
                  open the report desk <ArrowRight size={10} />
                </Link>
              </Reveal>
            </div>

            {/* ── Risk trend ──────────────────────────────────── */}
            <Reveal delay={0.05} className="panel p-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="mono text-[9px] text-signal/70">risk trend</p>
                  <p className="mt-1 text-sm text-mist/60">
                    Composite risk score over the reporting window (0–100, higher = worse).
                  </p>
                </div>
                <span className="mono text-[8px] text-mist/40">{data.risk_trend.length} points</span>
              </div>
              <div className="mt-5 h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.risk_trend} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
                    <defs>
                      <linearGradient id="riskFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#38ddf2" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="#38ddf2" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="rgba(182,184,209,0.1)" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fill: "#b6b8d1", fontSize: 9, fontFamily: "JetBrains Mono" }}
                      axisLine={{ stroke: "rgba(182,184,209,0.18)" }}
                      tickLine={false}
                      minTickGap={28}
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
                      formatter={(value) => [Number(value).toFixed(1), "risk score"]}
                    />
                    <Area
                      type="monotone"
                      dataKey="score"
                      stroke="#38ddf2"
                      strokeWidth={1.8}
                      fill="url(#riskFill)"
                      dot={false}
                      activeDot={{ r: 4, fill: "#38ddf2" }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Reveal>

            {/* ── Out of range + locations ────────────────────── */}
            <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
              <Reveal delay={0.05} className="panel overflow-hidden">
                <div className="border-b border-mist/10 px-5 py-4">
                  <p className="mono text-[9px] text-alert/80">parameters out of range</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-left">
                    <thead>
                      <tr className="border-b border-mist/10">
                        {["parameter", "location", "value", "threshold", "severity"].map((heading) => (
                          <th key={heading} className="mono px-5 py-2.5 text-[8px] font-normal text-mist/40">
                            {heading}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {water?.parameters_out_of_range?.length ? (
                        water.parameters_out_of_range.map((row, index) => (
                          <tr key={`${row.parameter}-${row.location}-${index}`} className="border-b border-mist/[0.07]">
                            <td className="px-5 py-3 font-mono text-[11px] text-paper/90">{row.parameter}</td>
                            <td className="px-5 py-3 text-xs text-mist/70">{row.location}</td>
                            <td className="px-5 py-3 font-mono text-[11px] text-paper/85">{row.value}</td>
                            <td className="px-5 py-3 font-mono text-[11px] text-mist/60">{row.threshold}</td>
                            <td className="px-5 py-3">
                              <span
                                className="mono border px-2 py-1 text-[7px]"
                                style={{ color: severityColor(row.severity), borderColor: `${severityColor(row.severity)}55` }}
                              >
                                {row.severity}
                              </span>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className="px-5 py-8 text-center text-sm text-mist/50">
                            No parameters outside their reference thresholds.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </Reveal>

              <Reveal delay={0.1} className="panel overflow-hidden">
                <div className="flex items-center justify-between border-b border-mist/10 px-5 py-4">
                  <p className="mono text-[9px] text-signal/70">locations at risk</p>
                  <Link to="/map" className="mono text-[8px] text-signal hover:text-pulse">
                    map view
                  </Link>
                </div>
                {places.length === 0 ? (
                  <p className="px-5 py-8 text-center text-sm text-mist/50">No locations returned.</p>
                ) : (
                  <ul className="divide-y divide-mist/[0.07]">
                    {[...places]
                      .sort((a, b) => b.risk_score - a.risk_score)
                      .slice(0, 6)
                      .map((place) => (
                        <li key={place.id} className="flex items-center justify-between gap-3 px-5 py-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm text-paper/90">{place.name}</p>
                            <p className="mono mt-0.5 text-[8px] text-mist/45">
                              {place.type} · {place.parameters_out_of_range} params out of range
                            </p>
                          </div>
                          <span
                            className="mono shrink-0 border px-2 py-1 text-[7px]"
                            style={{ color: severityColor(place.risk_label), borderColor: `${severityColor(place.risk_label)}55` }}
                          >
                            {place.risk_score.toFixed(0)}
                          </span>
                        </li>
                      ))}
                  </ul>
                )}
              </Reveal>
            </div>

            {/* ── Feed: alerts + insights + recent reports ────── */}
            <div className="grid gap-4 lg:grid-cols-3">
              <Reveal delay={0.05} className="panel overflow-hidden">
                <div className="border-b border-mist/10 px-5 py-4">
                  <p className="mono text-[9px] text-alert/80">alerts</p>
                </div>
                <ul className="divide-y divide-mist/[0.07]">
                  {data.alerts.length === 0 && (
                    <li className="px-5 py-6 text-sm text-mist/50">No active alerts.</li>
                  )}
                  {data.alerts.slice(0, 5).map((alert) => (
                    <li key={alert.id} className="px-5 py-4">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-sm text-paper/90">{alert.title}</p>
                        <span
                          className="mono shrink-0 border px-2 py-1 text-[7px]"
                          style={{ color: severityColor(alert.severity), borderColor: `${severityColor(alert.severity)}55` }}
                        >
                          {alert.severity}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-mist/60">{alert.detail}</p>
                      <p className="mono mt-2 text-[8px] text-mist/35">
                        {alert.location_name ?? "network"} · {shortDate(alert.created_at)}
                      </p>
                    </li>
                  ))}
                </ul>
              </Reveal>

              <Reveal delay={0.1} className="panel overflow-hidden">
                <div className="border-b border-mist/10 px-5 py-4">
                  <p className="mono text-[9px] text-pulse/80">insights</p>
                </div>
                <ul className="divide-y divide-mist/[0.07]">
                  {data.insights.length === 0 && (
                    <li className="px-5 py-6 text-sm text-mist/50">No insights generated.</li>
                  )}
                  {data.insights.slice(0, 5).map((insight, index) => (
                    <li key={`${insight.title}-${index}`} className="px-5 py-4">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-sm text-paper/90">{insight.title}</p>
                        <span
                          className="mono shrink-0 border px-2 py-1 text-[7px]"
                          style={{ color: severityColor(insight.severity), borderColor: `${severityColor(insight.severity)}55` }}
                        >
                          {insight.severity}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-mist/60">{insight.detail}</p>
                      <p className="mono mt-2 text-[8px] text-mist/35">factor · {insight.factor}</p>
                    </li>
                  ))}
                </ul>
              </Reveal>

              <Reveal delay={0.15} className="panel overflow-hidden">
                <div className="flex items-center justify-between border-b border-mist/10 px-5 py-4">
                  <p className="mono text-[9px] text-signal/70">recent reports</p>
                  <Link to="/community" className="mono text-[8px] text-signal hover:text-pulse">
                    all reports
                  </Link>
                </div>
                <ul className="divide-y divide-mist/[0.07]">
                  {reports?.recent?.length === 0 && (
                    <li className="px-5 py-6 text-sm text-mist/50">No community reports yet.</li>
                  )}
                  {reports?.recent?.map((report) => (
                    <li key={report.id} className="px-5 py-4">
                      <div className="flex items-start justify-between gap-3">
                        <p className="truncate text-sm text-paper/90">{report.location_name}</p>
                        <span
                          className="mono shrink-0 border px-2 py-1 text-[7px]"
                          style={{ color: severityColor(report.severity), borderColor: `${severityColor(report.severity)}55` }}
                        >
                          {report.severity}
                        </span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-mist/60">
                        {report.description}
                      </p>
                      <p className="mono mt-2 text-[8px] text-mist/35">
                        {report.status} · {shortDate(report.created_at)}
                      </p>
                    </li>
                  ))}
                </ul>
              </Reveal>
            </div>

            {/* ── Data source + CTAs ──────────────────────────── */}
            <Rule />
            <div className="grid gap-6 md:grid-cols-[1fr_auto] md:items-center">
              <div>
                <span className="mono inline-flex items-center gap-2 border border-pulse/40 bg-pulse/[0.06] px-3 py-1.5 text-[8px] text-pulse">
                  <span className="h-1 w-1 rounded-full bg-pulse" />
                  data source · {data.data_source}
                </span>
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-mist/60">{data.disclaimer}</p>
                <p className="mono mt-2 text-[8px] leading-relaxed text-mist/35">
                  Sample/simulated data — not laboratory measurements. No figure on this page is
                  hard-coded; every value comes from the API payload above.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 md:justify-end">
                <Link to="/map" className="btn btn-primary !py-2.5 !px-5 !text-[10px]">
                  Geographic risk map <ArrowRight size={12} />
                </Link>
                <Link to="/water-quality" className="btn btn-ghost !py-2.5 !px-5 !text-[10px]">
                  Water quality
                </Link>
                <Link to="/intelligence" className="btn btn-ghost !py-2.5 !px-5 !text-[10px]">
                  Intelligence
                </Link>
                <Link to="/community" className="btn btn-ghost !py-2.5 !px-5 !text-[10px]">
                  Community
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function RiskRing({ score }: { score: number }) {
  const reduce = useReducedMotion();
  const radius = 74;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  return (
    <div className="relative mx-auto h-[190px] w-[190px] md:mx-0">
      <svg viewBox="0 0 190 190" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="95" cy="95" r={radius} fill="none" stroke="rgba(182,184,209,0.12)" strokeWidth="10" />
        <motion.circle
          cx="95"
          cy="95"
          r={radius}
          fill="none"
          stroke={severityColor(clamped >= 75 ? "critical" : clamped >= 55 ? "high" : clamped >= 35 ? "moderate" : "low")}
          strokeWidth="10"
          strokeLinecap="butt"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: reduce ? circumference * (1 - clamped / 100) : circumference }}
          animate={{ strokeDashoffset: circumference * (1 - clamped / 100) }}
          transition={{ duration: 1.3, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <p className="display text-5xl text-paper">{clamped.toFixed(0)}</p>
          <p className="mono mt-1 text-[8px] text-mist/50">risk / 100</p>
        </div>
      </div>
    </div>
  );
}
