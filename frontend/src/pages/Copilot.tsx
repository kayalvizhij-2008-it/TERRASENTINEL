import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BrainCircuit, Database, Loader2, Send, ShieldCheck, Sparkles } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import { ErrorPanel } from "../components/ui/State";
import { ApiError, copilotAsk } from "../lib/api";
import type { CopilotResponse } from "../lib/types";

const STARTERS = [
  "Which location has the highest risk right now?",
  "What are the current early warnings?",
  "Forecast the risk for the next four weeks.",
  "Which hotspots are emerging?",
  "Is the overall trend improving or worsening?",
  "Tell me about Yamuna River",
];

interface Entry {
  id: number;
  role: "user" | "copilot";
  text: string;
  response?: CopilotResponse;
}

export default function Copilot() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ message: string; hint?: string } | null>(null);
  const nextId = useRef(1);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [entries, loading]);

  const ask = async (text?: string) => {
    const question = (text ?? input).trim();
    if (question.length < 3) {
      setError({ message: "Enter a question of at least three characters." });
      return;
    }
    setError(null);
    setInput("");
    setEntries((list) => [...list, { id: nextId.current++, role: "user", text: question }]);
    setLoading(true);
    try {
      const payload = await copilotAsk(question);
      setEntries((list) => [
        ...list,
        { id: nextId.current++, role: "copilot", text: payload.answer, response: payload },
      ]);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setError({
        message: apiErr?.message ?? "The copilot could not answer. Try again.",
        hint: apiErr?.hint ?? "The copilot reads stored platform data only.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <PageHeader
        index="12"
        kicker="Earth Intelligence Copilot"
        title="Ask the data a direct question."
        description="Ask about risk, hotspots, warnings, trends or a place. The copilot reads the stored platform records, answers from them, and shows the numbers and endpoint behind every claim."
        aside={
          <div className="inline-flex items-center gap-2 border border-mist/15 bg-deep/30 px-4 py-3">
            <ShieldCheck size={14} className="text-pulse" />
            <span className="mono text-[8px] text-mist/60">deterministic · cites its sources</span>
          </div>
        }
      />

      <div className="mx-auto grid max-w-[1560px] gap-6 px-5 py-8 md:px-8 lg:grid-cols-[1fr_320px]">
        <section className="flex min-h-[560px] flex-col border border-mist/15 bg-deep/20">
          <div className="flex-1 space-y-5 overflow-y-auto p-5 md:p-6" aria-live="polite">
            {entries.length === 0 && !loading && (
              <div className="grid h-full place-items-center py-10 text-center">
                <div className="max-w-lg">
                  <BrainCircuit size={28} className="mx-auto text-signal" />
                  <p className="mt-4 font-display text-2xl text-paper">Start with a question</p>
                  <p className="mt-2 text-sm leading-relaxed text-mist/60">
                    The copilot answers from stored monitoring locations, water-quality readings,
                    hotspots, community reports, forecasts and early warnings. Pick a starter below
                    or type your own.
                  </p>
                </div>
              </div>
            )}

            {entries.map((entry) =>
              entry.role === "user" ? (
                <div key={entry.id} className="flex justify-end">
                  <p className="max-w-[85%] border border-signal/30 bg-signal/10 px-4 py-3 text-sm text-paper">
                    {entry.text}
                  </p>
                </div>
              ) : (
                <article key={entry.id} className="border border-mist/15 bg-abyss/50 p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mono border border-signal/40 px-2 py-1 text-[8px] text-signal">
                      {entry.response?.intent}
                    </span>
                    <span className="mono text-[8px] text-mist/45">{entry.response?.engine}</span>
                  </div>
                  <p className="mt-3 font-display text-lg leading-snug text-paper">{entry.text}</p>

                  {entry.response?.bullets && entry.response.bullets.length > 0 && (
                    <ul className="mt-4 space-y-2">
                      {entry.response.bullets.map((bullet) => (
                        <li key={bullet} className="flex gap-3 text-sm leading-relaxed text-mist/75">
                          <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-pulse" />
                          <span>{bullet}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {entry.response?.evidence && entry.response.evidence.length > 0 && (
                    <div className="mt-5 border-t border-mist/10 pt-4">
                      <p className="mono text-[8px] text-signal/70">evidence</p>
                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        {entry.response.evidence.map((item) => (
                          <div key={`${item.label}-${item.source}`} className="border border-mist/10 bg-deep/25 px-3 py-2">
                            <p className="mono text-[8px] text-mist/45">{item.label}</p>
                            <p className="mt-1 text-sm text-paper/90">{item.value}</p>
                            <p className="mono mt-1 text-[8px] text-signal/60">{item.source}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {entry.response && (
                    <p className="mono mt-4 text-[8px] leading-relaxed text-mist/40">
                      {entry.response.grounding_note}
                    </p>
                  )}
                </article>
              ),
            )}

            {loading && (
              <div className="flex items-center gap-3 border border-mist/15 bg-abyss/40 p-5">
                <Loader2 size={15} className="animate-spin text-signal" />
                <p className="text-sm text-mist/70">Reading stored records and evidence…</p>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <div className="border-t border-mist/10 p-4 md:p-5">
            {error && (
              <div className="mb-4">
                <ErrorPanel message={error.message} hint={error.hint} />
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {STARTERS.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  disabled={loading}
                  onClick={() => void ask(starter)}
                  className="border border-mist/15 px-2.5 py-1 text-[11px] text-mist/65 transition-colors hover:border-signal/40 hover:text-signal disabled:opacity-50"
                >
                  {starter}
                </button>
              ))}
            </div>
            <form
              className="mt-4 flex gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                void ask();
              }}
            >
              <input
                value={input}
                onChange={(event) => setInput(event.target.value.slice(0, 500))}
                maxLength={500}
                placeholder="Ask about risk, a place, a trend or an alert…"
                aria-label="Question for the copilot"
                className="field flex-1"
              />
              <button type="submit" disabled={loading} className="btn btn-primary shrink-0">
                {loading ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                Ask
              </button>
            </form>
          </div>
        </section>

        <aside className="space-y-5">
          <div className="border border-mist/15 bg-deep/25 p-5">
            <div className="flex items-center gap-2">
              <Sparkles size={14} className="text-signal" />
              <p className="mono text-[9px]">what it reads</p>
            </div>
            <ul className="mt-4 space-y-2 text-xs leading-relaxed text-mist/65">
              <li>— Risk ranking across monitored locations</li>
              <li>— Water-quality readings and reference bands</li>
              <li>— Pollution hotspots and community reports</li>
              <li>— Weekly risk trend and 4-week projection</li>
              <li>— Early warnings generated from the above</li>
            </ul>
            <p className="mt-4 text-xs leading-relaxed text-mist/45">
              It does not run satellite processing. For pixel-level change analysis, use{" "}
              <Link to="/explore" className="text-signal hover:text-pulse">
                Earth Explorer
              </Link>{" "}
              or{" "}
              <Link to="/insights" className="text-signal hover:text-pulse">
                AI Insights
              </Link>
              .
            </p>
          </div>

          <div className="border border-mist/15 bg-abyss/60 p-5">
            <div className="flex items-center gap-2">
              <Database size={13} className="text-pulse" />
              <p className="mono text-[9px] text-alert/80">ground rules</p>
            </div>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-mist/60">
              <li>— No language model is called, so it cannot invent figures.</li>
              <li>— Every answer lists the numbers it used and their endpoint.</li>
              <li>— Forecast answers are labelled as projections, not observations.</li>
              <li>— Sample data stays labelled as sample data.</li>
            </ul>
          </div>

          <div className="border border-mist/15 bg-abyss/60 p-5">
            <p className="mono text-[9px] text-signal/70">related tools</p>
            <ul className="mt-3 space-y-2 text-sm text-mist/70">
              <li>
                <Link to="/forecast" className="transition-colors hover:text-pulse">
                  Predictive risk forecast →
                </Link>
              </li>
              <li>
                <Link to="/early-warning" className="transition-colors hover:text-pulse">
                  Early warning system →
                </Link>
              </li>
              <li>
                <Link to="/intelligence" className="transition-colors hover:text-pulse">
                  Explainable risk intelligence →
                </Link>
              </li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
