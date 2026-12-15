import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useReducedMotion } from "framer-motion";
import { ArrowRight, ArrowUpRight, Brain, Cpu, History, Layers, MapPin, Megaphone, Radar, Radio, Users } from "lucide-react";
import EarthScene from "../components/three/EarthScene";
import ParallaxImage from "../components/ui/ParallaxImage";
import TextReveal, { Kicker, Reveal, Rule } from "../components/ui/TextReveal";
import { api, dashboard } from "../lib/api";
import type { DashboardPayload, HealthResponse } from "../lib/types";

gsap.registerPlugin(ScrollTrigger);

const INDEXES = [
  {
    code: "NDVI",
    formula: "(NIR − Red) / (NIR + Red)",
    tone: "#B9D66B",
    body: "Vegetation vigour from Sentinel-2 B08 and B04. Separates canopy from bare soil, built-up land and water.",
  },
  {
    code: "NDWI",
    formula: "(Green − NIR) / (Green + NIR)",
    tone: "#56BDAA",
    body: "Open surface water from B03 and B08. Used for flood extent, reservoir change and shoreline movement.",
  },
  {
    code: "MNDWI",
    formula: "(Green − SWIR) / (Green + SWIR)",
    tone: "#78966A",
    body: "Water with improved built-up discrimination from B03 and B11. The sturdier choice near cities and ports.",
  },
];

const PIPELINE = [
  { title: "Search", body: "STAC catalogue queries for every Sentinel-2 L2A and Landsat C2 scene intersecting your area and dates." },
  { title: "Select", body: "The least-cloudy acquisition per window wins, with cloud masking from the SCL / QA_PIXEL band." },
  { title: "Window", body: "Only your bounding box is streamed from the public cloud-optimised GeoTIFF — never the full 100 km tile." },
  { title: "Compute", body: "Reflectance is scaled, resampled once, and NDVI / NDWI / MNDWI are evaluated in NumPy." },
  { title: "Explain", body: "Change classes are thresholded; every sentence of narrative is grounded in those computed numbers." },
];

const FEATURES = [
  {
    icon: Users,
    title: "Community-to-Community Pollution Intelligence",
    body: "Field reports from one community become signal for the next: every submission is validated, geo-tagged and correlated with nearby hotspots.",
  },
  {
    icon: Radar,
    title: "Early Pollution Pattern Detection",
    body: "Threshold exceedances, anomalies and report clusters are surfaced as emerging patterns before they become incidents.",
  },
  {
    icon: Brain,
    title: "Explainable AI",
    body: "A scikit-learn risk pipeline returns its contributing factors with signed contributions — you see why a score moved, not just the number.",
  },
  {
    icon: History,
    title: "Environmental Risk Timeline",
    body: "Daily composite risk scores build a trend line, so improving, worsening and stable periods are visible at a glance.",
  },
  {
    icon: Megaphone,
    title: "Community Action Intelligence",
    body: "Each analysis ends in concrete next steps — verification, lab testing, authority reporting or community follow-up — ranked by priority.",
  },
  {
    icon: MapPin,
    title: "Geographic Risk Intelligence",
    body: "Locations, hotspots and reports share one interactive map with severity filters, so risk is always anchored to a place.",
  },
];

