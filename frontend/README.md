# TerraSentinel frontend

React 19 + TypeScript + Vite 7 + Tailwind v4 single-page interface for the TerraSentinel API.

## Scripts

```bash
npm install
npm run dev        # http://127.0.0.1:5173, proxies /api -> 127.0.0.1:8000
npm run build      # tsc --noEmit gate + production bundle
npm run preview    # serve dist/
```

Set `VITE_API_PROXY_TARGET` to point the dev proxy elsewhere.

## Structure

```
src/
├── components/
│   ├── Shell.tsx            header, mobile nav, scroll progress, footer
│   ├── three/EarthScene.tsx R3F globe, clouds, orbiting satellite, starfield
│   ├── map/ExploreMap.tsx   MapLibre GL + NASA GIBS raster tiles + AOI outline
│   ├── compare/             before/after comparison slider
│   ├── dashboard/           index cards, histogram, monthly series
│   └── ui/                  text reveal, parallax image, page header, states
├── lib/                     typed API client, formatting, provider metadata, types
├── pages/                   Landing, Explore, Compare, Indicators, Insights, Reports, About
├── state/AnalysisContext    shared AOI, windows, indices and result (session-persisted)
└── index.css                design tokens, base styles, component classes
```

## Design system

The palette is deliberately not the usual dark-green environmental dashboard:

| Token | Value | Use |
| --- | --- | --- |
| `ink` | `#080E1C` | page ground |
| `abyss` | `#060A14` | deepest sections |
| `deep` | `#102B40` | panels |
| `signal` | `#38DDF2` | live data, water, links |
| `pulse` | `#D5F45B` | vegetation, primary actions |
| `alert` | `#FF806D` | change loss, warnings |
| `mist` | `#B6B8D1` | secondary text |
| `paper` | `#F3F0E8` | headings |

Typography is editorial: Space Grotesk for oversized display headings with tight tracking, Inter for
body copy, JetBrains Mono for data, labels and index numbering. Sections are asymmetric grids divided
by hairlines rather than rounded cards, and each page moves through its own colour atmosphere
(lime → cyan → coral → lavender).

## Motion

- **Landing**: GSAP ScrollTrigger pins the hero for 220% of viewport height and scrubs a three-stage
  narrative while the camera moves closer to the globe. `progress` is a mutable ref written by the
  ScrollTrigger and read inside `useFrame`, so scrolling never triggers React renders.
- **Sections**: Framer Motion word-by-word masked reveals and parallax imagery, all `once: true`.
- **Reduced motion**: `prefers-reduced-motion` disables pinning, reveals, rotation and parallax, and
  the globe renders static.

## Data flow

`AnalysisContext` holds the AOI, both date windows, selected indices and the last comparison result,
persisted to `sessionStorage`. Explore runs `POST /api/comparison`; every other page reads that
result, so Compare, Indicators, Insights and Reports always describe the same acquisition. Indicators
additionally builds a monthly series on demand; Insights and Reports trigger their own comparison
server-side when needed.

No statistic is hardcoded in a component. Where a value is not yet available the UI shows an empty or
loading state instead of a placeholder number.
