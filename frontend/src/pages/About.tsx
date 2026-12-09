import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Database, ExternalLink, ShieldAlert } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import { HERO_PROVIDERS } from "../lib/providers";
import { Reveal, Rule } from "../components/ui/TextReveal";
import { api } from "../lib/api";
import type { HealthResponse } from "../lib/types";

const LIMITATIONS = [
  {
    title: "Optical satellites cannot see through cloud",
    body: "Every statistic here describes only valid, cloud-free pixels. A cloudy region biases the mean and lowers confidence; the interface reports valid coverage on every result.",
  },
  {
    title: "A single date is a snapshot, not a baseline",
    body: "Two acquisitions a year apart mix real land-cover change with phenology, rainfall, sun angle and sensor geometry. Treat a delta as a candidate, then test it against a seasonal baseline.",
  },
  {
    title: "Indices are proxies",
    body: "NDVI saturates over dense canopy and confuses bare soil with built-up surfaces. NDWI is sensitive to wet soil. MNDWI handles built-up surroundings better but is not a water mask by itself.",
  },
  {
    title: "Resolution sets the floor",
    body: "Sentinel-2 is 10–20 m per pixel; Landsat is 30 m. Features smaller than a few pixels — a road, a small clearing, a narrow channel — may not register at all.",
  },
  {
    title: "Change classes are thresholded heuristics",
    body: "The 0.10 NDVI / 0.08 water thresholds are configurable defaults, not calibrated event detectors. They flag candidates for investigation; they do not confirm deforestation, drought or flooding.",
  },
  {
    title: "No ground truth is attached",
    body: "TerraSentinel does not validate against field surveys. Any operational decision should combine these indicators with land-use records, higher-resolution imagery and local observation.",
  },
];

const ENDPOINTS = [
  { method: "GET", path: "/api/health", note: "service, database and provider status" },
  { method: "POST", path: "/api/comparison", note: "two-window index comparison + change classes" },
  { method: "POST", path: "/api/change-detection", note: "change classes only, from the same engine" },
  { method: "POST", path: "/api/indicators/{ndvi|ndwi|mndwi}", note: "single index for one window" },
  { method: "POST", path: "/api/indicators/timeseries", note: "one acquisition per month" },
  { method: "POST", path: "/api/insights", note: "grounded narrative for a comparison" },
  { method: "POST", path: "/api/reports/generate", note: "PDF report from computed statistics" },
  { method: "GET", path: "/api/reports/{id}/download", note: "PDF bytes" },
  { method: "POST", path: "/api/imagery/search", note: "STAC scene discovery" },
  { method: "POST", path: "/api/imagery/process", note: "true colour / false colour rendering" },
  { method: "GET", path: "/api/locations/search", note: "place lookup with offline gazetteer" },
];

