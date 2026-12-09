import { useCallback, useEffect, useState } from "react";
import { Activity, Brain, FlaskConical, Loader2, Radio, Search, Siren, Users } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import { ErrorPanel, LoadingPanel } from "../components/ui/State";
import { Reveal, Rule } from "../components/ui/TextReveal";
import { ApiError, aiAnalyze, aiAnalyses, locations } from "../lib/api";
import { severityColor } from "../lib/risk";
import { shortDate } from "../lib/format";
import type { AiAnalysisResult, AiAnalysisSummary, LocationRecord } from "../lib/types";

const ACTION_ICON: Record<string, typeof Search> = {
  verification: Search,
  lab_testing: FlaskConical,
  authority_report: Siren,
  community_follow_up: Users,
  monitoring: Activity,
};

const ACTION_LABEL: Record<string, string> = {
  verification: "verification",
  lab_testing: "lab testing",
  authority_report: "authority report",
  community_follow_up: "community follow-up",
  monitoring: "monitoring",
};

export default function Intelligence() {
  const [places, setPlaces] = useState<LocationRecord[]>([]);
  const [past, setPast] = useState<AiAnalysisSummary[]>([]);
  const [scope, setScope] = useState<"location" | "region" | "all">("all");
  const [locationId, setLocationId] = useState<number | "">("");
  const [region, setRegion] = useState("");
  const [focusParameter, setFocusParameter] = useState("");
  const [notes, setNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<{ message: string; hint?: string } | null>(null);
  const [result, setResult] = useState<AiAnalysisResult | null>(null);
  const [cache, setCache] = useState<Record<number, AiAnalysisResult>>({});
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  useEffect(() => {
    locations({ limit: 100 })
      .then((payload) => setPlaces(payload.locations))
      .catch(() => setPlaces([]));
  }, []);

  const loadPast = useCallback(() => {
    aiAnalyses(20)
      .then((payload) => {
        setPast(payload.analyses);
        setListError(null);
      })
      .catch((err: unknown) => {
        setListError(err instanceof ApiError ? err.message : "Past analyses could not be loaded.");
      });
  }, []);

  useEffect(() => {
    loadPast();
  }, [loadPast]);

  const valid =
    (scope === "all" || (scope === "location" && locationId !== "") || (scope === "region" && region.trim().length >= 2)) &&
    notes.length <= 1000;

  const submit = async () => {
    if (!valid || submitting) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const payload = await aiAnalyze({
        scope,
        location_id: scope === "location" && locationId !== "" ? locationId : null,
        region: scope === "region" ? region.trim() : null,
        focus_parameter: focusParameter || null,
        notes: notes.trim() || null,
      });
      setResult(payload);
      setSelectedId(payload.analysis_id);
      setCache((value) => ({ ...value, [payload.analysis_id]: payload }));
      loadPast();
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setFormError({
        message: apiErr?.message ?? "The analysis could not be run.",
        hint: apiErr?.hint ?? (apiErr?.status === 422 ? "Check the scope fields and try again." : undefined),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const openStored = (summary: AiAnalysisSummary) => {
    setSelectedId(summary.analysis_id);
    const stored = cache[summary.analysis_id];
    if (stored) setResult(stored);
    else setResult(null);
  };

  const shown = selectedId !== null && result?.analysis_id === selectedId ? result : null;
  const storedSummary = past.find((item) => item.analysis_id === selectedId) ?? null;

  return (
    <div>
      <PageHeader
        index="04"
        kicker="Explainable AI"
        title="Ask the model. See its reasoning."
        description="A scikit-learn risk pipeline scores the environmental state, then explains itself: every contributing factor, detected pattern, recommended action and stated limitation travels with the answer."
        aside={
          <div className="inline-flex items-center gap-2 border border-mist/15 bg-deep/30 px-4 py-3">
            <Brain size={14} className="text-pulse" />
            <span className="mono text-[8px] text-mist/60">ml_pipeline_v1 · sklearn</span>
          </div>
        }
      />

      <div className="mx-auto grid max-w-[1560px] gap-6 px-5 py-8 md:px-8 lg:grid-cols-[380px_1fr]">
        {/* ── Form ───────────────────────────────────────────── */}
        <aside className="space-y-4">
          <div className="panel p-5">
            <div className="flex items-center gap-2">
              <Radio size={13} className="text-signal" />
              <p className="mono text-[9px]">new analysis</p>
            </div>

            <label className="mono mt-5 block text-[8px] text-mist/45" htmlFor="ai-scope">
              scope
            </label>
            <select
              id="ai-scope"
              value={scope}
              onChange={(event) => setScope(event.target.value as "location" | "region" | "all")}
              className="field mt-2"
            >
              <option value="all">all locations</option>
              <option value="location">single location</option>
              <option value="region">region</option>
            </select>

            {scope === "location" && (
              <>
                <label className="mono mt-4 block text-[8px] text-mist/45" htmlFor="ai-location">
                  location
                </label>
                <select
                  id="ai-location"
                  value={locationId}
                  onChange={(event) => setLocationId(event.target.value === "" ? "" : Number(event.target.value))}
                  className="field mt-2"
                >
                  <option value="">select a location…</option>
                  {places.map((place) => (
                    <option key={place.id} value={place.id}>
                      {place.name}
                    </option>
                  ))}
                </select>
              </>
            )}

            {scope === "region" && (
              <>
                <label className="mono mt-4 block text-[8px] text-mist/45" htmlFor="ai-region">
                  region
                </label>
                <input
                  id="ai-region"
                  value={region}
                  onChange={(event) => setRegion(event.target.value)}
                  placeholder="e.g. Lower Delta"
                  maxLength={120}
                  className="field mt-2"
                />
              </>
            )}

            <label className="mono mt-4 block text-[8px] text-mist/45" htmlFor="ai-focus">
              focus parameter (optional)
            </label>
            <select
              id="ai-focus"
              value={focusParameter}
              onChange={(event) => setFocusParameter(event.target.value)}
              className="field mt-2"
            >
              <option value="">none — let the pipeline choose</option>
              {["ph", "turbidity_ntu", "dissolved_oxygen_mg_l", "nitrate_mg_l", "bod_mg_l", "coliform_mpn", "phosphate_mg_l"].map(
                (key) => (
                  <option key={key} value={key}>
                    {key}
                  </option>
                ),
              )}
            </select>

            <label className="mono mt-4 block text-[8px] text-mist/45" htmlFor="ai-notes">
              notes for the model
            </label>
            <textarea
              id="ai-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value.slice(0, 1000))}
              rows={4}
              maxLength={1000}
              placeholder="Optional context, ≤ 1000 characters"
              className="field mt-2 resize-none"
            />
            <p className="mono mt-1 text-right text-[8px] text-mist/40">{notes.length} / 1000</p>

            <button
              type="button"
              onClick={() => void submit()}
              disabled={!valid || submitting}
              className="btn btn-primary mt-5 w-full"
            >
              {submitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> running pipeline
                </>
              ) : (
                <>
                  <Brain size={14} /> run explainable analysis
                </>
              )}
            </button>
            {!valid && (
              <p className="mono mt-3 text-[8px] leading-relaxed text-mist/45">
                {scope === "location" && locationId === ""
                  ? "choose a location to continue"
                  : scope === "region" && region.trim().length < 2
                    ? "enter a region name"
                    : "check the form fields"}
              </p>
            )}
          </div>

          {formError && <ErrorPanel message={formError.message} hint={formError.hint} />}

          {/* ── Past analyses ──────────────────────────────── */}
          <div className="panel overflow-hidden">
            <div className="border-b border-mist/10 px-5 py-4">
              <p className="mono text-[9px] text-signal/70">past analyses</p>
            </div>
            {listError && <p className="px-5 py-4 text-xs text-alert/80">{listError}</p>}
            {!listError && past.length === 0 && (
              <p className="px-5 py-6 text-sm text-mist/50">No analyses stored yet.</p>
            )}
            <ul className="max-h-[360px] divide-y divide-mist/[0.07] overflow-y-auto">
              {past.map((item) => (
                <li key={item.analysis_id}>
                  <button
                    type="button"
                    onClick={() => openStored(item)}
                    className={[
                      "flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-deep/40",
                      selectedId === item.analysis_id ? "bg-deep/50" : "",
                    ].join(" ")}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-paper/90">
                        {item.scope.scope === "all"
                          ? "all locations"
                          : item.scope.scope === "region"
                            ? `region · ${item.scope.region ?? "—"}`
                            : `location #${item.scope.location_id ?? "—"}`}
                      </span>
                      <span className="mono mt-0.5 block text-[8px] text-mist/45">
                        #{item.analysis_id} · {shortDate(item.created_at)}
                      </span>
                    </span>
                    <span
                      className="mono shrink-0 border px-2 py-1 text-[7px]"
                      style={{ color: severityColor(item.risk.class), borderColor: `${severityColor(item.risk.class)}55` }}
                    >
                      {item.risk.score.toFixed(0)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </aside>

        {/* ── Result ─────────────────────────────────────────── */}
        <section className="space-y-4">
          {submitting && (
            <LoadingPanel
              title="Running the risk pipeline"
              steps={[
                "gathering readings for the selected scope",
                "scoring threshold exceedances + anomalies",
                "assembling explanations and recommendations",
              ]}
            />
          )}

          {!submitting && !shown && !storedSummary && (
            <div className="panel grid place-items-center px-6 py-20 text-center">
              <Brain size={26} className="text-mist/35" />
              <p className="mt-4 font-display text-xl text-paper">No analysis selected</p>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-mist/60">
                Pick a scope and run the pipeline. The answer arrives with its risk score,
                contributing factors, detected patterns, recommended actions and limitations.
              </p>
            </div>
          )}

          {!submitting && !shown && storedSummary && (
            <div className="panel p-6">
              <p className="mono text-[9px] text-signal/70">stored analysis #{storedSummary.analysis_id}</p>
              <p className="mt-3 text-sm leading-relaxed text-mist/70">
                The full payload for this analysis was generated in another session and is not
                re-sent by <span className="font-mono text-paper">GET /ai/analyses</span>. Summary
                below.
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-4">
                <SummaryCell label="risk score" value={storedSummary.risk.score.toFixed(0)} />
                <SummaryCell label="class" value={storedSummary.risk.class} />
                <SummaryCell label="confidence" value={storedSummary.risk.confidence_label} />
                <SummaryCell label="engine" value={storedSummary.engine} />
              </div>
            </div>
          )}

          {shown && (
            <>
              {/* Risk gauge + confidence */}
              <Reveal className="panel p-6">
                <div className="grid gap-6 md:grid-cols-[auto_1fr] md:items-center">
                  <div
                    className="grid h-[150px] w-[150px] place-items-center rounded-full border-[10px]"
                    style={{
                      borderColor: severityColor(shown.risk.class),
                      background: `radial-gradient(circle, ${severityColor(shown.risk.class)}18, transparent 70%)`,
                    }}
                    role="img"
                    aria-label={`Risk score ${shown.risk.score} of 100, class ${shown.risk.class}`}
                  >
                    <div className="text-center">
                      <p className="display text-4xl text-paper">{shown.risk.score.toFixed(0)}</p>
                      <p className="mono mt-1 text-[8px] text-mist/50">/ 100</p>
                    </div>
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-3">
                      <span
                        className="mono border px-3 py-1.5 text-[9px]"
                        style={{ color: severityColor(shown.risk.class), borderColor: `${severityColor(shown.risk.class)}55` }}
                      >
                        {shown.risk.class} risk
                      </span>
                      <span className="mono text-[9px] text-mist/55">analysis #{shown.analysis_id}</span>
                      <span className="mono text-[9px] text-mist/55">{shortDate(shown.created_at)}</span>
                      {shown.ai_generated && (
                        <span className="mono border border-signal/40 px-3 py-1.5 text-[9px] text-signal">
                          ai generated
                        </span>
                      )}
                    </div>
                    <p className="mono mt-5 text-[8px] text-mist/50">confidence</p>
                    <div className="mt-2 flex items-center gap-3">
                      <span className="h-2 flex-1 bg-mist/10">
                        <span
                          className="block h-full bg-signal transition-[width] duration-700"
                          style={{ width: `${Math.round(shown.risk.confidence * 100)}%` }}
                        />
                      </span>
                      <span className="mono text-[10px] text-signal">
                        {(shown.risk.confidence * 100).toFixed(0)}% · {shown.risk.confidence_label}
                      </span>
                    </div>
                    <p className="mono mt-5 text-[8px] leading-relaxed text-mist/40">
                      {shown.engine} · classifier {shown.model.risk_classifier} · scikit-learn{" "}
                      {shown.model.sklearn_version} · {shown.data_points_used} data points used
                    </p>
                  </div>
                </div>
              </Reveal>

              {/* Explainable AI */}
              <Reveal delay={0.05} className="panel p-6">
                <p className="mono text-[9px] text-signal/70">explainable AI · contributing factors</p>
                <ul className="mt-4 space-y-4">
                  {shown.explanations.map((item, index) => (
                    <li key={`${item.factor}-${index}`}>
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-sm text-paper/90">{item.factor}</span>
                        <span
                          className="mono text-[10px]"
                          style={{ color: item.direction === "worsening" ? "#ff806d" : "#d5f45b" }}
                        >
                          {item.contribution.toFixed(1)}% {item.direction === "worsening" ? "↑" : "✓"}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 bg-mist/10">
                        <span
                          className="block h-full"
                          style={{
                            width: `${Math.max(1, Math.min(100, item.contribution))}%`,
                            background: item.direction === "worsening" ? "#ff806d" : "#d5f45b",
                          }}
                        />
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-mist/60">{item.detail}</p>
                    </li>
                  ))}
                  {shown.explanations.length === 0 && (
                    <li className="text-sm text-mist/50">No factor contributions reported.</li>
                  )}
                </ul>
              </Reveal>

              {/* Patterns */}
              <Reveal delay={0.05} className="panel p-6">
                <p className="mono text-[9px] text-pulse/80">patterns detected</p>
                <ul className="mt-4 space-y-3">
                  {shown.patterns.map((item, index) => (
                    <li key={`${item.type}-${index}`} className="border-l-2 pl-4" style={{ borderColor: severityColor(item.severity) }}>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="mono border border-mist/25 px-2 py-1 text-[7px] text-mist/70">{item.type}</span>
                        <span className="mono text-[7px]" style={{ color: severityColor(item.severity) }}>
                          {item.severity}
                        </span>
                        {item.detected_at && <span className="mono text-[7px] text-mist/40">{item.detected_at}</span>}
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-mist/70">{item.detail}</p>
                    </li>
                  ))}
                  {shown.patterns.length === 0 && <li className="text-sm text-mist/50">No patterns detected.</li>}
                </ul>
              </Reveal>

              {/* Recommendations */}
              <Reveal delay={0.05} className="panel p-6">
                <p className="mono text-[9px] text-signal/70">community action intelligence</p>
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  {shown.recommendations.map((item, index) => {
                    const Icon = ACTION_ICON[item.action] ?? Activity;
                    return (
                      <div key={`${item.action}-${index}`} className="border border-mist/12 bg-abyss/40 p-4">
                        <div className="flex items-center justify-between gap-3">
                          <span className="flex items-center gap-2 text-sm text-paper/90">
                            <Icon size={14} className="text-signal" />
                            {ACTION_LABEL[item.action] ?? item.action}
                          </span>
                          <span
                            className="mono border px-2 py-1 text-[7px]"
                            style={{
                              color: item.priority === "high" ? "#ff806d" : item.priority === "medium" ? "#ffb454" : "#38ddf2",
                              borderColor:
                                item.priority === "high" ? "#ff806d55" : item.priority === "medium" ? "#ffb45455" : "#38ddf255",
                            }}
                          >
                            {item.priority} priority
                          </span>
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-mist/65">{item.detail}</p>
                      </div>
                    );
                  })}
                  {shown.recommendations.length === 0 && (
                    <p className="text-sm text-mist/50">No recommendations generated.</p>
                  )}
                </div>
              </Reveal>

              {/* Limitations */}
              <Reveal delay={0.05} className="panel p-6">
                <p className="mono text-[9px] text-alert/80">limitations of this analysis</p>
                <ul className="mt-3 space-y-2">
                  {shown.limitations.map((item) => (
                    <li key={item} className="flex gap-3 text-sm leading-relaxed text-mist/65">
                      <span className="text-alert">—</span>
                      {item}
                    </li>
                  ))}
                </ul>
                <Rule className="my-5" />
                <p className="mono text-[8px] leading-relaxed text-mist/40">
                  Score, explanations and recommendations are produced by a deterministic
                  scikit-learn pipeline over synthetic demo data. They are decision support, not
                  scientific findings.
                </p>
              </Reveal>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function SummaryCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-mist/10 bg-abyss/40 px-3 py-3">
      <p className="mono text-[8px] text-mist/45">{label}</p>
      <p className="mt-1 font-display text-lg text-paper">{value}</p>
    </div>
  );
}
