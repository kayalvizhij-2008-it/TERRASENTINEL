import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Activity, Gauge, Loader2, RefreshCw, TrendingUp } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import { ErrorPanel, LoadingPanel } from "../components/ui/State";
import { ApiError, locations as fetchLocations, riskForecast } from "../lib/api";
import { severityColor } from "../lib/risk";
import { shortDate } from "../lib/format";
import type { LocationRecord, RiskForecastResponse } from "../lib/types";

const HORIZONS = [2, 4, 6, 8];

interface ChartRow {
  date: string;
  observed?: number;
  forecast?: number;
  low?: number;
  high?: number;
}

export default function Forecast() {
  const [data, setData] = useState<RiskForecastResponse | null>(null);
  const [places, setPlaces] = useState<LocationRecord[]>([]);
  const [locationId, setLocationId] = useState<number | "">("");
  const [horizon, setHorizon] = useState(4);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; hint?: string } | null>(null);

  useEffect(() => {
    fetchLocations({ limit: 100 })
      .then((payload) => setPlaces(payload.locations))
      .catch(() => setPlaces([]));
  }, []);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    riskForecast({
      location_id: locationId === "" ? undefined : locationId,
      horizon_weeks: horizon,
    })
      .then((payload) => setData(payload))
      .catch((err: unknown) => {
        const apiErr = err instanceof ApiError ? err : null;
        setError({
          message: apiErr?.message ?? "The forecast could not be computed.",
          hint: apiErr?.hint,
        });
      })
      .finally(() => setLoading(false));
  }, [locationId, horizon]);

  useEffect(() => {
    load();
  }, [load]);

  const chartData = useMemo<ChartRow[]>(() => {
    if (!data) return [];
    const rows: ChartRow[] = data.observed.map((point) => ({
      date: point.date,
      observed: point.score,
    }));
    const lastObserved = data.observed[data.observed.length - 1];
    if (lastObserved) {
      rows[rows.length - 1] = {
        ...rows[rows.length - 1],
        forecast: lastObserved.score,
        low: lastObserved.score,
        high: lastObserved.score,
      };
    }
    for (const point of data.forecast) {
      rows.push({
        date: point.date,
        forecast: point.score,
        low: point.score_low,
        high: point.score_high,
      });
    }
    return rows;
  }, [data]);

  return (
    <div>
      <PageHeader
        index="13"
        kicker="Predictive risk engine"
        title="See where the trend is heading."
        description="Weekly mean risk scores from stored readings are fitted with a straight-line trend and projected forward with an interval. Observed and projected values are drawn differently and labelled separately."
        aside={
          <div className="inline-flex items-center gap-2 border border-mist/15 bg-deep/30 px-4 py-3">
            <TrendingUp size={14} className="text-pulse" />
            <span className="mono text-[8px] text-mist/60">forecast · not an observation</span>
          </div>
        }
      />

      <div className="mx-auto max-w-[1560px] space-y-6 px-5 py-8 md:px-8">
        <div className="flex flex-wrap items-end gap-4 border border-mist/15 bg-deep/25 p-5">
          <label className="block min-w-[240px] flex-1">
            <span className="mono block text-[8px] text-mist/45">scope</span>
            <select
              value={locationId}
              onChange={(event) => setLocationId(event.target.value === "" ? "" : Number(event.target.value))}
              className="field mt-2"
            >
              <option value="">All monitoring locations</option>
              {places.map((place) => (
                <option key={place.id} value={place.id}>
                  {place.name}
                </option>
              ))}
            </select>
          </label>
          <div>
            <span className="mono block text-[8px] text-mist/45">horizon</span>
            <div className="mt-2 flex gap-2">
              {HORIZONS.map((weeks) => (
                <button
                  key={weeks}
                  type="button"
                  onClick={() => setHorizon(weeks)}
                  className={[
                    "border px-3 py-2 text-xs transition-colors",
                    horizon === weeks
                      ? "border-signal bg-signal/10 text-paper"
                      : "border-mist/20 text-mist/60 hover:border-signal/40 hover:text-paper",
                  ].join(" ")}
                >
                  {weeks}w
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="btn btn-ghost !py-2.5 !px-4 !text-[10px]"
          >
            <RefreshCw size={12} className={loading ? "animate-spin" : ""} /> recompute
          </button>
        </div>

        {error && <ErrorPanel message={error.message} hint={error.hint} onRetry={load} />}

        {loading && !data && (
          <LoadingPanel
            title="Fitting the risk trend"
            steps={["loading stored readings", "building weekly mean risk scores", "fitting trend and interval"]}
          />
        )}

        {data && !loading && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Metric
                label="latest observed"
                value={data.latest_observed ? `${data.latest_observed.score}` : "—"}
                sub={data.latest_observed ? `${data.latest_observed.label} · ${shortDate(data.latest_observed.date)}` : "no data"}
                tone={severityColor(data.latest_observed?.label)}
              />
              <Metric
                label="projected end"
                value={data.projected_end ? `${data.projected_end.score}` : "—"}
                sub={
                  data.projected_end
                    ? `${data.projected_end.label} · ${shortDate(data.projected_end.date)}`
                    : "no projection"
                }
                tone={severityColor(data.projected_end?.label ?? "moderate")}
              />
              <Metric
                label="trend"
                value={data.trend.direction}
                sub={`${data.trend.slope_per_week >= 0 ? "+" : ""}${data.trend.slope_per_week} pts / week`}
                tone={data.trend.direction === "rising" ? "var(--color-alert)" : data.trend.direction === "falling" ? "var(--color-pulse)" : "var(--color-mist)"}
              />
              <Metric
                label="confidence"
                value={`${Math.round(data.confidence.score * 100)}%`}
                sub={data.confidence.level}
                tone="var(--color-signal)"
              />
            </div>

            {data.crossing && (
              <div className="border border-alert/40 bg-alert/[0.06] px-5 py-4 text-sm text-paper">
                <span className="mono mr-2 text-[8px] text-alert">projected band change</span>
                {data.crossing.description}
              </div>
            )}

            <div className="border border-mist/15 bg-deep/20 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="mono text-[9px] text-signal/70">risk score · weekly · observed vs forecast</p>
                <div className="flex flex-wrap gap-4 text-[10px] text-mist/60">
                  <span className="flex items-center gap-2">
                    <span className="h-[2px] w-6 bg-pulse" /> observed
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="h-[2px] w-6 border-t-2 border-dashed border-signal" /> forecast
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="h-[2px] w-6 border-t border-dashed border-mist/50" /> 80% band
                  </span>
                </div>
              </div>
              <div className="mt-5 h-[340px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartData} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
                    <CartesianGrid stroke="rgba(120,150,106,0.12)" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(value: string) => value.slice(5)}
                      tick={{ fill: "#78966A", fontSize: 10 }}
                      stroke="rgba(120,150,106,0.25)"
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fill: "#78966A", fontSize: 10 }}
                      stroke="rgba(120,150,106,0.25)"
                    />
                    <Tooltip
                      contentStyle={{
                        background: "#101B17",
                        border: "1px solid rgba(120,150,106,0.3)",
                        fontSize: 12,
                        color: "#F1F0E7",
                      }}
                      labelFormatter={(value) => shortDate(String(value))}
                    />
                    <Line
                      type="monotone"
                      dataKey="observed"
                      name="observed"
                      stroke="#B9D66B"
                      strokeWidth={2.5}
                      dot={{ r: 3, fill: "#B9D66B", strokeWidth: 0 }}
                      connectNulls={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="high"
                      name="band high"
                      stroke="rgba(120,150,106,0.45)"
                      strokeDasharray="3 4"
                      strokeWidth={1}
                      dot={false}
                      connectNulls
                    />
                    <Line
                      type="monotone"
                      dataKey="low"
                      name="band low"
                      stroke="rgba(120,150,106,0.45)"
                      strokeDasharray="3 4"
                      strokeWidth={1}
                      dot={false}
                      connectNulls
                    />
                    <Line
                      type="monotone"
                      dataKey="forecast"
                      name="forecast"
                      stroke="#56BDAA"
                      strokeWidth={2.5}
                      strokeDasharray="6 4"
                      dot={{ r: 3, fill: "#56BDAA", strokeWidth: 0 }}
                      connectNulls={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
              <section className="border border-mist/15 bg-deep/20 p-6">
                <div className="flex items-center gap-2">
                  <Gauge size={14} className="text-signal" />
                  <p className="mono text-[9px]">confidence and method</p>
                </div>
                <div className="mt-4 flex items-center gap-3">
                  <span className="h-2 flex-1 bg-mist/10">
                    <span
                      className="block h-full bg-signal"
                      style={{ width: `${Math.round(data.confidence.score * 100)}%` }}
                    />
                  </span>
                  <span className="mono text-[10px] text-signal">
                    {data.confidence.level} · {(data.confidence.score * 100).toFixed(0)}%
                  </span>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-mist/65">{data.confidence.rationale}</p>
                <dl className="mt-5 space-y-2 text-sm">
                  <Row label="model" value={data.method.model} />
                  <Row label="interval" value={data.method.interval} />
                  <Row label="risk scale" value={data.method.risk_scale} />
                  <Row label="weeks used" value={String(data.trend.n_weeks)} />
                  <Row label="R-squared" value={data.trend.r_squared === null ? "—" : data.trend.r_squared.toFixed(2)} />
                  <Row label="scope" value={`${data.scope.location_name} · ${data.scope.readings_used} readings`} />
                </dl>
              </section>

              <section className="border border-mist/15 bg-abyss/50 p-6">
                <div className="flex items-center gap-2">
                  <Activity size={14} className="text-pulse" />
                  <p className="mono text-[9px] text-pulse/80">what this forecast cannot do</p>
                </div>
                <ul className="mt-4 space-y-3">
                  {data.limitations.map((item) => (
                    <li key={item} className="flex gap-3 text-sm leading-relaxed text-mist/65">
                      <span className="text-alert">—</span>
                      {item}
                    </li>
                  ))}
                </ul>
                <p className="mono mt-5 border-t border-mist/10 pt-4 text-[8px] leading-relaxed text-mist/40">
                  {data.disclaimer}
                </p>
              </section>
            </div>

            <div className="flex flex-wrap gap-4 text-sm">
              <Link to="/early-warning" className="text-signal transition-colors hover:text-pulse">
                See early warnings derived from this data →
              </Link>
              <Link to="/copilot" className="text-signal transition-colors hover:text-pulse">
                Ask the copilot about the forecast →
              </Link>
            </div>
          </>
        )}
        {loading && data && (
          <p className="mono flex items-center gap-2 text-[9px] text-mist/45">
            <Loader2 size={11} className="animate-spin" /> recomputing
          </p>
        )}
      </div>
    </div>
  );
}

function Metric({ label, value, sub, tone }: { label: string; value: string; sub: string; tone: string }) {
  return (
    <div className="border border-mist/15 bg-deep/25 p-5">
      <p className="mono text-[8px] text-mist/45">{label}</p>
      <p className="mt-2 font-display text-3xl capitalize text-paper">{value}</p>
      <p className="mono mt-2 text-[9px]" style={{ color: tone }}>
        {sub}
      </p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-mist/10 pb-2">
      <dt className="mono text-[8px] text-mist/45">{label}</dt>
      <dd className="max-w-[70%] text-right text-xs text-paper/85">{value}</dd>
    </div>
  );
}
