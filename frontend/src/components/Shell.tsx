import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { motion, useScroll, useSpring } from "framer-motion";
import { ChevronDown, Menu, X } from "lucide-react";

// Ten environmental intelligence modules, grouped to keep the bar clean.
const EXPLORE_LINKS = [
  { to: "/explore", label: "Earth Explorer", code: "02" },
  { to: "/indicators", label: "Climate Watch", code: "03" },
  { to: "/compare", label: "Land & Forest Intelligence", code: "04" },
  { to: "/water-quality", label: "Water Intelligence", code: "05" },
  { to: "/map", label: "Air Quality", code: "06" },
];

const INTELLIGENCE_LINKS = [
  { to: "/copilot", label: "Earth Intelligence Copilot", code: "08" },
  { to: "/intelligence", label: "Risk Intelligence", code: "09" },
  { to: "/forecast", label: "Risk Forecast", code: "10" },
  { to: "/early-warning", label: "Early Warning", code: "11" },
  { to: "/insights", label: "AI Insights", code: "12" },
];

const TOP_LINKS = [
  { to: "/dashboard", label: "Overview", code: "01" },
  { to: "/reports", label: "Analytics", code: "07" },
  { to: "/reports", label: "Reports", code: "10" },
  { to: "/about", label: "About", code: "11" },
];

export function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 120, damping: 30, restDelta: 0.001 });
  return (
    <motion.div
      style={{ scaleX }}
      className="fixed inset-x-0 top-0 z-[70] h-[2px] origin-left bg-gradient-to-r from-signal via-pulse to-alert"
      aria-hidden
    />
  );
}

function Wordmark() {
  return (
    <Link to="/" className="group flex items-center gap-3" aria-label="TerraSentinel home">
      <span className="relative grid h-8 w-8 place-items-center border border-mist/30">
        <span className="absolute inset-0 border border-signal/40 transition-transform duration-500 group-hover:rotate-45" />
        <span className="h-1.5 w-1.5 rounded-full bg-pulse shadow-[0_0_12px_2px_rgba(213,244,91,0.6)]" />
      </span>
      <span className="flex flex-col leading-none">
        <span className="font-display text-[15px] font-semibold tracking-tight text-paper">
          Terra<span className="text-signal">Sentinel</span>
        </span>
        <span className="mono mt-1 text-[9px] tracking-[0.28em]">earth intelligence</span>
      </span>
    </Link>
  );
}

