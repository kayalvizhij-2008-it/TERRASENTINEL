import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, MapPin, RefreshCw, Siren } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import { EmptyPanel, ErrorPanel, LoadingPanel } from "../components/ui/State";
import { ApiError, earlyWarnings } from "../lib/api";
import { severityColor } from "../lib/risk";
import { shortDate } from "../lib/format";
import type { EarlyWarning, EarlyWarningsResponse, WarningCategory } from "../lib/types";

const CATEGORIES: { key: "" | WarningCategory; label: string }[] = [
  { key: "", label: "All" },
  { key: "threshold", label: "Threshold breach" },
  { key: "trend", label: "Worsening trend" },
  { key: "forecast", label: "Forecast" },
  { key: "hotspot", label: "Hotspot" },
  { key: "community", label: "Community" },
];

const CATEGORY_LABEL: Record<string, string> = {
  threshold: "threshold",
  trend: "trend",
  forecast: "forecast",
  hotspot: "hotspot",
  community: "community",
};

export default function EarlyWarning() {
  const [data, setData] = useState<EarlyWarningsResponse | null>(null);
  const [category, setCategory] = useState<"" | WarningCategory>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; hint?: string } | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    earlyWarnings({ category: category || undefined, limit: 100 })
      .then((payload) => setData(payload))
      .catch((err: unknown) => {
        const apiErr = err instanceof ApiError ? err : null;
        setError({
          message: apiErr?.message ?? "Early warnings could not be loaded.",
          hint: apiErr?.hint,
        });
      })
      .finally(() => setLoading(false));
  }, [category]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <PageHeader
        index="14"
        kicker="Early warning system"
        title="Warnings that show their evidence."
        description="Each warning comes from a configured rule applied to stored readings, trends, forecasts, hotspots and community reports. The affected place, the reason, the evidence and a recommendation travel with every warning."
        aside={
          <div className="inline-flex items-center gap-2 border border-mist/15 bg-deep/30 px-4 py-3">
            <Siren size={14} className="text-alert" />
            <span className="mono text-[8px] text-mist/60">generated at request time</span>
          </div>
        }
      />

      <div className="mx-auto max-w-[1560px] space-y-6 px-5 py-8 md:px-8">
        {data && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {(["critical", "high", "moderate", "low"] as const).map((level) => (
              <div key={level} className="border border-mist/15 bg-deep/25 p-5">
                <p className="mono text-[8px] capitalize text-mist/45">{level}</p>
                <p className="mt-2 font-display text-3xl text-paper" style={{ color: severityColor(level) }}>
                  {data.summary[level]}
                </p>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((item) => (
              <button
                key={item.key || "all"}
                type="button"
                onClick={() => setCategory(item.key)}
                className={[
                  "border px-3 py-1.5 text-xs transition-colors",
                  category === item.key
                    ? "border-signal bg-signal/10 text-paper"
                    : "border-mist/20 text-mist/60 hover:border-signal/40 hover:text-paper",
                ].join(" ")}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button type="button" onClick={load} disabled={loading} className="btn btn-ghost !py-2 !px-4 !text-[10px]">
            <RefreshCw size={12} className={loading ? "animate-spin" : ""} /> re-evaluate
          </button>
        </div>

        {error && <ErrorPanel message={error.message} hint={error.hint} onRetry={load} />}

        {loading && !data && (
          <LoadingPanel
            title="Evaluating warning rules"
            steps={[
              "comparing latest readings with reference thresholds",
              "measuring robust parameter trends",
              "checking forecast band crossings, hotspots and reports",
            ]}
          />
        )}

        {data && !loading && data.warnings.length === 0 && (
          <EmptyPanel
            title="No warnings for this filter"
            body="No stored reading, trend, forecast, hotspot or community report currently triggers this rule. Warnings refresh when the data changes."
          />
        )}

        {data && !loading && data.warnings.length > 0 && (
          <div className="space-y-4">
            {data.warnings.map((warning) => (
              <WarningCard key={warning.id} warning={warning} />
            ))}
          </div>
        )}

        {data && (
          <section className="grid gap-6 border border-mist/15 bg-abyss/50 p-6 lg:grid-cols-2">
            <div>
              <p className="mono text-[9px] text-signal/70">rules in force</p>
              <ul className="mt-3 space-y-2 text-sm leading-relaxed text-mist/65">
                {data.rules.map((rule) => (
                  <li key={rule} className="flex gap-3">
                    <span className="text-pulse">—</span>
                    {rule}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="mono text-[9px] text-alert/80">limits</p>
              <p className="mt-3 text-sm leading-relaxed text-mist/65">{data.disclaimer}</p>
              <p className="mono mt-3 text-[8px] leading-relaxed text-mist/40">
                Data source: {data.data_source} · anchor {data.anchor ? shortDate(data.anchor) : "—"}
              </p>
              <div className="mt-4 flex flex-wrap gap-4 text-sm">
                <Link to="/forecast" className="text-signal hover:text-pulse">
                  Risk forecast →
                </Link>
                <Link to="/copilot" className="text-signal hover:text-pulse">
                  Ask the copilot →
                </Link>
                <Link to="/intelligence" className="text-signal hover:text-pulse">
                  Explainable analysis →
                </Link>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function WarningCard({ warning }: { warning: EarlyWarning }) {
  const color = severityColor(warning.severity);
  return (
    <article className="border border-mist/15 bg-deep/20" style={{ borderLeft: `3px solid ${color}` }}>
      <div className="grid gap-5 p-5 md:grid-cols-[1fr_260px] md:p-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mono border px-2 py-1 text-[8px]" style={{ color, borderColor: `${color}66` }}>
              {warning.severity}
            </span>
            <span className="mono border border-mist/20 px-2 py-1 text-[8px] text-mist/60">
              {CATEGORY_LABEL[warning.category] ?? warning.category}
            </span>
            <span className="mono text-[8px] text-mist/40">{warning.kind}</span>
            {warning.observed_at && (
              <span className="mono text-[8px] text-mist/40">{shortDate(warning.observed_at)}</span>
            )}
          </div>
          <h2 className="mt-3 font-display text-xl leading-snug text-paper">{warning.title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-mist/70">{warning.reason}</p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="border border-mist/10 bg-abyss/40 p-3">
              <p className="mono flex items-center gap-2 text-[8px] text-mist/45">
                <MapPin size={11} /> affected area
              </p>
              <p className="mt-1.5 text-sm text-paper/90">{warning.location.name}</p>
              <p className="mono mt-1 text-[8px] text-mist/50">
                {warning.location.region ?? "region not set"}
                {warning.location.lat !== null && warning.location.lon !== null
                  ? ` · ${warning.location.lat.toFixed(3)}, ${warning.location.lon.toFixed(3)}`
                  : ""}
              </p>
            </div>
            <div className="border border-mist/10 bg-abyss/40 p-3">
              <p className="mono flex items-center gap-2 text-[8px] text-mist/45">
                <AlertTriangle size={11} /> evidence
              </p>
              <ul className="mt-1.5 space-y-1">
                {warning.evidence.map((item) => (
                  <li key={item} className="text-xs leading-relaxed text-mist/70">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {warning.parameter && warning.value !== null && (
            <p className="mono mt-4 text-[9px] text-mist/55">
              {warning.parameter.label}: {warning.value} {warning.parameter.unit}
              {warning.threshold !== null
                ? ` · threshold ${warning.threshold} ${warning.parameter.unit}`
                : ""}
              {warning.reference_band ? ` · band ${warning.reference_band}` : ""}
            </p>
          )}
        </div>

        <div className="border-t border-mist/10 pt-4 md:border-l md:border-t-0 md:pl-5 md:pt-0">
          <p className="mono text-[8px] text-pulse/80">recommended action</p>
          <p className="mt-2 text-sm leading-relaxed text-mist/70">{warning.recommendation}</p>
        </div>
      </div>
    </article>
  );
}