export default function About() {
  const [health, setHealth] = useState<HealthResponse | null>(null);

  useEffect(() => {
    api
      .health()
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  return (
    <div>
      <PageHeader
        index="08"
        kicker="Method & provenance"
        title="Built to be checked."
        description="TerraSentinel is an interface over public Earth-observation data. This page states exactly which providers it reads, how the numbers are derived, and where the method stops being reliable."
        aside={
          <div className="inline-flex items-center gap-2 border border-mist/15 bg-deep/30 px-4 py-3">
            <Database size={14} className="text-signal" />
            <span className="mono text-[8px] text-mist/60">
              {health ? `${health.database.engine} · ${health.status}` : "checking api"}
            </span>
          </div>
        }
      />

      <div className="mx-auto max-w-[1560px] px-5 py-8 md:px-8">
        <section className="grid gap-10 py-8 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <p className="mono text-[9px] text-signal/70">premise</p>
            <h2 className="display mt-4 text-[clamp(1.8rem,3.4vw,2.8rem)] text-paper">
              Environmental dashboards usually ask for trust. This one shows its inputs.
            </h2>
          </div>
          <div className="space-y-4 text-[15px] leading-relaxed text-mist/70">
            <p>
              A request starts with a coordinate and two date windows. The backend queries a STAC
              catalogue for Sentinel-2 L2A scenes, picks the one with the lowest cloud cover that
              intersects the area of interest, and reads only that bounding box from the public
              cloud-optimised GeoTIFF.
            </p>
            <p>
              Reflectance is scaled per collection, the scene classification layer masks cloud,
              shadow, cirrus and snow, and the index maths runs on NumPy arrays. Statistics are
              computed over valid pixels only, with area derived from the pixel footprint.
            </p>
            <p>
              The AI layer never computes anything. It receives the closed set of numbers this
              pipeline produced and is instructed to explain them, mark hypotheses as hypotheses,
              and surface low valid-pixel coverage rather than hiding it.
            </p>
          </div>
        </section>

        <Rule className="my-6" />

        {/* ── Problem ─────────────────────────────────────────── */}
        <section className="py-10">
          <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr]">
            <div>
              <p className="mono text-[9px] text-alert/80">the problem</p>
              <h2 className="display mt-4 text-[clamp(1.8rem,3.4vw,2.8rem)] text-paper">
                Environmental evidence is fragmented, late and hard to trust.
              </h2>
            </div>
            <div className="space-y-4 text-[15px] leading-relaxed text-mist/70">
              <p>
                Satellite archives, laboratory sheets, regulator reports and community complaints
                rarely meet in the same place. By the time a pollution pattern is confirmed, the
                season — or the river — has moved on.
              </p>
              <p>
                Dashboards that do exist usually present numbers without provenance: no source, no
                threshold, no confidence. Communities cannot act on a number they cannot check, and
                authorities cannot prioritise what they cannot compare.
              </p>
              <p>
                TerraSentinel addresses both halves of that gap — a satellite change engine that
                shows its pixels, and a monitoring network that turns readings, hotspots and field
                reports into explainable risk.
              </p>
            </div>
          </div>
        </section>

        {/* ── Technology ──────────────────────────────────────── */}
        <section className="border-t border-mist/10 py-12">
          <p className="mono text-[9px] text-signal/70">technology</p>
          <p className="mt-3 font-display text-2xl text-paper">Two stacks, one contract.</p>
          <div className="mt-6 grid gap-6 md:grid-cols-2">
            <div className="border border-mist/15 bg-deep/20 p-6">
              <p className="mono text-[9px] text-pulse/70">frontend</p>
              <ul className="mt-3 space-y-1.5 text-sm text-mist/65">
                <li>React 19 + TypeScript on Vite 7</li>
                <li>Tailwind v4 design tokens</li>
                <li>Recharts for every graph</li>
                <li>MapLibre GL for interactive maps</li>
                <li>Framer Motion + GSAP for motion</li>
              </ul>
            </div>
            <div className="border border-mist/15 bg-deep/20 p-6">
              <p className="mono text-[9px] text-signal/70">backend</p>
              <ul className="mt-3 space-y-1.5 text-sm text-mist/65">
                <li>FastAPI + Pydantic v2</li>
                <li>SQLAlchemy persistence (SQLite → PostgreSQL)</li>
                <li>scikit-learn risk classifier for the AI layer</li>
                <li>NumPy raster maths + ReportLab PDF output</li>
                <li>OpenAPI contract shared by both halves</li>
              </ul>
            </div>
          </div>
        </section>

        {/* ── Methodology ─────────────────────────────────────── */}
        <section className="border-t border-mist/10 py-12">
          <div className="grid gap-10 lg:grid-cols-[0.7fr_1.3fr]">
            <div>
              <p className="mono text-[9px] text-signal/70">methodology</p>
              <p className="mt-3 font-display text-2xl text-paper">How the risk score is built.</p>
              <p className="mt-4 text-sm leading-relaxed text-mist/60">
                The composite score is deterministic and inspectable at every step — no black box
                between the readings and the number on the dashboard.
              </p>
            </div>
            <ol className="divide-y divide-mist/10 border-t border-mist/10">
              {[
                {
                  title: "Threshold exceedances",
                  body: "Each water-quality reading is compared with its configurable reference threshold (warn / critical, with direction). Exceedances are counted per parameter and per location.",
                },
                {
                  title: "Weighted index",
                  body: "Exceedances, parameter severity and hotspot severity feed a weighted 0–100 index per location; the dashboard aggregates locations into the overall score and grade letter.",
                },
                {
                  title: "Anomaly detection",
                  body: "Readings that deviate from the local distribution are flagged as anomalies, which raise the score and mark emerging hotspots and report clusters.",
                },
                {
                  title: "Trend",
                  body: "The daily series is compared with the previous window to label the trend improving, worsening or stable, and to report change_vs_previous.",
                },
              ].map((step, index) => (
                <li key={step.title} className="grid gap-3 py-6 sm:grid-cols-[auto_11rem_1fr] sm:items-baseline sm:gap-6">
                  <span className="mono text-[9px] text-signal/60">{String(index + 1).padStart(2, "0")}</span>
                  <span className="font-display text-lg text-paper">{step.title}</span>
                  <span className="text-sm leading-relaxed text-mist/65">{step.body}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ── Data & limitations ──────────────────────────────── */}
        <section className="border-t border-mist/10 py-12">
          <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr]">
            <div>
              <p className="mono text-[9px] text-alert/80">data &amp; limitations</p>
              <h2 className="display mt-4 text-[clamp(1.6rem,3vw,2.4rem)] text-paper">
                What this dataset is — and is not.
              </h2>
            </div>
            <div className="space-y-4 text-[15px] leading-relaxed text-mist/70">
              <p>
                <strong className="text-paper">The environmental half runs on a synthetic
                demonstration dataset.</strong>{" "}Locations, water-quality readings, hotspots,
                alerts and reports are simulated and labelled as such on every view. They exist to
                exercise the platform, not to describe any real river, aquifer or city.
              </p>
              <p>
                <strong className="text-paper">Thresholds are configurable references, not
                regulatory limits.</strong> The warn and critical values shown next to each
                parameter are defaults chosen for the demo; changing them changes the label, not
                the world.
              </p>
              <p>
                <strong className="text-paper">No scientific validation is claimed.</strong>{" "}
                Nothing here has been peer-reviewed, calibrated against field surveys, or certified
                for operational use. It is decision support for demonstration purposes.
              </p>
              <p>
                The satellite half has its own limits — cloud cover, revisit time, index saturation
                and resolution. They are listed in full under{" "}
                <a href="#limits" className="text-signal hover:text-pulse">
                  known limitations
                </a>
                .
              </p>
            </div>
          </div>
        </section>

        {/* ── Expected impact ─────────────────────────────────── */}
        <section className="border-t border-mist/10 py-12">
          <p className="mono text-[9px] text-pulse/80">expected impact</p>
          <p className="mt-3 max-w-3xl font-display text-2xl leading-snug text-paper">
            Shorter distance between noticing a problem and acting on it.
          </p>
          <div className="mt-7 grid gap-px bg-mist/15 md:grid-cols-3">
            {[
              {
                title: "For communities",
                body: "A single desk where a report becomes evidence: status tracked, correlated with nearby hotspots, and visible to the people who can verify it.",
              },
              {
                title: "For responders",
                body: "Prioritised, explainable risk instead of an inbox of complaints — the score, its contributing factors and a recommended action arrive together.",
              },
              {
                title: "For the public record",
                body: "A shared, exportable timeline of environmental risk that anyone can check against the source data rather than take on trust.",
              },
            ].map((item, index) => (
              <div key={item.title} className="bg-ink p-6">
                <p className="mono text-[8px] text-mist/40">{String(index + 1).padStart(2, "0")}</p>
                <p className="mt-3 font-display text-base text-paper">{item.title}</p>
                <p className="mt-2 text-xs leading-relaxed text-mist/60">{item.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="py-10">
          <p className="mono text-[9px] text-signal/70">data sources</p>
          <div className="mt-5 grid gap-px bg-mist/15 md:grid-cols-2 xl:grid-cols-4">
            {HERO_PROVIDERS.map((provider) => (
              <div key={provider.name} className="bg-ink p-6">
                <div className="flex items-center justify-between">
                  <span className="mono text-[8px] text-pulse/70">{provider.role}</span>
                  {provider.href && (
                    <a
                      href={provider.href}
                      target="_blank"
                      rel="noreferrer"
                      className="text-mist/40 transition-colors hover:text-signal"
                      aria-label={`${provider.name} documentation`}
                    >
                      <ExternalLink size={12} />
                    </a>
                  )}
                </div>
                <p className="mt-3 font-display text-base leading-tight text-paper">{provider.name}</p>
                <p className="mt-2 text-xs leading-relaxed text-mist/55">{provider.detail}</p>
                <p className="mono mt-4 text-[8px] text-mist/30">{provider.collection}</p>
              </div>
            ))}
          </div>
          <p className="mono mt-4 text-[8px] leading-relaxed text-mist/35">
            All providers used here are open and keyless. Sentinel Hub rendering and a language model are
            optional and only activate when server-side credentials are configured.
          </p>
        </section>

        <section id="limits" className="border-t border-mist/10 py-12">
          <div className="flex items-center gap-3">
            <ShieldAlert size={16} className="text-alert" />
            <p className="mono text-[9px] text-alert/80">known limitations</p>
          </div>
          <div className="mt-6 grid gap-px bg-mist/10 md:grid-cols-2 xl:grid-cols-3">
            {LIMITATIONS.map((item, index) => (
              <Reveal key={item.title} delay={index * 0.04} className="bg-ink">
                <div className="h-full p-6">
                  <p className="mono text-[8px] text-mist/30">{String(index + 1).padStart(2, "0")}</p>
                  <p className="mt-3 font-display text-base text-paper">{item.title}</p>
                  <p className="mt-2 text-xs leading-relaxed text-mist/60">{item.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        <section className="border-t border-mist/10 py-12">
          <div className="grid gap-10 lg:grid-cols-[0.7fr_1.3fr]">
            <div>
              <p className="mono text-[9px] text-signal/70">http api</p>
              <p className="mt-3 font-display text-2xl text-paper">Open endpoints behind this interface.</p>
              <a
                href="/api/docs"
                target="_blank"
                rel="noreferrer"
                className="mono mt-4 inline-flex items-center gap-2 text-[9px] text-signal hover:text-pulse"
              >
                interactive swagger docs <ArrowUpRight size={12} />
              </a>
              <p className="mono mt-6 text-[8px] leading-relaxed text-mist/35">
                Requests are rate limited per client. Satellite processing is expensive, so responses
                are cached briefly and repeat calls are served from memory.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left">
                <thead>
                  <tr className="border-b border-mist/20">
                    {["method", "path", "purpose"].map((heading) => (
                      <th key={heading} className="mono py-2 pr-4 text-[8px] font-normal text-mist/40">
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ENDPOINTS.map((endpoint) => (
                    <tr key={`${endpoint.method}-${endpoint.path}`} className="border-b border-mist/[0.07]">
                      <td className="py-2.5 pr-4">
                        <span
                          className="mono text-[8px]"
                          style={{ color: endpoint.method === "GET" ? "var(--color-signal)" : "var(--color-pulse)" }}
                        >
                          {endpoint.method}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-[11px] text-paper/85">{endpoint.path}</td>
                      <td className="py-2.5 pr-4 text-xs text-mist/55">{endpoint.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="border-t border-mist/10 py-12">
          <div className="grid gap-6 md:grid-cols-3">
            {[
              {
                title: "Frontend",
                items: ["React 19 + TypeScript", "Vite 7 + Tailwind v4", "GSAP ScrollTrigger + R3F", "MapLibre GL + Recharts"],
              },
              {
                title: "Backend",
                items: ["FastAPI + Pydantic v2", "SQLAlchemy (SQLite / PostGIS)", "scikit-learn risk pipeline", "NumPy raster maths", "ReportLab PDF output"],
              },
              {
                title: "Data access",
                items: ["STAC catalogue search", "HTTP range reads on COGs", "SCL / QA_PIXEL cloud masks", "No API keys required"],
              },
            ].map((column) => (
              <div key={column.title}>
                <p className="mono text-[9px] text-signal/60">{column.title}</p>
                <ul className="mt-3 space-y-1.5">
                  {column.items.map((item) => (
                    <li key={item} className="text-sm text-mist/65">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section className="py-14">
          <Link
            to="/explore"
            className="group flex flex-wrap items-center justify-between gap-4 border border-mist/15 bg-deep/20 px-6 py-6 transition-colors hover:border-signal/40"
          >
            <div>
              <p className="mono text-[9px] text-signal/70">next</p>
              <p className="mt-2 font-display text-2xl text-paper">Test the method on a place you know.</p>
            </div>
            <ArrowUpRight className="text-mist/40 transition-colors group-hover:text-pulse" size={22} />
          </Link>
        </section>
      </div>
    </div>
  );
}