export default function Shell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [exploreOpen, setExploreOpen] = useState(false);
  const [intelOpen, setIntelOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    setOpen(false);
    setExploreOpen(false);
    setIntelOpen(false);
  }, [pathname]);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <div className="relative">
      <ScrollProgress />
      <header className="fixed inset-x-0 top-0 z-50 border-b border-mist/10 bg-ink/70 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1560px] items-center justify-between px-5 md:px-8">
          <Wordmark />
          <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary">
            {TOP_LINKS.slice(0, 1).map((item) => (
              <NavLink
                key={item.label}
                to={item.to}
                className={({ isActive }) =>
                  [
                    "group relative flex items-baseline gap-1.5 px-3 py-2 text-[13px] transition-colors",
                    isActive ? "text-paper" : "text-mist/65 hover:text-paper",
                  ].join(" ")
                }
              >
                {({ isActive }) => (
                  <>
                    <span className="mono hidden text-[8px] text-signal/60 xl:inline">{item.code}</span>
                    <span>{item.label}</span>
                    {isActive && (
                      <motion.span
                        layoutId="nav-underline"
                        className="absolute inset-x-2 -bottom-px h-px bg-signal"
                      />
                    )}
                  </>
                )}
              </NavLink>
            ))}

            {/* Explore dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => { setExploreOpen((v) => !v); setIntelOpen(false); }}
                className="group relative flex items-center gap-1.5 px-3 py-2 text-[13px] text-mist/65 transition-colors hover:text-paper"
                aria-expanded={exploreOpen}
              >
                <span className="mono hidden text-[8px] text-signal/60 xl:inline">02-06</span>
                <span>Explore</span>
                <ChevronDown size={13} className={`transition-transform ${exploreOpen ? "rotate-180" : ""}`} />
              </button>
              {exploreOpen && (
                <div className="absolute left-0 top-full z-50 mt-2 w-64 border border-mist/20 bg-ink/95 p-2 backdrop-blur-xl shadow-2xl">
                  {EXPLORE_LINKS.map((item) => (
                    <NavLink
                      key={item.label}
                      to={item.to}
                      className={({ isActive }) =>
                        [
                          "flex items-center justify-between px-3 py-2 text-[13px] transition-colors",
                          isActive ? "bg-deep/40 text-paper" : "text-mist/70 hover:bg-deep/30 hover:text-paper",
                        ].join(" ")
                      }
                    >
                      <span>{item.label}</span>
                      <span className="mono text-[8px] text-signal/50">{item.code}</span>
                    </NavLink>
                  ))}
                </div>
              )}
            </div>

            {/* Intelligence dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => { setIntelOpen((v) => !v); setExploreOpen(false); }}
                className="group relative flex items-center gap-1.5 px-3 py-2 text-[13px] text-mist/65 transition-colors hover:text-paper"
                aria-expanded={intelOpen}
              >
                <span className="mono hidden text-[8px] text-signal/60 xl:inline">08-12</span>
                <span>Intelligence</span>
                <ChevronDown size={13} className={`transition-transform ${intelOpen ? "rotate-180" : ""}`} />
              </button>
              {intelOpen && (
                <div className="absolute left-0 top-full z-50 mt-2 w-64 border border-mist/20 bg-ink/95 p-2 backdrop-blur-xl shadow-2xl">
                  {INTELLIGENCE_LINKS.map((item) => (
                    <NavLink
                      key={item.label}
                      to={item.to}
                      className={({ isActive }) =>
                        [
                          "flex items-center justify-between px-3 py-2 text-[13px] transition-colors",
                          isActive ? "bg-deep/40 text-paper" : "text-mist/70 hover:bg-deep/30 hover:text-paper",
                        ].join(" ")
                      }
                    >
                      <span>{item.label}</span>
                      <span className="mono text-[8px] text-signal/50">{item.code}</span>
                    </NavLink>
                  ))}
                </div>
              )}
            </div>

            {TOP_LINKS.slice(1).map((item) => (
              <NavLink
                key={item.label}
                to={item.to}
                className={({ isActive }) =>
                  [
                    "group relative flex items-baseline gap-1.5 px-3 py-2 text-[13px] transition-colors",
                    isActive ? "text-paper" : "text-mist/65 hover:text-paper",
                  ].join(" ")
                }
              >
                {({ isActive }) => (
                  <>
                    <span className="mono hidden text-[8px] text-signal/60 xl:inline">{item.code}</span>
                    <span>{item.label}</span>
                    {isActive && (
                      <motion.span
                        layoutId="nav-underline"
                        className="absolute inset-x-2 -bottom-px h-px bg-signal"
                      />
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
          <div className="hidden items-center gap-3 lg:flex">
            <span className="mono flex items-center gap-2 text-[9px]">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-pulse opacity-75" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-pulse" />
              </span>
              demo dataset live
            </span>
            <Link to="/dashboard" className="btn btn-ghost !py-2 !px-4 !text-[10px]">
              Open dashboard
            </Link>
          </div>
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            className="grid h-10 w-10 place-items-center border border-mist/20 text-paper lg:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
          >
            {open ? <X size={16} /> : <Menu size={16} />}
          </button>
        </div>
      </header>

      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="fixed inset-0 z-40 bg-ink/97 pt-16 lg:hidden"
        >
          <nav className="flex flex-col px-6 py-6" aria-label="Mobile">
            {[...TOP_LINKS.slice(0, 1), ...EXPLORE_LINKS, ...INTELLIGENCE_LINKS, ...TOP_LINKS.slice(1)].map((item) => (
              <NavLink
                key={item.label + item.to}
                to={item.to}
                className={({ isActive }) =>
                  [
                    "flex items-baseline justify-between border-b border-mist/10 py-4 font-display text-2xl",
                    isActive ? "text-signal" : "text-paper",
                  ].join(" ")
                }
              >
                <span>{item.label}</span>
                <span className="mono">{item.code}</span>
              </NavLink>
            ))}
            <Link to="/dashboard" className="btn btn-primary mt-8 w-full">
              Open dashboard
            </Link>
          </nav>
        </motion.div>
      )}

      <main className="relative z-10">{children}</main>

      <footer className="relative border-t border-mist/10 bg-abyss">
        <div className="mx-auto grid max-w-[1560px] gap-10 px-5 py-14 md:grid-cols-[1.4fr_1fr_1fr] md:px-8">
          <div>
            <Wordmark />
            <p className="mt-5 max-w-sm text-sm leading-relaxed text-mist/70">
              Intelligent environmental monitoring, pollution risk prediction &amp; community
              protection. Every number is computed from a traceable source at request time.
            </p>
            <p className="mono mt-6 text-[9px] leading-relaxed text-mist/40">
              Imagery: Copernicus Sentinel-2 · USGS Landsat · NASA GIBS / EOSDIS
            </p>
          </div>
          <div>
            <p className="mono mb-4 text-[9px] text-signal/70">Platform</p>
            <ul className="space-y-2 text-sm text-mist/70">
              {[...TOP_LINKS.slice(0, 1), ...EXPLORE_LINKS, ...INTELLIGENCE_LINKS, ...TOP_LINKS.slice(1, 3)].map((item) => (
                <li key={item.label + item.to}>
                  <Link to={item.to} className="transition-colors hover:text-pulse">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
            <p className="mono mb-3 mt-6 text-[9px] text-signal/70">Satellite analysis</p>
            <ul className="space-y-2 text-sm text-mist/70">
              {EXPLORE_LINKS.map((item) => (
                <li key={item.to}>
                  <Link to={item.to} className="transition-colors hover:text-pulse">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="mono mb-4 text-[9px] text-signal/70">Method</p>
            <ul className="space-y-2 text-sm text-mist/70">
              <li>
                <Link to="/about" className="transition-colors hover:text-pulse">
                  Data provenance
                </Link>
              </li>
              <li>
                <Link to="/about#limits" className="transition-colors hover:text-pulse">
                  Known limitations
                </Link>
              </li>
              <li>
                <a
                  href={`${((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "http://127.0.0.1:8000").replace(/\/+$/, "")}/docs`}
                  className="transition-colors hover:text-pulse"
                  target="_blank"
                  rel="noreferrer"
                >
                  API reference
                </a>
              </li>
            </ul>
          </div>
        </div>
        <div className="border-t border-mist/10">
          <div className="mx-auto flex max-w-[1560px] flex-col gap-2 px-5 py-5 text-[11px] text-mist/45 md:flex-row md:items-center md:justify-between md:px-8">
            <span>© {new Date().getFullYear()} TerraSentinel — open Earth observation.</span>
            <span className="mono text-[9px]">Sample/simulated data is labelled on every view · no fabricated statistics</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