export default function Landing() {
  const pinned = useRef<HTMLDivElement>(null);
  const progress = useRef(0);
  const reduce = useReducedMotion();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [env, setEnv] = useState<DashboardPayload | null>(null);
  const [envLoading, setEnvLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    dashboard()
      .then((payload) => {
        if (alive) setEnv(payload);
      })
      .catch(() => {
        if (alive) setEnv(null);
      })
      .finally(() => {
        if (alive) setEnvLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    api
      .health()
      .then((payload) => {
        if (alive) setHealth(payload);
      })
      .catch(() => {
        if (alive) setHealth(null);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (reduce || !pinned.current) return;
    const element = pinned.current;
    const ctx = gsap.context(() => {
      const timeline = gsap.timeline({
        scrollTrigger: {
          trigger: element,
          start: "top top",
          end: "+=220%",
          pin: true,
          scrub: 0.7,
          anticipatePin: 1,
          onUpdate: (self) => {
            progress.current = self.progress;
          },
        },
      });

      timeline
        .to(".hero-panel-a", { opacity: 0, y: -40, duration: 0.45, ease: "power2.in" }, 0.55)
        .fromTo(
          ".hero-panel-b",
          { opacity: 0, y: 44 },
          { opacity: 1, y: 0, duration: 0.5, ease: "power2.out" },
          1.02,
        )
        .to(".hero-panel-b", { opacity: 0, y: -40, duration: 0.55, ease: "power2.in" }, 1.75)
        .fromTo(
          ".hero-panel-c",
          { opacity: 0, y: 44 },
          { opacity: 1, y: 0, duration: 0.6, ease: "power2.out" },
          2.36,
        );
    }, element);

    return () => ctx.revert();
  }, [reduce]);

  return (
    <div>
      {/* ── Pinned hero ─────────────────────────────────────────── */}
      <section ref={pinned} className="relative h-screen overflow-hidden bg-abyss">
        <EarthScene progress={progress} reduced={Boolean(reduce)} />

        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_55%_45%,transparent_8%,rgba(16,27,23,0.55)_70%)]" />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(8,14,28,0.94)_0%,rgba(8,14,28,0.72)_38%,rgba(8,14,28,0.18)_68%,rgba(8,14,28,0)_100%)]" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-ink to-transparent" />

        <div className="relative z-10 mx-auto flex h-full max-w-[1560px] flex-col justify-end px-5 pb-16 pt-24 md:px-8 md:pb-20">
          <div className="hero-panel-a max-w-3xl">
            <Kicker tone="pulse">Sentinel-2 · Landsat · NASA GIBS</Kicker>
            <h1 className="display mt-6 text-[clamp(2.6rem,7.2vw,6.4rem)] text-paper">
              The planet,
              <br />
              in real <span className="text-signal">numbers</span>.
            </h1>
            <p className="mt-6 max-w-xl text-[15px] leading-relaxed text-mist/75">
              TerraSentinel reads public Earth-observation pixels, computes vegetation and water
              indices, and explains what changed. No dashboards of invented figures — every value is
              derived from a satellite acquisition you can trace.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link to="/explore" className="btn btn-primary">
                Open the live map <ArrowRight size={14} />
              </Link>
              <Link to="/compare" className="btn btn-ghost">
                Compare two dates
              </Link>
            </div>
          </div>

          {!reduce && (
          <div className="hero-panel-b absolute inset-x-5 bottom-16 hidden max-w-3xl pl-0 opacity-0 md:inset-x-8 md:bottom-20 md:block">
            <Kicker>02 / Read the surface</Kicker>
            <h2 className="display mt-5 text-[clamp(2rem,4.6vw,3.8rem)] text-paper">
              Three indices.
              <br />
              One clear <span className="text-pulse">signal</span>.
            </h2>
            <div className="mt-7 grid gap-px border border-mist/15 bg-mist/15 sm:grid-cols-3">
              {INDEXES.map((item) => (
                <div key={item.code} className="bg-ink/85 p-4 backdrop-blur">
                  <p className="mono text-[9px]" style={{ color: item.tone }}>
                    {item.code}
                  </p>
                  <p className="mt-2 font-mono text-[10px] text-mist/55">{item.formula}</p>
                </div>
              ))}
            </div>
          </div>
          )}

          {!reduce && (
          <div className="hero-panel-c absolute inset-x-5 bottom-16 hidden max-w-3xl opacity-0 md:inset-x-8 md:bottom-20 md:block">
            <Kicker tone="alert">03 / Grounded intelligence</Kicker>
            <h2 className="display mt-5 text-[clamp(2rem,4.6vw,3.8rem)] text-paper">
              Pixels become
              <br />
              <span className="text-alert">decisions</span>.
            </h2>
            <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-mist/75">
              Change classes, area estimates in square kilometres, confidence from cloud-free
              coverage — then a written brief and a PDF report built from the same numbers.
            </p>
            <Link to="/insights" className="btn btn-primary mt-7">
              See an AI brief <ArrowUpRight size={14} />
            </Link>
          </div>
          )}
        </div>

        <div className="absolute inset-x-0 bottom-0 z-10 flex items-center justify-between border-t border-mist/10 px-5 py-3 md:px-8">
          <span className="mono text-[8px]">scroll to orbit</span>
          <div className="flex items-center gap-4">
            <span className="mono flex items-center gap-2 text-[8px]">
              <Radio size={10} className="text-pulse" />
              {health ? `${health.providers.llm?.status === "configured" ? "llm" : "rule-based"} insights` : "connecting"}
            </span>
            <span className="mono text-[8px]">{health?.database.engine ?? "api"} storage</span>
          </div>
        </div>
      </section>

      {/* ── Spec strip ──────────────────────────────────────────── */}
      <section className="border-y border-mist/10 bg-ink">
        <div className="mx-auto grid max-w-[1560px] grid-cols-2 divide-x divide-mist/10 px-0 md:grid-cols-4">
          {[
            { value: "10 m", label: "Sentinel-2 ground sample" },
            { value: "5 days", label: "constellation revisit" },
            { value: "3", label: "spectral indices computed" },
            { value: "0", label: "synthetic or hardcoded figures" },
          ].map((item) => (
            <div key={item.label} className="px-5 py-8 md:px-8">
              <p className="font-display text-3xl text-paper md:text-4xl">{item.value}</p>
              <p className="mono mt-3 text-[8px] leading-relaxed">{item.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Editorial intro ────────────────────────────────────── */}
      <section className="mx-auto max-w-[1560px] px-5 py-24 md:px-8 md:py-32">
        <div className="grid gap-12 md:grid-cols-[0.9fr_1.1fr] md:gap-20">
          <div>
            <Kicker>Observation, not estimation</Kicker>
            <TextReveal
              as="h2"
              text="A monitoring surface that shows its work."
              className="display mt-6 text-[clamp(2rem,4.4vw,3.6rem)] text-paper"
            />
          </div>
          <div className="space-y-6 text-[15px] leading-relaxed text-mist/75">
            <Reveal>
              <p>
                Most environmental dashboards show numbers with no provenance. TerraSentinel starts
                from the catalogue record: a scene identifier, an acquisition timestamp, a cloud
                cover percentage, and the pixel window it actually read.
              </p>
            </Reveal>
            <Reveal delay={0.08}>
              <p>
                The backend streams only the area you asked for from public cloud-optimised
                GeoTIFFs on AWS, applies the Sentinel-2 scene classification mask, and evaluates the
                index maths on reflectance. The frontend never invents a statistic to fill a card.
              </p>
            </Reveal>
            <Reveal delay={0.16}>
              <div className="grid gap-4 border-t border-mist/15 pt-6 sm:grid-cols-3">
                {[
                  { icon: Layers, title: "Windowed reads", body: "Bytes fetched on demand, not tiles downloaded." },
                  { icon: Cpu, title: "NumPy maths", body: "Indices and change classes on masked arrays." },
                  { icon: Radio, title: "Live provenance", body: "Scene IDs and dates travel with every answer." },
                ].map((item) => (
                  <div key={item.title}>
                    <item.icon size={16} className="text-signal" />
                    <p className="mt-3 font-display text-sm text-paper">{item.title}</p>
                    <p className="mt-1 text-xs leading-relaxed text-mist/55">{item.body}</p>
                  </div>
                ))}
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* ── Problem & solution ────────────────────────────────── */}
      <section className="border-b border-mist/10 bg-abyss">
        <div className="mx-auto max-w-[1560px] px-5 py-24 md:px-8 md:py-32">
          <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
            <div>
              <Kicker tone="alert">The problem</Kicker>
              <TextReveal
                as="h2"
                text="Pollution is detected too late, and rarely twice."
                className="display mt-6 text-[clamp(2rem,4.4vw,3.6rem)] text-paper"
              />
            </div>
            <div className="space-y-5 text-[15px] leading-relaxed text-mist/75">
              <Reveal>
                <p>
                  Communities, regulators and operators each keep their own fragments of
                  environmental evidence: a complaint here, a lab sheet there, a satellite image
                  nobody has compared. Signal arrives late, is hard to verify, and rarely travels
                  from the place that noticed it to the place that can act on it.
                </p>
              </Reveal>
              <Reveal delay={0.08}>
                <p>
                  The result is reactive monitoring — incidents are confirmed after they escalate,
                  trends are read after the season ends, and the public narrative fills the gap
                  where data should be.
                </p>
              </Reveal>
            </div>
          </div>

          <Rule className="my-14" />

          <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
            <div>
              <Kicker tone="pulse">The solution</Kicker>
              <TextReveal
                as="h2"
                text="Two halves of one watchtower."
                className="display mt-6 text-[clamp(2rem,4.4vw,3.6rem)] text-paper"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Reveal className="panel h-full p-6">
                <p className="mono text-[9px] text-signal/70">half 01 · satellite engine</p>
                <p className="mt-3 font-display text-lg text-paper">Read the surface from orbit.</p>
                <p className="mt-3 text-sm leading-relaxed text-mist/65">
                  Public Sentinel-2 and Landsat pixels are streamed on demand, turned into NDVI /
                  NDWI / MNDWI, compared across date windows, and written up as grounded briefs and
                  PDF reports — every number traceable to a scene.
                </p>
                <Link to="/explore" className="mono mt-4 inline-flex items-center gap-1 text-[9px] text-signal hover:text-pulse">
                  open the satellite explorer <ArrowUpRight size={11} />
                </Link>
              </Reveal>
              <Reveal delay={0.08} className="panel h-full p-6">
                <p className="mono text-[9px] text-pulse/70">half 02 · environmental network</p>
                <p className="mt-3 font-display text-lg text-paper">Watch water, risk and reports.</p>
                <p className="mt-3 text-sm leading-relaxed text-mist/65">
                  A monitoring network of locations, water-quality readings, pollution hotspots,
                  community reports and explainable risk scoring — mapped, charted and turned into
                  prioritised actions for the people on the ground.
                </p>
                <Link to="/dashboard" className="mono mt-4 inline-flex items-center gap-1 text-[9px] text-pulse hover:text-signal">
                  open the dashboard <ArrowUpRight size={11} />
                </Link>
              </Reveal>
            </div>
          </div>
        </div>
      </section>

      {/* ── Key features ─────────────────────────────────────── */}
      <section className="mx-auto max-w-[1560px] px-5 py-24 md:px-8 md:py-32">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <Kicker>Platform capabilities</Kicker>
            <TextReveal
              as="h2"
              text="What TerraSentinel does."
              className="display mt-5 text-[clamp(2rem,4.4vw,3.4rem)] text-paper"
            />
          </div>
          <Link to="/dashboard" className="mono flex items-center gap-2 text-[9px] text-signal hover:text-pulse">
            see it live <ArrowUpRight size={12} />
          </Link>
        </div>
        <Rule className="my-10" />
        <div className="grid gap-px bg-mist/15 md:grid-cols-2 xl:grid-cols-3">
          {FEATURES.map((feature, index) => (
            <Reveal key={feature.title} delay={index * 0.05} className="bg-ink">
              <div className="group h-full p-7 transition-colors hover:bg-deep/30">
                <div className="flex items-baseline justify-between">
                  <feature.icon size={20} className="text-signal" />
                  <span className="mono text-[8px] text-mist/40">{String(index + 1).padStart(2, "0")}</span>
                </div>
                <p className="mt-5 font-display text-lg leading-snug text-paper">{feature.title}</p>
                <p className="mt-3 text-sm leading-relaxed text-mist/65">{feature.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ── Parallax band ──────────────────────────────────────── */}
      <section className="relative">
        <ParallaxImage
          src="/textures/earth_atmos_2048.jpg"
          alt="Earth observed from orbit"
          className="h-[52vh] w-full md:h-[68vh]"
          strength={70}
        />
        <div className="absolute inset-0 z-10 mx-auto flex max-w-[1560px] items-end px-5 pb-10 md:px-8">
          <div className="max-w-xl">
            <Kicker tone="mist">Copernicus Sentinel-2 L2A</Kicker>
            <p className="display mt-4 text-[clamp(1.8rem,3.4vw,3rem)] text-paper">
              13 spectral bands, free and open, revisited every five days.
            </p>
          </div>
        </div>
      </section>

      {/* ── Indices ───────────────────────────────────────────── */}
      <section className="mx-auto max-w-[1560px] px-5 py-24 md:px-8 md:py-32">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <Kicker>Instruments</Kicker>
            <TextReveal
              as="h2"
              text="What we measure."
              className="display mt-5 text-[clamp(2rem,4.4vw,3.4rem)] text-paper"
            />
          </div>
          <Link to="/indicators" className="mono flex items-center gap-2 text-[9px] text-signal hover:text-pulse">
            open indicator lab <ArrowUpRight size={12} />
          </Link>
        </div>
        <Rule className="my-10" />
        <div className="grid gap-px bg-mist/15 md:grid-cols-3">
          {INDEXES.map((item, index) => (
            <Reveal key={item.code} delay={index * 0.07} className="bg-ink">
              <div className="group h-full p-7 transition-colors hover:bg-deep/30">
                <div className="flex items-baseline justify-between">
                  <span className="display text-3xl" style={{ color: item.tone }}>
                    {item.code}
                  </span>
                  <span className="mono text-[8px] text-mist/40">0{index + 1}</span>
                </div>
                <p className="mt-4 font-mono text-[11px] text-signal/70">{item.formula}</p>
                <p className="mt-5 text-sm leading-relaxed text-mist/70">{item.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ── Pipeline ──────────────────────────────────────────── */}
      <section className="border-y border-mist/10 bg-abyss">
        <div className="mx-auto max-w-[1560px] px-5 py-24 md:px-8 md:py-32">
          <div className="grid gap-14 lg:grid-cols-[0.8fr_1.2fr]">
            <div className="lg:sticky lg:top-28 lg:self-start">
              <Kicker tone="pulse">The pipeline</Kicker>
              <TextReveal
                as="h2"
                text="From catalogue query to written brief."
                className="display mt-6 text-[clamp(2rem,4.2vw,3.4rem)] text-paper"
              />
              <p className="mt-6 max-w-sm text-sm leading-relaxed text-mist/65">
                One request walks five deterministic stages. You can inspect the output of each in
                the interface, because they all travel in the same payload.
              </p>
            </div>
            <ol className="divide-y divide-mist/10 border-t border-mist/10">
              {PIPELINE.map((step, index) => (
                <Reveal key={step.title} delay={index * 0.05}>
                  <li className="grid gap-3 py-7 sm:grid-cols-[auto_9rem_1fr] sm:items-baseline sm:gap-6">
                    <span className="mono text-[9px] text-signal/60">{String(index + 1).padStart(2, "0")}</span>
                    <span className="font-display text-xl text-paper">{step.title}</span>
                    <span className="text-sm leading-relaxed text-mist/65">{step.body}</span>
                  </li>
                </Reveal>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* ── Live environmental statistics ─────────────────────── */}
      <section className="border-y border-mist/10 bg-abyss">
        <div className="mx-auto max-w-[1560px] px-5 py-16 md:px-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Kicker tone="pulse">Live from the monitoring API</Kicker>
            <span className="mono text-[8px] text-mist/45">
              {env ? `source · ${env.data_source}` : "loading dataset…"}
            </span>
          </div>
          <div className="mt-8 grid grid-cols-2 gap-px bg-mist/15 md:grid-cols-4">
            {(envLoading
              ? [
                  { key: "locs", label: "locations assessed" },
                  { key: "hots", label: "hotspots tracked" },
                  { key: "reps", label: "community reports" },
                  { key: "risk", label: "current risk score" },
                ]
              : [
                  { key: "locs", label: "locations assessed", value: env ? String(env.water_quality.locations_assessed) : "—" },
                  { key: "hots", label: "hotspots tracked", value: env ? String(env.hotspots.total) : "—" },
                  { key: "reps", label: "community reports", value: env ? String(env.reports.total) : "—" },
                  {
                    key: "risk",
                    label: "current risk score",
                    value: env ? `${env.overall.risk_score.toFixed(0)} / 100 · ${env.overall.risk_label}` : "—",
                  },
                ]
            ).map((item) => (
              <div key={item.key} className="bg-ink px-5 py-8 md:px-8">
                {"value" in item && item.value !== undefined ? (
                  <p className="font-display text-3xl text-paper md:text-4xl">{item.value}</p>
                ) : (
                  <span className="block h-9 w-24 animate-pulse bg-mist/15" aria-hidden />
                )}
                <p className="mono mt-3 text-[8px] leading-relaxed">{item.label}</p>
              </div>
            ))}
          </div>
          <p className="mono mt-5 text-[8px] leading-relaxed text-mist/45">
            {env
              ? `Sample/simulated data · ${env.disclaimer}`
              : "Numbers load from /api/dashboard — nothing on this strip is hard-coded. Sample/simulated dataset."}
          </p>
        </div>
      </section>

      {/* ── CTA ───────────────────────────────────────────────── */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 grid-lines opacity-40" />
        <div className="relative mx-auto max-w-[1560px] px-5 py-28 md:px-8 md:py-36">
          <div className="grid gap-10 md:grid-cols-[1.3fr_0.7fr] md:items-end">
            <div>
              <Kicker tone="alert">Start where you are</Kicker>
              <TextReveal
                as="h2"
                text="Pick a place on Earth. We will read it."
                className="display mt-6 text-[clamp(2.2rem,5.2vw,4.4rem)] text-paper"
              />
            </div>
            <div className="space-y-3">
              <Link to="/dashboard" className="btn btn-primary w-full justify-between">
                Open the dashboard <ArrowRight size={14} />
              </Link>
              <Link to="/community" className="btn btn-ghost w-full justify-between">
                File a community report <ArrowUpRight size={14} />
              </Link>
              <Link to="/explore" className="btn btn-ghost w-full justify-between">
                Explore the satellite map <ArrowRight size={14} />
              </Link>
              <Link to="/reports" className="btn btn-ghost w-full justify-between">
                Generate a PDF report <ArrowUpRight size={14} />
              </Link>
              <p className="mono pt-2 text-[8px] leading-relaxed text-mist/40">
                sample/simulated data labelled on every view · no account required · rate limited
                per client
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
