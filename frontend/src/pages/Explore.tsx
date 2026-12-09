import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Crosshair, Loader2, MapPin, Search, SlidersHorizontal, TriangleAlert } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import ExploreMap from "../components/map/ExploreMap";
import IndexCard from "../components/dashboard/IndexCard";
import { EmptyPanel, ErrorPanel } from "../components/ui/State";
import { api } from "../lib/api";
import { useAnalysis } from "../state/AnalysisContext";
import { fmt, km2, pct, shortDate, todayISO } from "../lib/format";
import type { IndexName, LayerCatalogEntry } from "../lib/types";

const INDEX_OPTIONS: { key: IndexName; label: string }[] = [
  { key: "ndvi", label: "NDVI" },
  { key: "ndwi", label: "NDWI" },
  { key: "mndwi", label: "MNDWI" },
];

export default function Explore() {
  const analysis = useAnalysis();
  const { aoi, setAoi, before, after, setBefore, setAfter, indices, toggleIndex, cloudMax, setCloudMax, result, status, error, run } =
    analysis;

  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<{ name: string; lat: number; lon: number; country?: string }[]>([]);
  const [searching, setSearching] = useState(false);
  const [layers, setLayers] = useState<LayerCatalogEntry[]>([]);
  const [layerKey, setLayerKey] = useState("truecolor");
  const [resolving, setResolving] = useState(false);

  useEffect(() => {
    api
      .layers()
      .then((payload) => setLayers(payload.gibs))
      .catch(() => setLayers([]));
  }, []);

  useEffect(() => {
    if (query.trim().length < 2) {
      setHits([]);
      return;
    }
    setSearching(true);
    const timer = window.setTimeout(() => {
      api
        .searchLocations(query.trim())
        .then((payload) => setHits(payload.results.slice(0, 6)))
        .catch(() => setHits([]))
        .finally(() => setSearching(false));
    }, 420);
    return () => window.clearTimeout(timer);
  }, [query]);

  const tileUrl = useMemo(() => {
    const layer = layers.find((item) => item.key === layerKey) ?? layers[0];
    return layer?.tile_url_template ?? "";
  }, [layers, layerKey]);

  const mosaicDate = useMemo(() => tileUrl.match(/\/default\/(\d{4}-\d{2}-\d{2})\//)?.[1] ?? "", [tileUrl]);

  const pickPoint = (lat: number, lon: number) => {
    setAoi({ ...aoi, lat, lon, label: `${lat.toFixed(3)}°, ${lon.toFixed(3)}°` });
    setResolving(true);
    api
      .reverse(lat, lon)
      .then((payload) => {
        if (payload.display_name) {
          setAoi({ lat, lon, sizeKm: aoi.sizeKm, label: payload.display_name.split(",").slice(0, 2).join(",") });
        }
      })
      .catch(() => undefined)
      .finally(() => setResolving(false));
  };

  const selectHit = (hit: { name: string; lat: number; lon: number; country?: string }) => {
    setAoi({
      lat: hit.lat,
      lon: hit.lon,
      sizeKm: aoi.sizeKm,
      label: hit.country ? `${hit.name} — ${hit.country}` : hit.name,
    });
    setQuery("");
    setHits([]);
  };

  const latestScene = result?.after.scene;
  const bbox = result?.location.bbox ?? null;

  return (
    <div>
      <PageHeader
        index="07"
        kicker="Live exploration"
        title="Choose a place. Read the surface."
        description="Move the map, search a name, or drop a point. TerraSentinel queries public satellite catalogues, streams only your window, and computes the indices on request."
        aside={
          <div className="inline-flex flex-col gap-1 border border-mist/15 bg-deep/30 px-4 py-3 text-left">
            <span className="mono text-[8px] text-mist/45">selected area</span>
            <span className="font-display text-lg text-paper">{aoi.label}</span>
            <span className="mono text-[8px] text-signal/70">
              {aoi.lat.toFixed(4)}°, {aoi.lon.toFixed(4)}° · {aoi.sizeKm} km box
            </span>
          </div>
        }
      />

      <div className="border-b border-mist/10 bg-ink">
        <div className="mx-auto flex max-w-[1560px] flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3 md:px-8">
          <span className="mono text-[8px] text-mist/45">satellite analysis</span>
          {[
            { to: "/compare", label: "Compare two dates" },
            { to: "/indicators", label: "Indicator lab" },
            { to: "/insights", label: "AI briefs" },
          ].map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="mono flex items-center gap-1 text-[9px] text-signal transition-colors hover:text-pulse"
            >
              {item.label} <ArrowUpRight size={11} />
            </Link>
          ))}
        </div>
      </div>

      <div className="mx-auto grid max-w-[1560px] gap-6 px-5 py-8 md:px-8 lg:grid-cols-[380px_1fr]">
        {/* Controls */}
        <aside className="space-y-4">
          <div className="border border-mist/15 bg-deep/25 p-5">
            <div className="flex items-center gap-2">
              <Search size={13} className="text-signal" />
              <p className="mono text-[9px]">locate</p>
            </div>
            <div className="relative mt-3">
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Manaus, Aral Sea, Pantanal…"
                className="field"
                aria-label="Search for a place"
              />
              {searching && (
                <Loader2 size={13} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-mist/50" />
              )}
              {hits.length > 0 && (
                <ul className="absolute z-30 mt-1 w-full border border-mist/20 bg-abyss shadow-2xl">
                  {hits.map((hit) => (
                    <li key={`${hit.name}-${hit.lat}-${hit.lon}`}>
                      <button
                        type="button"
                        onClick={() => selectHit(hit)}
                        className="flex w-full items-start gap-2 px-3 py-2 text-left text-xs text-mist/80 transition-colors hover:bg-deep hover:text-paper"
                      >
                        <MapPin size={12} className="mt-0.5 shrink-0 text-signal/70" />
                        <span>
                          {hit.name}
                          {hit.country ? <span className="text-mist/40"> · {hit.country}</span> : null}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <p className="mono mt-3 text-[8px] leading-relaxed text-mist/40">
              {resolving ? "resolving place name…" : "or click anywhere on the map"}
            </p>

            <div className="mt-5">
              <div className="flex items-baseline justify-between">
                <span className="mono text-[9px]">area size</span>
                <span className="font-mono text-xs text-signal">{aoi.sizeKm} km</span>
              </div>
              <input
                type="range"
                min={4}
                max={60}
                step={1}
                value={aoi.sizeKm}
                onChange={(event) => setAoi({ ...aoi, sizeKm: Number(event.target.value) })}
                className="mt-2 w-full accent-[#38ddf2]"
                aria-label="Area size in kilometres"
              />
              <p className="mono mt-1 text-[8px] text-mist/35">maximum server AOI: 120 km</p>
            </div>
          </div>

          <div className="border border-mist/15 bg-deep/25 p-5">
            <div className="flex items-center gap-2">
              <SlidersHorizontal size={13} className="text-signal" />
              <p className="mono text-[9px]">date windows</p>
            </div>
            <div className="mt-4 space-y-4">
              {[
                { label: "before", period: before, set: setBefore, tone: "text-signal" },
                { label: "after", period: after, set: setAfter, tone: "text-pulse" },
              ].map((field) => (
                <div key={field.label}>
                  <p className={`mono text-[8px] ${field.tone}`}>{field.label}</p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      value={field.period.start}
                      max={field.period.end || todayISO()}
                      onChange={(event) => field.set({ ...field.period, start: event.target.value })}
                      className="field !px-2 !py-1.5 !text-[11px]"
                      aria-label={`${field.label} start date`}
                    />
                    <input
                      type="date"
                      value={field.period.end}
                      min={field.period.start}
                      max={todayISO()}
                      onChange={(event) => field.set({ ...field.period, end: event.target.value })}
                      className="field !px-2 !py-1.5 !text-[11px]"
                      aria-label={`${field.label} end date`}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5">
              <p className="mono text-[8px]">indices</p>
              <div className="mt-2 flex gap-2">
                {INDEX_OPTIONS.map((option) => {
                  const active = indices.includes(option.key);
                  return (
                    <button
                      key={option.key}
                      type="button"
                      onClick={() => toggleIndex(option.key)}
                      className={[
                        "flex-1 border px-2 py-2 font-mono text-[10px] tracking-wider transition-colors",
                        active
                          ? "border-signal/60 bg-signal/10 text-signal"
                          : "border-mist/20 text-mist/50 hover:border-mist/40 hover:text-paper",
                      ].join(" ")}
                      aria-pressed={active}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-5">
              <div className="flex items-baseline justify-between">
                <span className="mono text-[8px]">max cloud cover</span>
                <span className="font-mono text-xs text-paper">{cloudMax}%</span>
              </div>
              <input
                type="range"
                min={5}
                max={80}
                step={5}
                value={cloudMax}
                onChange={(event) => setCloudMax(Number(event.target.value))}
                className="mt-2 w-full accent-[#d5f45b]"
                aria-label="Maximum cloud cover"
              />
            </div>

            <button
              type="button"
              onClick={() => void run()}
              disabled={status === "loading"}
              className="btn btn-primary mt-6 w-full"
            >
              {status === "loading" ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> reading satellite pixels
                </>
              ) : (
                <>
                  <Crosshair size={14} /> run live analysis
                </>
              )}
            </button>
          </div>

          <div className="border border-mist/15 bg-deep/25 p-5">
            <p className="mono text-[9px]">map layer</p>
            <div className="mt-3 space-y-2">
              {layers.map((layer) => (
                <button
                  key={layer.key}
                  type="button"
                  onClick={() => setLayerKey(layer.key)}
                  className={[
                    "flex w-full items-start justify-between gap-2 border px-3 py-2 text-left transition-colors",
                    layerKey === layer.key
                      ? "border-pulse/50 bg-pulse/[0.06]"
                      : "border-mist/12 hover:border-mist/30",
                  ].join(" ")}
                >
                  <span>
                    <span className="block text-xs text-paper/90">{layer.label}</span>
                    <span className="mono mt-0.5 block text-[7px] text-mist/40">{layer.id}</span>
                  </span>
                  <span className="mono shrink-0 text-[7px] text-signal/60">gibs</span>
                </button>
              ))}
              {layers.length === 0 && <p className="mono text-[8px] text-mist/40">loading layer catalogue…</p>}
            </div>
          </div>
        </aside>

        {/* Map + results */}
        <section className="space-y-6">
          <div className="relative h-[420px] border border-mist/15 bg-abyss md:h-[560px]">
            {tileUrl ? (
              <ExploreMap
                lat={aoi.lat}
                lon={aoi.lon}
                onPick={pickPoint}
                bbox={bbox}
                tileUrl={tileUrl}
                attribute="NASA GIBS / EOSDIS"
                markerLabel={aoi.label}
              />
            ) : (
              <div className="grid h-full place-items-center">
                <p className="mono text-[9px] text-mist/40">initialising map tiles…</p>
              </div>
            )}
            <div className="pointer-events-none absolute left-4 top-4 z-20 border border-mist/20 bg-ink/85 px-3 py-2 backdrop-blur">
              <p className="mono text-[8px] text-signal/80">nasa gibs · daily mosaic</p>
              <p className="mono mt-1 text-[8px] text-paper/80">
                {aoi.lat.toFixed(3)}°, {aoi.lon.toFixed(3)}°
                {mosaicDate ? ` · ${mosaicDate}` : ""}
              </p>
            </div>
          </div>

          {error && <ErrorPanel message={error.message} hint={error.hint} onRetry={() => void run()} />}

          {!result && !error && (
            <EmptyPanel
              title="No analysis loaded yet"
              body="Pick an area and two date windows, then run the analysis. The backend will select the least-cloudy acquisition for each window and compute the indices from its pixels."
              action={
                <button type="button" onClick={() => void run()} disabled={status === "loading"} className="btn btn-primary">
                  Run first analysis
                </button>
              }
            />
          )}

          {result && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2">
                {[result.before, result.after].map((period, index) => (
                  <div key={index} className="border border-mist/15 bg-deep/25">
                    <div className="relative aspect-[4/3] overflow-hidden bg-abyss">
                      <img
                        src={period.imagery.image}
                        alt={`${index === 0 ? "Before" : "After"} true colour view`}
                        className="h-full w-full object-cover"
                      />
                      <span className="mono absolute left-3 top-3 border border-mist/25 bg-ink/85 px-2 py-1 text-[8px] text-paper">
                        {index === 0 ? "before" : "after"} · {shortDate(period.scene.acquired_date)}
                      </span>
                    </div>
                    <div className="space-y-1.5 p-3">
                      <p className="mono text-[8px] text-signal/70">{period.scene.platform}</p>
                      <p className="font-mono text-[10px] leading-relaxed text-paper/80">{period.scene.id}</p>
                      <p className="mono text-[8px] text-mist/45">
                        cloud {fmt(period.scene.cloud_cover, 1)}% · {period.scene.resolution_m} m · valid{" "}
                        {pct(period.valid_percent, 0)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                {indices.map((name) => (
                  <IndexCard
                    key={name}
                    name={name}
                    payload={result.after.indices[name]}
                    delta={result.deltas[name]}
                    compact
                  />
                ))}
              </div>

              <div className="grid gap-4 border border-mist/15 bg-deep/20 p-5 md:grid-cols-[1fr_auto]">
                <div>
                  <p className="mono text-[9px] text-signal/70">data quality</p>
                  <p className="mt-2 text-sm text-mist/75">
                    {result.data_quality.confidence} confidence ·{" "}
                    {pct(result.data_quality.min_valid_percent, 1)} minimum cloud-free coverage ·{" "}
                    {km2(result.location.area_km2)} analysed
                  </p>
                  <p className="mono mt-2 text-[8px] text-mist/40">
                    {latestScene ? `${latestScene.collection}` : ""} · generated{" "}
                    {shortDate(result.provenance.generated_at)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 md:justify-end">
                  <Link to="/compare" className="btn btn-ghost !py-2 !px-3 !text-[9px]">
                    compare
                  </Link>
                  <Link to="/indicators" className="btn btn-ghost !py-2 !px-3 !text-[9px]">
                    indicators
                  </Link>
                  <Link to="/insights" className="btn btn-primary !py-2 !px-3 !text-[9px]">
                    brief
                  </Link>
                </div>
              </div>

              {result.before.warnings.length + result.after.warnings.length > 0 && (
                <div className="border border-alert/30 bg-alert/[0.05] p-4">
                  <div className="flex items-center gap-2">
                    <TriangleAlert size={13} className="text-alert" />
                    <p className="mono text-[9px] text-alert">acquisition warnings</p>
                  </div>
                  <ul className="mt-2 space-y-1">
                    {[...new Set([...result.before.warnings, ...result.after.warnings])].map((warning) => (
                      <li key={warning} className="text-xs leading-relaxed text-mist/70">
                        — {warning}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
