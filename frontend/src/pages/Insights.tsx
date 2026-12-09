import { useState } from "react";
import { Link } from "react-router-dom";
import { Brain, Loader2, Quote, ShieldCheck, Sparkles } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import { ErrorPanel } from "../components/ui/State";
import { api, ApiError } from "../lib/api";
import { useAnalysis } from "../state/AnalysisContext";
import { INDEX_LABEL, fmt, km2, pct, shortDate } from "../lib/format";
import type { InsightResponse } from "../lib/types";

const SUGGESTIONS = [
  "What changed in this area, and how confident can we be?",
  "Is the NDVI drop consistent with seasonal variation?",
  "Where should we investigate first on the ground?",
  "Did surface water expand or retreat between these dates?",
];

export default function Insights() {
  const { aoi, before, after, indices, cloudMax, result } = useAnalysis();
  const [question, setQuestion] = useState(SUGGESTIONS[0]);
  const [response, setResponse] = useState<InsightResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ message: string; hint?: string } | null>(null);

  const ask = async (text?: string) => {
    const prompt = (text ?? question).trim();
    if (prompt.length < 3) {
      setError({ message: "Enter a question of at least three characters." });
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const payload = await api.insight({ question: prompt, aoi, before, after, indices, cloudMax });
      setResponse(payload);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setError({
        message: apiErr?.message ?? "The brief could not be generated.",
        hint: apiErr?.hint,
      });
    } finally {
      setLoading(false);
    }
  };

  const insight = response?.insight;

  return (
    <div>
      <PageHeader
        index="04"
        kicker="Grounded insight"
        title="An analyst that cites its pixels."
        description="Ask a question about the selected area. Every figure in the answer comes from the comparison computed for this request; the language model is only allowed to explain those numbers."
        aside={
          <div className="inline-flex items-center gap-2 border border-mist/15 bg-deep/30 px-4 py-3">
            <ShieldCheck size={14} className="text-pulse" />
            <span className="mono text-[8px] text-mist/60">no invented measurements</span>
          </div>
        }
      />

      <div className="mx-auto grid max-w-[1560px] gap-6 px-5 py-8 md:px-8 lg:grid-cols-[1.15fr_0.85fr]">
        <section className="space-y-6">
          <div className="border border-mist/15 bg-deep/25 p-6">
            <div className="flex items-center gap-2">
              <Brain size={14} className="text-signal" />
              <p className="mono text-[9px]">question</p>
            </div>
            <textarea
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              rows={3}
              maxLength={800}
              className="field mt-4 resize-none !text-sm"
              placeholder="What changed in this area between the two acquisitions?"
              aria-label="Question for the analyst"
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {SUGGESTIONS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => {
                    setQuestion(item);
                    void ask(item);
                  }}
                  className="border border-mist/15 px-2.5 py-1 text-[11px] text-mist/60 transition-colors hover:border-signal/40 hover:text-signal"
                >
                  {item}
                </button>
              ))}
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <p className="mono text-[8px] leading-relaxed text-mist/40">
                {aoi.label} · {shortDate(before.start)} → {shortDate(after.end)} · {indices.map((i) => INDEX_LABEL[i]).join(" / ")}
              </p>
              <button type="button" onClick={() => void ask()} disabled={loading} className="btn btn-primary">
                {loading ? (
                  <>
                    <Loader2 size={13} className="animate-spin" /> reading pixels
                  </>
                ) : (
                  <>
                    <Sparkles size={13} /> generate brief
                  </>
                )}
              </button>
            </div>
          </div>

          {error && <ErrorPanel message={error.message} hint={error.hint} onRetry={() => void ask()} />}

          {loading && (
            <div className="border border-mist/15 bg-deep/20 p-8">
              <div className="flex items-center gap-3">
                <Loader2 size={16} className="animate-spin text-signal" />
                <p className="text-sm text-mist/70">
                  Recomputing the comparison for this area, then grounding the narrative in those numbers.
                </p>
              </div>
              <div className="mt-6 space-y-3">
                {[92, 78, 86, 64].map((width, index) => (
                  <div
                    key={width}
                    className="h-2 animate-pulse bg-mist/10"
                    style={{ width: `${width}%`, animationDelay: `${index * 120}ms` }}
                  />
                ))}
              </div>
            </div>
          )}

          {insight && !loading && (
            <article className="border border-mist/15 bg-deep/20">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-mist/10 px-6 py-4">
                <div className="flex items-center gap-3">
                  <span
                    className="mono border px-2 py-1 text-[8px]"
                    style={{
                      color: insight.ai_generated ? "var(--color-signal)" : "var(--color-mist)",
                      borderColor: insight.ai_generated ? "rgba(56,221,242,0.4)" : "rgba(182,184,209,0.3)",
                    }}
                  >
                    {insight.ai_generated ? "language model" : "deterministic"}
                  </span>
                  <span className="mono text-[8px] text-mist/40">{insight.engine}</span>
                </div>
                <span className="mono flex items-center gap-2 text-[8px] text-pulse">
                  confidence · {insight.confidence.level}
                </span>
              </div>

              <div className="space-y-7 px-6 py-6">
                <div>
                  <Quote size={16} className="text-signal/40" />
                  <p className="mt-3 font-display text-[1.35rem] leading-snug text-paper">{insight.summary}</p>
                </div>

                <Block title="Key findings" items={insight.key_findings} tone="var(--color-pulse)" />
                <Block title="Numeric observations" items={insight.numeric_observations} tone="var(--color-signal)" mono />
                <Block title="Hypotheses, not conclusions" items={insight.hypotheses} tone="var(--color-alert)" />
                <Block title="Limitations" items={insight.limitations} tone="var(--color-mist)" />
                <Block title="Recommended next steps" items={insight.next_steps} tone="var(--color-pulse)" />

                <p className="border-t border-mist/10 pt-4 text-xs leading-relaxed text-mist/45">
                  {insight.grounding_note}
                </p>
              </div>
            </article>
          )}

          {!insight && !loading && !error && (
            <div className="grid place-items-center border border-dashed border-mist/15 px-6 py-16 text-center">
              <p className="font-display text-xl text-paper">No brief yet</p>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-mist/60">
                Generate a brief to see the summary, numeric observations and next steps for{" "}
                {aoi.label}.
              </p>
            </div>
          )}
        </section>

        <aside className="space-y-5">
          <div className="border border-mist/15 bg-deep/25 p-5">
            <p className="mono text-[9px] text-signal/70">grounding numbers</p>
            {result ? (
              <>
                <div className="mt-4 space-y-3">
                  {Object.entries(result.deltas).map(([name, delta]) => (
                    <div key={name} className="flex items-baseline justify-between border-b border-mist/10 pb-2">
                      <span className="mono text-[8px] text-mist/50">{INDEX_LABEL[name] ?? name}</span>
                      <span className="font-mono text-xs text-paper tabular-nums">
                        {fmt(delta.mean_before, 3)} → {fmt(delta.mean_after, 3)}
                      </span>
                    </div>
                  ))}
                </div>
                <dl className="mt-4 space-y-2">
                  <Row label="area" value={km2(result.location.area_km2)} />
                  <Row label="changed" value={result.change ? km2(result.change.stats.changed_area_km2) : "—"} />
                  <Row label="changed share" value={result.change ? pct(result.change.stats.changed_percent_of_valid, 1) : "—"} />
                  <Row label="valid coverage" value={pct(result.data_quality.min_valid_percent, 0)} />
                  <Row label="confidence" value={result.data_quality.confidence} />
                </dl>
              </>
            ) : (
              <p className="mt-4 text-xs leading-relaxed text-mist/55">
                A brief triggers its own comparison, so numbers will appear here once it completes.{" "}
                <Link to="/explore" className="text-signal hover:text-pulse">
                  Or run one first.
                </Link>
              </p>
            )}
          </div>

          <div className="border border-mist/15 bg-abyss/60 p-5">
            <p className="mono text-[9px] text-alert/80">what the model may not do</p>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-mist/60">
              <li>— Invent measurements, dates or place names.</li>
              <li>— State deforestation, fire or flooding as fact.</li>
              <li>— Hide low valid-pixel coverage behind confident language.</li>
            </ul>
            <p className="mono mt-4 text-[8px] leading-relaxed text-mist/35">
              The prompt is enforced server-side; when no LLM is configured a deterministic summary is
              returned and labelled as such.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Block({ title, items, tone, mono = false }: { title: string; items: string[]; tone: string; mono?: boolean }) {
  if (!items || items.length === 0) return null;
  return (
    <div>
      <p className="mono text-[8px]" style={{ color: tone }}>
        {title}
      </p>
      <ul className="mt-3 space-y-2">
        {items.map((item) => (
          <li
            key={item}
            className={`flex gap-3 text-sm leading-relaxed text-mist/75 ${mono ? "font-mono text-[12px]" : ""}`}
          >
            <span className="mt-2 h-1 w-1 shrink-0 rounded-full" style={{ background: tone }} />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="mono text-[8px] text-mist/40">{label}</dt>
      <dd className="font-mono text-[11px] text-paper/85">{value}</dd>
    </div>
  );
}
