import { Link } from "react-router-dom";
import { ArrowRight, Layers3, RefreshCw } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import CompareSlider from "../components/compare/CompareSlider";
import { EmptyPanel, ErrorPanel } from "../components/ui/State";
import { useAnalysis } from "../state/AnalysisContext";
import { INDEX_LABEL, INDEX_TONE, deltaTone, fmt, km2, pct, shortDate } from "../lib/format";

export default function Compare() {
  const { result, status, error, run } = useAnalysis();

  return (
    <div>
      <PageHeader
        index="02"
        kicker="Change detection"
        title="Two dates. One surface."
        description="A draggable comparison of the true-colour composites, followed by the index deltas and thresholded change classes computed from the same pixel grids."
        aside={
          result ? (
            <div className="inline-flex flex-col gap-1 border border-mist/15 bg-deep/30 px-4 py-3 text-left">
              <span className="mono text-[8px] text-mist/45">comparing</span>
              <span className="font-mono text-xs text-paper">
                {shortDate(result.before.scene.acquired_date)} → {shortDate(result.after.scene.acquired_date)}
              </span>
              <span className="mono text-[8px] text-signal/70">{result.location.label}</span>
            </div>
          ) : (
            <button type="button" onClick={() => void run()} disabled={status === "loading"} className="btn btn-primary">
              <RefreshCw size={13} className={status === "loading" ? "animate-spin" : ""} /> run analysis
            </button>
          )
        }
      />

      <div className="mx-auto max-w-[1560px] space-y-8 px-5 py-8 md:px-8">
        {error && <ErrorPanel message={error.message} hint={error.hint} onRetry={() => void run()} />}

        {!result && !error && (
          <EmptyPanel
            title="Nothing to compare yet"
            body="Run an analysis on the Explore page first. TerraSentinel keeps the result in this session so every page works from the same satellite acquisition."
            action={
              <Link to="/explore" className="btn btn-primary">
                Go to Explore <ArrowRight size={13} />
              </Link>
            }
          />
        )}

        {result && (
          <>
            <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
              <CompareSlider
                beforeSrc={result.before.imagery.image}
                afterSrc={result.after.imagery.image}
                beforeLabel={shortDate(result.before.scene.acquired_date)}
                afterLabel={shortDate(result.after.scene.acquired_date)}
                beforeMeta={`${fmt(result.before.scene.cloud_cover, 0)}% cloud · valid ${pct(result.before.valid_percent, 0)}`}
                afterMeta={`${fmt(result.after.scene.cloud_cover, 0)}% cloud · valid ${pct(result.after.valid_percent, 0)}`}
              />

              <div className="border border-mist/15 bg-deep/25">
                <div className="border-b border-mist/10 px-5 py-4">
                  <p className="mono text-[9px] text-signal/70">index deltas</p>
                  <p className="mt-1 text-xs text-mist/50">
                    Mean of valid pixels, after minus before.
                  </p>
                </div>
                <div className="divide-y divide-mist/10">
                  {Object.entries(result.deltas).map(([name, delta]) => (
                    <div key={name} className="flex items-center justify-between gap-4 px-5 py-4">
                      <div>
                        <p className="font-display text-sm" style={{ color: INDEX_TONE[name] }}>
                          {INDEX_LABEL[name] ?? name.toUpperCase()}
                        </p>
                        <p className="mono mt-1 text-[8px] text-mist/40">
                          {fmt(delta.mean_before, 3)} → {fmt(delta.mean_after, 3)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono text-xl tabular-nums" style={{ color: deltaTone(delta.delta) }}>
                          {delta.delta > 0 ? "+" : ""}
                          {delta.delta.toFixed(3)}
                        </p>
                        <p className="mono text-[8px]">
                          {delta.delta_percent > 0 ? "+" : ""}
                          {delta.delta_percent.toFixed(1)}%
                        </p>
                      </div>
                    </div>
                  ))}
                  <div className="px-5 py-4">
                    <p className="mono text-[8px] leading-relaxed text-mist/40">
                      Range: {fmt(result.before.indices.ndvi?.stats.min, 2)} to{" "}
                      {fmt(result.before.indices.ndvi?.stats.max, 2)} before ·{" "}
                      {fmt(result.after.indices.ndvi?.stats.min, 2)} to{" "}
                      {fmt(result.after.indices.ndvi?.stats.max, 2)} after
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {result.change && (
              <section className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
                <div className="border border-mist/15 bg-deep/25">
                  <div className="flex items-center justify-between border-b border-mist/10 px-5 py-4">
                    <div>
                      <p className="mono text-[9px] text-pulse/80">change map</p>
                      <p className="mt-1 text-xs text-mist/50">Thresholded class raster on the co-located grid.</p>
                    </div>
                    <Layers3 size={15} className="text-mist/40" />
                  </div>
                  <div className="p-4">
                    <img
                      src={result.change.map_image}
                      alt="Change classification map"
                      className="aspect-[4/3] w-full border border-mist/10 object-cover"
                    />
                  </div>
                </div>

                <div className="border border-mist/15 bg-deep/25">
                  <div className="border-b border-mist/10 px-5 py-4">
                    <p className="mono text-[9px] text-pulse/80">class breakdown</p>
                    <p className="mt-1 text-xs text-mist/50">
                      {pct(result.change.stats.changed_percent_of_valid, 1)} of valid pixels changed ·{" "}
                      {km2(result.change.stats.changed_area_km2)}
                    </p>
                  </div>
                  <ul className="divide-y divide-mist/10">
                    {result.change.classes
                      .filter((item) => item.key !== "no_data")
                      .map((item) => {
                        const width = Math.max(1, item.percent);
                        return (
                          <li key={item.key} className="px-5 py-3">
                            <div className="flex items-center justify-between gap-3">
                              <span className="flex items-center gap-2 text-xs text-paper/85">
                                <span className="h-2 w-2" style={{ background: item.color }} />
                                {item.label}
                              </span>
                              <span className="font-mono text-[10px] text-mist/60 tabular-nums">
                                {km2(item.area_km2)}
                              </span>
                            </div>
                            <div className="mt-2 h-[3px] w-full bg-mist/10">
                              <div
                                className="h-full"
                                style={{ width: `${width}%`, background: item.color, opacity: 0.85 }}
                              />
                            </div>
                          </li>
                        );
                      })}
                  </ul>
                  <p className="mono px-5 py-4 text-[8px] leading-relaxed text-mist/35">
                    {result.change.method}
                  </p>
                </div>
              </section>
            )}

            <section className="grid gap-4 md:grid-cols-3">
              {result.request.indices.map((name) => {
                const payload = result.after.indices[name];
                if (!payload) return null;
                return (
                  <figure key={name} className="border border-mist/15 bg-deep/20">
                    <div className="flex items-center justify-between border-b border-mist/10 px-4 py-2">
                      <figcaption className="mono text-[8px]" style={{ color: INDEX_TONE[name] }}>
                        {payload.label} preview
                      </figcaption>
                      <span className="mono text-[7px] text-mist/35">{payload.preview_bbox.length === 4 ? "aoi" : ""}</span>
                    </div>
                    <img src={payload.preview_image} alt={`${payload.label} index preview`} className="aspect-square w-full object-cover" />
                    <p className="mono px-4 py-3 text-[8px] leading-relaxed text-mist/40">{payload.formula}</p>
                  </figure>
                );
              })}
            </section>

            <section className="border border-mist/15 bg-abyss/60 p-6">
              <p className="mono text-[9px] text-signal/70">acquisition record</p>
              <div className="mt-4 grid gap-6 md:grid-cols-2">
                {[{ label: "before", data: result.before }, { label: "after", data: result.after }].map((entry) => (
                  <div key={entry.label}>
                    <p className="mono text-[8px] text-mist/40">{entry.label} · {entry.data.period.label}</p>
                    <p className="mt-2 break-all font-mono text-[11px] text-paper/85">{entry.data.scene.id}</p>
                    <p className="mono mt-2 text-[8px] leading-relaxed text-mist/50">
                      {entry.data.scene.collection} · {shortDate(entry.data.scene.acquired_at ?? entry.data.scene.acquired_date)} ·{" "}
                      {entry.data.scene.resolution_m} m · cloud {fmt(entry.data.scene.cloud_cover, 1)}%
                    </p>
                    <p className="mono mt-1 text-[8px] text-mist/35">
                      grid {entry.data.grid.width}×{entry.data.grid.height} px · {entry.data.imagery.source}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
