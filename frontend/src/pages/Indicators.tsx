import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, ArrowRight, Loader2, TrendingDown, TrendingUp } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import Histogram from "../components/dashboard/Histogram";
import SeriesChart from "../components/dashboard/SeriesChart";
import IndexCard from "../components/dashboard/IndexCard";
import { EmptyPanel, ErrorPanel } from "../components/ui/State";
import { api, ApiError } from "../lib/api";
import { useAnalysis } from "../state/AnalysisContext";
import { INDEX_LABEL, INDEX_TONE, fmt, km2, pct } from "../lib/format";
import type { IndexName, IndicatorDefinition, SeriesResponse } from "../lib/types";

export default function Indicators() {
  const { result, aoi, indices, cloudMax, status } = useAnalysis();
  const [active, setActive] = useState<IndexName>(indices[0] ?? "ndvi");
  const [definitions, setDefinitions] = useState<Record<IndexName, IndicatorDefinition> | null>(null);
  const [series, setSeries] = useState<SeriesResponse | null>(null);
  const [seriesState, setSeriesState] = useState<"idle" | "loading" | "error">("idle");
  const [seriesError, setSeriesError] = useState<{ message: string; hint?: string } | null>(null);
  const [months, setMonths] = useState(6);

  useEffect(() => {
    if (!indices.includes(active) && indices.length > 0) setActive(indices[0]);
  }, [indices, active]);

  useEffect(() => {
    api
      .indicatorDefinitions()
      .then((payload) => setDefinitions(payload.indices))
      .catch(() => setDefinitions(null));
  }, []);

  useEffect(() => {
    setSeries(null);
    setSeriesState("idle");
  }, [active, months]);

  const loadSeries = async () => {
    setSeriesState("loading");
    setSeriesError(null);
    try {
      const payload = await api.timeseries({ aoi, index: active, months, cloudMax });
      setSeries(payload);
      setSeriesState("idle");
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setSeriesError({
        message: apiErr?.message ?? "The time series could not be built.",
        hint: apiErr?.hint,
      });
      setSeriesState("error");
    }
  };

  const payload = result?.after.indices[active];
  const definition = definitions?.[active];

  return (
    <div>
      <PageHeader
        index="03"
        kicker="Indicator laboratory"
        title="Numbers with a formula."
        description="Each indicator is a normalised difference of calibrated reflectance bands. Here you can inspect its live distribution, percentile spread and monthly trajectory for the selected area."
        aside={
          <div className="inline-flex flex-col gap-1 border border-mist/15 bg-deep/30 px-4 py-3 text-left">
            <span className="mono text-[8px] text-mist/45">area</span>
            <span className="max-w-[240px] truncate font-display text-sm text-paper">{aoi.label}</span>
            <span className="mono text-[8px] text-signal/70">
              {aoi.lat.toFixed(3)}°, {aoi.lon.toFixed(3)}°
            </span>
          </div>
        }
      />

      <div className="mx-auto max-w-[1560px] space-y-8 px-5 py-8 md:px-8">
        {!result && (
          <EmptyPanel
            title="No indicator data in this session"
            body="Indicators are computed from a live satellite acquisition. Run an analysis to populate NDVI, NDWI and MNDWI with real pixel statistics."
            action={
              <Link to="/explore" className="btn btn-primary">
                Run an analysis <ArrowRight size={13} />
              </Link>
            }
          />
        )}

        {result && (
          <>
            <div className="flex flex-wrap gap-2">
              {result.request.indices.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => setActive(name)}
                  className={[
                    "border px-5 py-2.5 font-mono text-[10px] tracking-[0.16em] uppercase transition-colors",
                    active === name
                      ? "border-transparent text-ink"
                      : "border-mist/20 text-mist/60 hover:border-mist/40 hover:text-paper",
                  ].join(" ")}
                  style={active === name ? { background: INDEX_TONE[name] } : undefined}
                >
                  {INDEX_LABEL[name]}
                </button>
              ))}
            </div>

            <div className="grid gap-5 lg:grid-cols-[1fr_1.1fr]">
              <div className="space-y-5">
                <IndexCard name={active} payload={payload} delta={result.deltas[active]} />
                <div className="border border-mist/15 bg-deep/25 p-5">
                  <div className="flex items-baseline justify-between">
                    <p className="mono text-[9px]">distribution · {INDEX_LABEL[active]}</p>
                    <p className="mono text-[8px] text-mist/40">{payload ? `${payload.stats.valid_pixels?.toLocaleString()} valid px` : ""}</p>
                  </div>
                  {payload && <Histogram bins={payload.histogram} color={INDEX_TONE[active]} />}
                  <div className="mt-3 grid grid-cols-4 gap-2 border-t border-mist/10 pt-3">
                    {[
                      { label: "min", value: payload?.stats.min },
                      { label: "median", value: payload?.stats.median },
                      { label: "mean", value: payload?.stats.mean },
                      { label: "max", value: payload?.stats.max },
                    ].map((item) => (
                      <div key={item.label}>
                        <p className="mono text-[8px] text-mist/40">{item.label}</p>
                        <p className="mt-1 font-mono text-[11px] text-paper/85 tabular-nums">{fmt(item.value, 3)}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-4">
                  <figure className="border border-mist/15 bg-deep/20">
                    <img
                      src={payload?.preview_image}
                      alt={`${INDEX_LABEL[active]} spatial preview`}
                      className="aspect-square w-full object-cover"
                    />
                    <figcaption className="mono px-3 py-2 text-[8px] text-mist/45">
                      spatial preview · {result.after.scene.acquired_date}
                    </figcaption>
                  </figure>
                  <figure className="border border-mist/15 bg-deep/20">
                    <img
                      src={result.after.imagery.image}
                      alt="True colour reference"
                      className="aspect-square w-full object-cover"
                    />
                    <figcaption className="mono px-3 py-2 text-[8px] text-mist/45">
                      true colour · same acquisition
                    </figcaption>
                  </figure>
                </div>

                <div className="border border-mist/15 bg-deep/25 p-5">
                  <p className="mono text-[9px] text-signal/70">definition</p>
                  <p className="mt-3 font-display text-lg text-paper">
                    {definition?.name ?? INDEX_LABEL[active]}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-signal/80">{definition?.formula ?? payload?.formula}</p>
                  <p className="mt-3 text-xs leading-relaxed text-mist/65">{definition?.interpretation}</p>
                  <div className="mt-4 grid gap-1 border-t border-mist/10 pt-3">
                    <p className="mono text-[8px] text-mist/40">bands: {definition?.bands ?? payload?.bands}</p>
                    <p className="mono text-[8px] text-mist/40">reference: {definition?.reference}</p>
                  </div>
                  {payload && Object.keys(payload.thresholds).length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {Object.entries(payload.thresholds).map(([key, value]) => (
                        <span key={key} className="border border-mist/15 px-2 py-1 font-mono text-[9px] text-paper/75">
                          {key.replace(/_/g, " ")}: {km2(value)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <section className="border border-mist/15 bg-deep/20">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-mist/10 px-5 py-4">
                <div>
                  <p className="mono text-[9px] text-pulse/80">monthly trajectory</p>
                  <p className="mt-1 text-xs text-mist/50">
                    One least-cloudy acquisition per month. Missing months are omitted, never interpolated.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={months}
                    onChange={(event) => setMonths(Number(event.target.value))}
                    className="field !w-auto !py-1.5 !text-[11px]"
                    aria-label="Number of months"
                  >
                    {[3, 6, 9, 12].map((value) => (
                      <option key={value} value={value}>
                        {value} months
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void loadSeries()}
                    disabled={seriesState === "loading" || status === "loading"}
                    className="btn btn-ghost !py-2 !px-4 !text-[9px]"
                  >
                    {seriesState === "loading" ? (
                      <>
                        <Loader2 size={12} className="animate-spin" /> reading months
                      </>
                    ) : (
                      <>
                        <Activity size={12} /> build series
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="p-5">
                {seriesError && (
                  <ErrorPanel message={seriesError.message} hint={seriesError.hint} onRetry={() => void loadSeries()} />
                )}

                {!series && !seriesError && seriesState !== "loading" && (
                  <div className="grid place-items-center border border-dashed border-mist/15 px-6 py-14 text-center">
                    <p className="text-sm text-mist/60">
                      {months} live acquisitions will be read for {INDEX_LABEL[active]} — this can take a
                      moment.
                    </p>
                    <button type="button" onClick={() => void loadSeries()} className="btn btn-primary mt-5">
                      Build {INDEX_LABEL[active]} series
                    </button>
                  </div>
                )}

                {seriesState === "loading" && (
                  <div className="grid place-items-center gap-3 py-16">
                    <Loader2 className="animate-spin text-signal" size={20} />
                    <p className="mono text-[9px]">selecting one clear acquisition per month…</p>
                  </div>
                )}

                {series && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-4">
                      <span className="mono text-[9px]">
                        {series.range.from} → {series.range.to}
                      </span>
                      <span
                        className="mono flex items-center gap-1.5 text-[9px]"
                        style={{
                          color:
                            series.trend.direction === "increasing"
                              ? "var(--color-pulse)"
                              : series.trend.direction === "decreasing"
                                ? "var(--color-alert)"
                                : "var(--color-mist)",
                        }}
                      >
                        {series.trend.direction === "decreasing" ? <TrendingDown size={12} /> : <TrendingUp size={12} />}
                        {series.trend.direction} · {series.trend.slope_per_month > 0 ? "+" : ""}
                        {series.trend.slope_per_month.toFixed(4)}/month
                      </span>
                      <span className="mono text-[9px] text-mist/40">
                        {series.points.length} usable months · {series.skipped_months.length} skipped
                      </span>
                    </div>
                    <SeriesChart points={series.points} color={INDEX_TONE[active]} />
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[520px] text-left">
                        <thead>
                          <tr className="border-b border-mist/15">
                            {["month", "mean", "valid", "scene", "cloud"].map((heading) => (
                              <th key={heading} className="mono py-2 pr-4 text-[8px] font-normal text-mist/45">
                                {heading}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {series.points.map((point) => (
                            <tr key={point.month} className="border-b border-mist/[0.06]">
                              <td className="py-2 pr-4 font-mono text-[10px] text-paper/85">{point.month}</td>
                              <td className="py-2 pr-4 font-mono text-[10px] text-signal tabular-nums">
                                {point.value.toFixed(3)}
                              </td>
                              <td className="py-2 pr-4 font-mono text-[10px] text-mist/60">
                                {pct(point.valid_percent, 0)}
                              </td>
                              <td className="py-2 pr-4 font-mono text-[10px] text-mist/50">{point.scene_date}</td>
                              <td className="py-2 pr-4 font-mono text-[10px] text-mist/50">{point.cloud_cover ?? "—"}%</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </section>

            <p className="mono text-[8px] leading-relaxed text-mist/35">
              Thresholds are configurable heuristics. An index threshold flags a candidate for investigation; it
              does not by itself prove a real-world environmental event.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
