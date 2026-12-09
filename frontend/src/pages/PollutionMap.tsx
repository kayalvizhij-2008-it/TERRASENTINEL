import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, MapPin, RefreshCw, SlidersHorizontal } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import PollutionMapCanvas, { type MapSelection } from "../components/map/PollutionMap";
import { ErrorPanel, LoadingPanel } from "../components/ui/State";
import { ApiError, communityReports, hotspots, locations, api } from "../lib/api";
import { POLLUTION_CATEGORIES, severityColor, STATUS_LABEL } from "../lib/risk";
import { shortDate } from "../lib/format";
import type { CommunityReport, Hotspot, LocationRecord } from "../lib/types";

const SEVERITY_OPTIONS = ["critical", "high", "moderate", "low"];

export default function PollutionMapPage() {
  const [places, setPlaces] = useState<LocationRecord[]>([]);
  const [spots, setSpots] = useState<Hotspot[]>([]);
  const [reports, setReports] = useState<CommunityReport[]>([]);
  const [tileUrl, setTileUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; hint?: string } | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [mapKey, setMapKey] = useState(0);

  const [category, setCategory] = useState("");
  const [severity, setSeverity] = useState("");
  const [showReports, setShowReports] = useState(true);
  const [selection, setSelection] = useState<MapSelection | null>(null);
  const [focus, setFocus] = useState<{ key: number; lat: number; lon: number } | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    Promise.all([locations({ limit: 100 }), hotspots({ limit: 100 }), communityReports({ limit: 100 })])
      .then(([locationPayload, hotspotPayload, reportPayload]) => {
        setPlaces(locationPayload.locations);
        setSpots(hotspotPayload.hotspots);
        setReports(reportPayload.reports);
      })
      .catch((err: unknown) => {
        const apiErr = err instanceof ApiError ? err : null;
        setError({
          message: apiErr?.message ?? "Map data could not be loaded.",
          hint: apiErr?.hint,
        });
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api
      .layers()
      .then((payload) => setTileUrl(payload.gibs.find((layer) => layer.key === "truecolor")?.tile_url_template ?? payload.gibs[0]?.tile_url_template ?? ""))
      .catch(() => setTileUrl(""));
  }, []);

  const filteredSpots = useMemo(
    () =>
      spots
        .filter((item) => (category ? item.pollution_type === category : true))
        .filter((item) => (severity ? item.severity === severity : true)),
    [spots, category, severity],
  );

  const filteredReports = useMemo(
    () =>
      reports
        .filter((item) => (category ? item.category === category : true))
        .filter((item) => (severity ? item.severity === severity : true)),
    [reports, category, severity],
  );

  const detail = useMemo(() => {
    if (!selection) return null;
    if (selection.kind === "location") {
      const place = places.find((item) => item.id === selection.id);
      if (!place) return null;
      return {
        title: place.name,
        kind: "monitored location",
        color: severityColor(place.risk_label),
        rows: [
          ["risk", `${place.risk_score.toFixed(0)} / 100 · ${place.risk_label}`],
          ["type", place.type],
          ["region", place.region ?? "—"],
          ["avg index", place.avg_index.toFixed(1)],
          ["parameters out of range", String(place.parameters_out_of_range)],
          ["community reports", String(place.report_count)],
          ["latest reading", shortDate(place.latest_reading_at)],
        ] as [string, string][],
        note: undefined,
      };
    }
    if (selection.kind === "hotspot") {
      const spot = spots.find((item) => item.id === selection.id);
      if (!spot) return null;
      return {
        title: spot.name,
        kind: "pollution hotspot",
        color: severityColor(spot.severity),
        rows: [
          ["severity", `${spot.severity} · score ${spot.score.toFixed(0)}`],
          ["pollution type", spot.pollution_type],
          ["status", STATUS_LABEL[spot.status] ?? spot.status],
          ["region", spot.region ?? "—"],
          ["drivers", spot.drivers.join(", ") || "—"],
          ["linked reports", String(spot.report_count)],
          ["last observed", shortDate(spot.last_observed_at)],
        ] as [string, string][],
        note: spot.latest_summary,
      };
    }
    const report = reports.find((item) => item.id === selection.id);
    if (!report) return null;
    return {
      title: report.location_name,
      kind: "community report",
      color: severityColor(report.severity),
      rows: [
        ["severity", report.severity],
        ["category", report.category],
        ["status", report.status],
        ["reporter", report.reporter_name ?? "anonymous"],
        ["created", shortDate(report.created_at)],
      ] as [string, string][],
      note: report.description,
    };
  }, [selection, places, spots, reports]);

  const selectFromList = (item: MapSelection) => {
    setSelection(item);
    setFocus({ key: Date.now(), lat: item.lat, lon: item.lon });
  };

  return (
    <div>
      <PageHeader
        index="02"
        kicker="Geographic risk intelligence"
        title="Every signal, on one map."
        description="Monitored locations coloured by risk, pollution hotspots sized by severity, and community reports from the field. Filters run client-side over the loaded dataset."
        aside={
          <div className="inline-flex items-center gap-2 border border-mist/15 bg-deep/30 px-4 py-3">
            <MapPin size={14} className="text-signal" />
            <span className="mono text-[8px] text-mist/60">
              {places.length} locations · {spots.length} hotspots · {reports.length} reports
            </span>
          </div>
        }
      />

      <div className="mx-auto max-w-[1560px] px-5 py-8 md:px-8">
        {loading && !error && (
          <LoadingPanel
            title="Loading environmental map"
            steps={["fetching monitored locations", "fetching pollution hotspots", "fetching community reports"]}
          />
        )}

        {error && !loading && <ErrorPanel message={error.message} hint={error.hint} onRetry={load} />}

        {!error && !loading && (
          <div className="space-y-4">
            {/* ── Filters ─────────────────────────────────────── */}
            <div className="panel flex flex-wrap items-end gap-4 p-4">
              <div className="flex items-center gap-2">
                <SlidersHorizontal size={13} className="text-signal" />
                <p className="mono text-[9px]">filters</p>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="mono text-[8px] text-mist/45">pollution type</span>
                <select
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                  className="field !w-auto !py-2 !text-xs"
                >
                  <option value="">all types</option>
                  {POLLUTION_CATEGORIES.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="mono text-[8px] text-mist/45">severity</span>
                <select
                  value={severity}
                  onChange={(event) => setSeverity(event.target.value)}
                  className="field !w-auto !py-2 !text-xs"
                >
                  <option value="">all severities</option>
                  {SEVERITY_OPTIONS.map((level) => (
                    <option key={level} value={level}>
                      {level}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex cursor-pointer items-center gap-2 pb-2">
                <input
                  type="checkbox"
                  checked={showReports}
                  onChange={(event) => setShowReports(event.target.checked)}
                  className="accent-[#38ddf2]"
                />
                <span className="mono text-[8px] text-mist/60">community reports layer</span>
              </label>

              {(category || severity || !showReports) && (
                <button
                  type="button"
                  onClick={() => {
                    setCategory("");
                    setSeverity("");
                    setShowReports(true);
                  }}
                  className="btn btn-ghost ml-auto !py-1.5 !px-3 !text-[9px]"
                >
                  <RefreshCw size={11} /> clear
                </button>
              )}
            </div>

            <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
              {/* ── Map ───────────────────────────────────────── */}
              <div className="relative h-[440px] border border-mist/15 bg-abyss md:h-[620px]">
                {mapError ? (
                  <div className="grid h-full place-items-center p-6">
                    <ErrorPanel
                      message="The interactive map could not start (WebGL unavailable)."
                      hint={mapError}
                      onRetry={() => {
                        setMapError(null);
                        setMapKey((value) => value + 1);
                      }}
                    />
                  </div>
                ) : (
                  <PollutionMapCanvas
                    key={mapKey}
                    locations={places}
                    hotspots={spots}
                    reports={reports}
                    tileUrl={tileUrl}
                    category={category}
                    severity={severity}
                    showReports={showReports}
                    focus={focus}
                    onSelect={setSelection}
                    onFatalError={setMapError}
                  />
                )}

                <div className="pointer-events-none absolute left-4 top-4 z-10 border border-mist/20 bg-ink/85 px-3 py-2 backdrop-blur">
                  <p className="mono text-[8px] text-alert/80">Sample &amp; simulated data</p>
                  <p className="mono mt-1 text-[8px] text-mist/55">synthetic demo dataset · not live sensors</p>
                </div>

                {/* Legend */}
                <div className="pointer-events-none absolute bottom-4 left-4 z-10 border border-mist/20 bg-ink/90 px-3 py-2.5 backdrop-blur">
                  <p className="mono mb-2 text-[8px] text-mist/50">legend</p>
                  <ul className="space-y-1.5">
                    {[
                      ["#38ddf2", "location · low/moderate risk"],
                      ["#ffb454", "hotspot · high severity"],
                      ["#ff806d", "hotspot · critical severity"],
                      ["#f3f0e8", "community report"],
                    ].map(([color, label]) => (
                      <li key={label} className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full" style={{ background: color }} />
                        <span className="mono text-[8px] text-mist/60">{label}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* ── Side panel ─────────────────────────────────── */}
              <aside className="space-y-4">
                {detail ? (
                  <div className="panel overflow-hidden">
                    <div className="flex items-start justify-between gap-3 border-b border-mist/10 px-5 py-4">
                      <div>
                        <p className="mono text-[8px]" style={{ color: detail.color }}>
                          {detail.kind}
                        </p>
                        <p className="mt-1.5 font-display text-lg text-paper">{detail.title}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelection(null)}
                        className="mono text-[9px] text-mist/50 hover:text-paper"
                        aria-label="Close detail panel"
                      >
                        close
                      </button>
                    </div>
                    <dl className="space-y-2 px-5 py-4">
                      {detail.rows.map(([label, value]) => (
                        <div key={label} className="flex items-baseline justify-between gap-4 border-b border-mist/[0.07] pb-2">
                          <dt className="mono text-[8px] text-mist/45">{label}</dt>
                          <dd className="max-w-[62%] text-right font-mono text-[10px] text-paper/85">{value}</dd>
                        </div>
                      ))}
                    </dl>
                    {detail.note && (
                      <div className="border-t border-mist/10 px-5 py-4">
                        <p className="mono text-[8px] text-mist/45">description</p>
                        <p className="mt-2 text-xs leading-relaxed text-mist/70">{detail.note}</p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="panel px-5 py-5">
                    <p className="mono text-[9px] text-signal/70">selection</p>
                    <p className="mt-2 text-sm leading-relaxed text-mist/60">
                      Click a marker on the map, or pick an entry from the list below. The list is
                      keyboard reachable.
                    </p>
                  </div>
                )}

                <div className="panel max-h-[520px] overflow-hidden">
                  <div className="border-b border-mist/10 px-5 py-4">
                    <p className="mono text-[9px] text-signal/70">
                      visible features · {filteredSpots.length + filteredReports.length + places.length}
                    </p>
                  </div>
                  <ul className="max-h-[460px] divide-y divide-mist/[0.07] overflow-y-auto">
                    {places.map((place) => (
                      <li key={`loc-${place.id}`}>
                        <button
                          type="button"
                          onClick={() => selectFromList({ kind: "location", id: place.id, lat: place.lat, lon: place.lon })}
                          className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-deep/40"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm text-paper/90">{place.name}</span>
                            <span className="mono mt-0.5 block text-[8px] text-mist/45">location · {place.type}</span>
                          </span>
                          <span
                            className="mono shrink-0 border px-2 py-1 text-[7px]"
                            style={{ color: severityColor(place.risk_label), borderColor: `${severityColor(place.risk_label)}55` }}
                          >
                            {place.risk_label}
                          </span>
                        </button>
                      </li>
                    ))}
                    {filteredSpots.map((spot) => (
                      <li key={`hot-${spot.id}`}>
                        <button
                          type="button"
                          onClick={() => selectFromList({ kind: "hotspot", id: spot.id, lat: spot.lat, lon: spot.lon })}
                          className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-deep/40"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm text-paper/90">{spot.name}</span>
                            <span className="mono mt-0.5 block text-[8px] text-mist/45">
                              hotspot · {spot.pollution_type}
                            </span>
                          </span>
                          <span
                            className="mono shrink-0 border px-2 py-1 text-[7px]"
                            style={{ color: severityColor(spot.severity), borderColor: `${severityColor(spot.severity)}55` }}
                          >
                            {spot.severity}
                          </span>
                        </button>
                      </li>
                    ))}
                    {showReports &&
                      filteredReports.map((report) => (
                        <li key={`rep-${report.id}`}>
                          <button
                            type="button"
                            onClick={() =>
                              report.lat !== null &&
                              report.lon !== null &&
                              selectFromList({ kind: "report", id: report.id, lat: report.lat, lon: report.lon })
                            }
                            disabled={report.lat === null || report.lon === null}
                            className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-deep/40 disabled:opacity-40"
                          >
                            <span className="min-w-0">
                              <span className="block truncate text-sm text-paper/90">{report.location_name}</span>
                              <span className="mono mt-0.5 block text-[8px] text-mist/45">report · {report.status}</span>
                            </span>
                            <span
                              className="mono shrink-0 border px-2 py-1 text-[7px]"
                              style={{ color: severityColor(report.severity), borderColor: `${severityColor(report.severity)}55` }}
                            >
                              {report.severity}
                            </span>
                          </button>
                        </li>
                      ))}
                    {places.length + filteredSpots.length + filteredReports.length === 0 && (
                      <li className="flex items-center gap-2 px-5 py-6 text-sm text-mist/50">
                        <AlertTriangle size={13} className="text-mist/40" />
                        Nothing matches these filters.
                      </li>
                    )}
                  </ul>
                </div>
              </aside>
            </div>

            <p className="mono text-[8px] leading-relaxed text-mist/40">
              Sample &amp; simulated data from a synthetic demonstration dataset — hotspots and
              reports are illustrative, not measured pollution events.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
