import { useCallback, useEffect, useMemo, useState } from "react";
import { Info, Loader2, TrendingDown, TrendingUp } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import { EmptyPanel, ErrorPanel, LoadingPanel } from "../components/ui/State";
import { Reveal, Rule } from "../components/ui/TextReveal";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ApiError, locations, waterQuality } from "../lib/api";
import { thresholdStatus, trendArrow, WATER_PARAMETERS } from "../lib/risk";
import type { LocationRecord, WaterQualityResponse } from "../lib/types";

const RANGES = [7, 30, 90, 180];
const SERIES_COLORS = ["#38ddf2", "#d5f45b", "#ffb454", "#b6b8d1", "#ff806d", "#7ee0c3"];

const STATUS_TONE: Record<string, string> = {
  ok: "#d5f45b",
  warn: "#ffb454",
  critical: "#ff806d",
};

export default function WaterQuality() {
  const [data, setData] = useState<WaterQualityResponse | null>(null);
  const [places, setPlaces] = useState<LocationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; hint?: string } | null>(null);

  const [days, setDays] = useState(30);
  const [locationId, setLocationId] = useState<number | "">("");
  const [parameter, setParameter] = useState("ph");

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    Promise.all([
      waterQuality({ days, location_id: locationId === "" ? undefined : locationId, parameter }),
      locations({ limit: 100 }),
    ])
      .then(([payload, locationPayload]) => {
        setData(payload);
        setPlaces(locationPayload.locations);
      })
      .catch((err: unknown) => {
        const apiErr = err instanceof ApiError ? err : null;
        setError({
          message: apiErr?.message ?? "Water-quality readings could not be loaded.",
          hint: apiErr?.hint,
        });
      })
      .finally(() => setLoading(false));
  }, [days, locationId, parameter]);

  useEffect(() => {
    load();
  }, [load]);

  const definitions = data?.parameter_definitions ?? {};
  const thresholds = data?.thresholds ?? {};
  const summary = data?.summary?.by_parameter ?? {};

  const chartRows = useMemo(() => {
    if (!data) return [];
    return data.readings
      .filter((reading) => {
        const value = reading[parameter as keyof typeof reading];
        return typeof value === "number";
      })
      .map((reading) => ({
        date: reading.recorded_at.slice(5, 16).replace("T", " "),
        location: reading.location_name,
        value: reading[parameter as keyof typeof reading] as number,
      }));
  }, [data, parameter]);

  const series = useMemo(() => {
    const groups = new Map<string, { date: string; value: number }[]>();
    for (const row of chartRows) {
      const list = groups.get(row.location) ?? [];
      list.push({ date: row.date, value: row.value });
      groups.set(row.location, list);
    }
    return [...groups.entries()].slice(0, 6).map(([name, points]) => ({ name, points }));
  }, [chartRows]);

  const chartData = useMemo(() => {
    type Row = { date: string } & Record<string, number | string>;
    const merged: Row[] = [];
    const index = new Map<string, number>();
    for (const item of series) {
      for (const point of item.points) {
        let row = index.get(point.date);
        if (row === undefined) {
          row = merged.length;
          index.set(point.date, row);
          merged.push({ date: point.date });
        }
        merged[row][item.name] = point.value;
      }
    }
    return merged.sort((a, b) => a.date.localeCompare(b.date));
  }, [series]);

  const activeThreshold = thresholds[parameter];
  const sparkline = useCallback(
    (key: string) => {
      if (!data) return [];
      return data.readings
        .map((reading) => reading[key as keyof typeof reading])
        .filter((value): value is number => typeof value === "number")
        .slice(-24);
    },
    [data],
  );

  return (
    <div>
      <PageHeader
        index="03"
        kicker="Water quality"
        title="Nine parameters, one honest ledger."
        description="Latest readings per parameter against configurable reference thresholds, with trends, breaches and anomalies computed from the same synthetic monitoring dataset the API serves."
        aside={
          <div className="inline-flex items-center gap-2 border border-alert/40 bg-alert/[0.07] px-4 py-3">
            <Info size={14} className="text-alert" />
            <span className="mono text-[8px] text-mist/60">sample readings · not lab measurements</span>
          </div>
        }
      />

      <div className="mx-auto max-w-[1560px] px-5 py-8 md:px-8">
        {/* ── Controls ───────────────────────────────────────── */}
        <div className="panel flex flex-wrap items-end gap-5 p-4">
          <label className="flex flex-col gap-1.5">
            <span className="mono text-[8px] text-mist/45">location</span>
            <select
              value={locationId}
              onChange={(event) => setLocationId(event.target.value === "" ? "" : Number(event.target.value))}
              className="field !w-auto !py-2 !text-xs"
            >
              <option value="">all locations</option>
              {places.map((place) => (
                <option key={place.id} value={place.id}>
                  {place.name}
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-col gap-1.5">
            <span className="mono text-[8px] text-mist/45">time range</span>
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
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="mono text-[8px] text-mist/45">parameter</span>
            <select
              value={parameter}
              onChange={(event) => setParameter(event.target.value)}
              className="field !w-auto !py-2 !text-xs"
            >
              {WATER_PARAMETERS.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          {loading && (
            <span className="mono flex items-center gap-2 pb-2 text-[8px] text-mist/50">
              <Loader2 size={11} className="animate-spin" /> loading readings
            </span>
          )}
        </div>

        {error && !loading && <div className="mt-4"><ErrorPanel message={error.message} hint={error.hint} onRetry={load} /></div>}

        {loading && !data && !error && (
          <div className="mt-4">
            <LoadingPanel
              title="Loading water-quality readings"
              steps={[`querying the last ${days} days`, "matching reference thresholds", "summarising parameter trends"]}
            />
          </div>
        )}

        {data && !error && (
          <div className="mt-6 space-y-6">
            {/* ── Parameter cards ────────────────────────────── */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3">
              {WATER_PARAMETERS.map((item) => {
                const stats = summary[item.key];
                const threshold = thresholds[item.key];
                const status = thresholdStatus(
                  stats?.latest,
                  threshold?.warn,
                  threshold?.critical,
                  threshold?.direction ?? "above",
                );
                const values = sparkline(item.key);
                return (
                  <Reveal key={item.key} delay={0.03} className="panel p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-display text-sm text-paper">{item.label}</p>
                        <p className="mono mt-0.5 text-[8px] text-mist/45">
                          {item.key} · {definitions[item.key]?.unit ?? item.unit}
                        </p>
                      </div>
                      <span
                        className="mono border px-2 py-1 text-[7px]"
                        style={{ color: STATUS_TONE[status], borderColor: `${STATUS_TONE[status]}66` }}
                      >
                        {status}
                      </span>
                    </div>
                    <div className="mt-3 flex items-end justify-between gap-3">
                      <div>
                        <p className="display text-3xl text-paper">
                          {stats?.latest !== undefined ? stats.latest.toFixed(2) : "—"}
                        </p>
                        <p className="mono mt-1 text-[8px] text-mist/45">
                          {threshold
                            ? `ref ${threshold.warn} – ${threshold.critical} (${threshold.direction})`
                            : "no reference threshold"}
                        </p>
                      </div>
                      <Sparkline values={values} tone={STATUS_TONE[status]} />
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-mist/[0.07] pt-2">
                      <span className="mono text-[8px] text-mist/45">
                        min {stats ? stats.min.toFixed(2) : "—"} · max {stats ? stats.max.toFixed(2) : "—"}
                      </span>
                      <span className="mono text-[8px]" style={{ color: STATUS_TONE[status] }}>
                        {trendArrow(stats?.trend)} {stats?.trend ?? "—"}
                      </span>
                    </div>
                  </Reveal>
                );
              })}
            </div>

            {/* ── Main chart ─────────────────────────────────── */}
            <Reveal className="panel p-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="mono text-[9px] text-signal/70">
                    {definitions[parameter]?.label ?? parameter} over time
                  </p>
                  <p className="mt-1 text-sm text-mist/60">
                    {series.length > 1
                      ? `Multi-series: one line per location (${series.length} shown).`
                      : "One series for the current selection."}{" "}
                    Reference lines mark the warn and critical thresholds.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  {series.map((item, index) => (
                    <span key={item.name} className="mono flex items-center gap-1.5 text-[8px] text-mist/60">
                      <span className="h-1.5 w-4" style={{ background: SERIES_COLORS[index % SERIES_COLORS.length] }} />
                      {item.name}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-5 h-[300px]">
                {chartData.length === 0 ? (
                  <div className="grid h-full place-items-center">
                    <p className="mono text-[9px] text-mist/45">
                      no readings for this parameter in the selected window
                    </p>
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData} margin={{ top: 8, right: 16, bottom: 0, left: -14 }}>
                      <CartesianGrid stroke="rgba(182,184,209,0.1)" vertical={false} />
                      <XAxis
                        dataKey="date"
                        tick={{ fill: "#b6b8d1", fontSize: 9, fontFamily: "JetBrains Mono" }}
                        axisLine={{ stroke: "rgba(182,184,209,0.18)" }}
                        tickLine={false}
                        minTickGap={34}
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
                        formatter={(value) => [Number(value).toFixed(2), definitions[parameter]?.unit ?? parameter]}
                      />
                      {activeThreshold && (
                        <>
                          <ReferenceLine
                            y={activeThreshold.warn}
                            stroke="#ffb454"
                            strokeDasharray="5 4"
                            label={{
                              value: `warn ${activeThreshold.warn}`,
                              fill: "#ffb454",
                              fontSize: 9,
                              position: "insideTopRight",
                            }}
                          />
                          <ReferenceLine
                            y={activeThreshold.critical}
                            stroke="#ff806d"
                            strokeDasharray="5 4"
                            label={{
                              value: `critical ${activeThreshold.critical}`,
                              fill: "#ff806d",
                              fontSize: 9,
                              position: "insideBottomRight",
                            }}
                          />
                        </>
                      )}
                      {series.map((item, index) => (
                        <Line
                          key={item.name}
                          type="monotone"
                          dataKey={item.name}
                          stroke={SERIES_COLORS[index % SERIES_COLORS.length]}
                          strokeWidth={1.8}
                          dot={false}
                          activeDot={{ r: 4 }}
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>

              <p className="mono mt-4 text-[8px] leading-relaxed text-mist/40">
                Reference thresholds shown here are configurable API values, not regulatory limits.
                Chart lines are a visual reference only — nothing is saved from this view.
              </p>
            </Reveal>

            {/* ── Summary table ──────────────────────────────── */}
            <Reveal className="panel overflow-hidden">
              <div className="flex items-center justify-between border-b border-mist/10 px-5 py-4">
                <div>
                  <p className="mono text-[9px] text-signal/70">parameter summary</p>
                  <p className="mt-1 text-xs text-mist/50">
                    Overall index average: {data.summary.overall_index_avg.toFixed(1)} / 100
                  </p>
                </div>
                <span className="mono text-[8px] text-mist/40">{data.count} readings · {data.days}d</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left">
                  <thead>
                    <tr className="border-b border-mist/10">
                      {["parameter", "min", "max", "mean", "latest", "trend", "breaches", "anomalies"].map((heading) => (
                        <th key={heading} className="mono px-5 py-2.5 text-[8px] font-normal text-mist/40">
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {WATER_PARAMETERS.map((item) => {
                      const stats = summary[item.key];
                      return (
                        <tr key={item.key} className="border-b border-mist/[0.07]">
                          <td className="px-5 py-3 text-sm text-paper/90">
                            {item.label}
                            <span className="mono ml-2 text-[8px] text-mist/40">{item.unit}</span>
                          </td>
                          <td className="px-5 py-3 font-mono text-[11px] text-mist/70">{stats ? stats.min.toFixed(2) : "—"}</td>
                          <td className="px-5 py-3 font-mono text-[11px] text-mist/70">{stats ? stats.max.toFixed(2) : "—"}</td>
                          <td className="px-5 py-3 font-mono text-[11px] text-paper/85">{stats ? stats.mean.toFixed(2) : "—"}</td>
                          <td className="px-5 py-3 font-mono text-[11px] text-paper/85">{stats ? stats.latest.toFixed(2) : "—"}</td>
                          <td className="px-5 py-3">
                            <span className="mono flex items-center gap-1 text-[10px] text-mist/70">
                              {stats?.trend === "rising" ? (
                                <TrendingUp size={11} className="text-alert" />
                              ) : stats?.trend === "falling" ? (
                                <TrendingDown size={11} className="text-pulse" />
                              ) : (
                                <span className="text-mist/40">→</span>
                              )}
                              {stats?.trend ?? "—"}
                            </span>
                          </td>
                          <td className="px-5 py-3 font-mono text-[11px]">
                            <span style={{ color: (stats?.threshold_breaches ?? 0) > 0 ? "#ff806d" : "#b6b8d1" }}>
                              {stats?.threshold_breaches ?? 0}
                            </span>
                          </td>
                          <td className="px-5 py-3 font-mono text-[11px] text-mist/60">{stats?.anomalies ?? 0}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Reveal>

            <Rule />

            {/* ── Data source ────────────────────────────────── */}
            <div className="grid gap-4 md:grid-cols-[auto_1fr] md:items-center">
              <span className="mono inline-flex w-fit items-center gap-2 border border-alert/40 bg-alert/[0.06] px-3 py-1.5 text-[8px] text-alert">
                <span className="h-1 w-1 rounded-full bg-alert" />
                {data.data_source}
              </span>
              <div>
                <p className="text-sm font-medium text-paper">
                  Sample readings from a synthetic demonstration dataset — not laboratory measurements.
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-mist/60">{data.disclaimer}</p>
              </div>
            </div>

            {places.length === 0 && (
              <EmptyPanel
                title="No locations in the catalogue"
                body="The location catalogue is empty, so readings cannot be attributed to a place. Load the dashboard first."
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Sparkline({ values, tone }: { values: number[]; tone: string }) {
  if (values.length < 2) {
    return <span className="mono text-[8px] text-mist/35">no trend</span>;
  }
  const width = 88;
  const height = 34;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * width;
      const y = height - ((value - min) / span) * (height - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden className="shrink-0">
      <polyline points={points} fill="none" stroke={tone} strokeWidth="1.5" />
    </svg>
  );
}
