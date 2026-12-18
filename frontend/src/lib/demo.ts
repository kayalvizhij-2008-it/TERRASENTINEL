/* ============================================================================
   TerraSentinel — Illustrative Demo Data Model
   ============================================================================
   Portable, schema-typed copy of the demo dataset originally authored in the
   prototype project (.gemini/antigravity/scratch/terrasentinel/src/App.jsx).

   This is strictly a supplementary / illustrative data layer. It does NOT
   replace the live backend API (see src/lib/api.ts). All data-sourced pages
   continue to fetch from /api/* endpoints through VITE_API_PROXY_TARGET.
   The values below are labelled "Illustrative Demo Data" so they can be
   surfaced offline or as placeholders while live backend data loads.
   ============================================================================ */

export const DEMO_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export const DEMO_COLORS = {
  canvas: '#070B12', // Deep Space Slate
  surface: '#0E1522', // Carbon Navy
  graphite: '#141C2B', // Secondary Accent Surface
  hairline: '#1E293B', // Crisp Hairline Border
  text: '#F1F5F9', // Crisp Alabaster
  muted: '#94A3B8', // Muted Slate
  cyan: '#38BDF8', // Water, Atmosphere, Telemetry & Active UI
  amber: '#F59E0B', // Temperature anomalies, Energy, Heatwaves
  coral: '#F43F5E', // Critical Alerts, Wildfire, Flood Risk
  violet: '#A78BFA', // AI Copilot, Satellite Bands, Confidence
  emerald: '#10B981', // Vegetation & NDVI ONLY
} as const;

export type DemoMarkerType =
  | 'vegetation'
  | 'water'
  | 'temperature'
  | 'drought'
  | 'alert'
  | 'general';

export interface DemoMarkerMeta {
  color: string;
  label: string;
}

export const DEMO_MARKER_META: Record<DemoMarkerType, DemoMarkerMeta> = {
  vegetation: { color: DEMO_COLORS.emerald, label: 'Vegetation Health (NDVI)' },
  water: { color: DEMO_COLORS.cyan, label: 'Water & Coastal Telemetry' },
  temperature: { color: DEMO_COLORS.amber, label: 'Temperature Anomaly' },
  drought: { color: '#FB923C', label: 'Drought / Heat Stress' },
  alert: { color: DEMO_COLORS.coral, label: 'Critical Environmental Alert' },
  general: { color: DEMO_COLORS.violet, label: 'Spectral Observation' },
} as const;

export interface DemoLocationSeriesPoint {
  month: string;
  rainfall: number;
  baselineRain: number;
  rainAnom: number;
  temp: number;
  baselineTemp: number;
  ndvi: number;
  waterArea: number;
}

export interface DemoLocation {
  id: string;
  name: string;
  country: string;
  region: string;
  lat: number;
  lon: number;
  type: DemoMarkerType;
  riskLevel: 'Low' | 'Moderate' | 'High' | 'Critical';
  riskScore: number;
  temp: number;
  tempAnom: number;
  rainfall: number;
  rainAnom: number;
  ndvi: number;
  waterChange: number;
  aqi: number;
  confidence: number;
  summary: string;
  landCover: number[];
  source: string;
  obsDate: string;
  tags: string[];
  series: DemoLocationSeriesPoint[];
}

export interface DemoActivityFeedItem {
  id: number;
  locId: string;
  location: string;
  category: string;
  date: string;
  severity: 'Low' | 'Moderate' | 'High' | 'Critical';
  status: string;
  source: string;
}

/* ── Illustrative raw sample locations (20) ── */

const RAW_LOCATIONS: Omit<DemoLocation, 'series'>[] = [
  // INDIA (12)
  {
    id: 'chennai',
    name: 'Chennai',
    country: 'India',
    region: 'India',
    lat: 13.0827,
    lon: 80.2707,
    type: 'water',
    riskLevel: 'High',
    riskScore: 76,
    temp: 31.8,
    tempAnom: 1.6,
    rainfall: 118,
    rainAnom: -18,
    ndvi: 0.44,
    waterChange: -14.2,
    aqi: 96,
    confidence: 84,
    summary: 'Coastal wetland contraction and elevated summer urban heat island signals along the Adyar and Pallikaranai basins. Pre-monsoon water storage shows cyclical stress.',
    landCover: [12, 18, 46, 14, 10],
    source: 'Illustrative Sentinel-2 / MODIS Composite',
    obsDate: '2026-12-12',
    tags: ['Wetlands', 'Urban Heat', 'Coastal'],
  },
  {
    id: 'bengaluru',
    name: 'Bengaluru',
    country: 'India',
    region: 'India',
    lat: 12.9716,
    lon: 77.5946,
    type: 'alert',
    riskLevel: 'High',
    riskScore: 72,
    temp: 26.4,
    tempAnom: 1.9,
    rainfall: 82,
    rainAnom: -24,
    ndvi: 0.39,
    waterChange: -19.5,
    aqi: 108,
    confidence: 82,
    summary: 'Rapid impervious surface expansion correlated with declining lake catchment buffers in eastern corridors. Groundwater recharge anomaly persists across dry months.',
    landCover: [10, 14, 58, 9, 9],
    source: 'Illustrative Landsat-9 / CHIRPS Demo',
    obsDate: '2026-12-10',
    tags: ['Lake Basin', 'Urbanization', 'Water Stress'],
  },
  {
    id: 'mumbai',
    name: 'Mumbai',
    country: 'India',
    region: 'India',
    lat: 19.076,
    lon: 72.8777,
    type: 'water',
    riskLevel: 'Critical',
    riskScore: 84,
    temp: 29.7,
    tempAnom: 1.4,
    rainfall: 210,
    rainAnom: 22,
    ndvi: 0.36,
    waterChange: 8.4,
    aqi: 124,
    confidence: 86,
    summary: 'High coastal inundation exposure during peak tidal-monsoon confluence. Mangrove buffer zones show localized fragmentation near estuarine creeks.',
    landCover: [14, 8, 54, 16, 8],
    source: 'Illustrative Sentinel-1 SAR / Tide Model',
    obsDate: '2026-12-14',
    tags: ['Coastal Flood', 'Mangroves', 'Monsoon'],
  },
  {
    id: 'delhi',
    name: 'Delhi',
    country: 'India',
    region: 'India',
    lat: 28.6139,
    lon: 77.209,
    type: 'alert',
    riskLevel: 'Critical',
    riskScore: 89,
    temp: 24.5,
    tempAnom: 2.3,
    rainfall: 42,
    rainAnom: -31,
    ndvi: 0.31,
    waterChange: -16,
    aqi: 248,
    confidence: 88,
    summary: 'Severe seasonal particulate anomaly compounded by winter inversion layers and surrounding crop-residue plumes. Elevated heatwave frequency index in summer baseline.',
    landCover: [9, 26, 52, 5, 8],
    source: 'Illustrative TROPOMI / Terra MODIS Demo',
    obsDate: '2026-12-15',
    tags: ['Air Quality', 'Heatwave', 'Inversion'],
  },
  {
    id: 'hyderabad',
    name: 'Hyderabad',
    country: 'India',
    region: 'India',
    lat: 17.385,
    lon: 78.4867,
    type: 'drought',
    riskLevel: 'Moderate',
    riskScore: 61,
    temp: 29.1,
    tempAnom: 1.5,
    rainfall: 68,
    rainAnom: -12,
    ndvi: 0.41,
    waterChange: -9.8,
    aqi: 112,
    confidence: 79,
    summary: 'Semi-arid plateau basin displaying moderate soil moisture deficit and peripheral rock-quarry land cover shifts. Urban lake restoration pockets show partial NDVI rebound.',
    landCover: [11, 24, 48, 8, 9],
    source: 'Illustrative SMAP / Sentinel-2 Demo',
    obsDate: '2026-12-09',
    tags: ['Soil Moisture', 'Plateau', 'Lakes'],
  },
  {
    id: 'kolkata',
    name: 'Kolkata',
    country: 'India',
    region: 'India',
    lat: 22.5726,
    lon: 88.3639,
    type: 'water',
    riskLevel: 'High',
    riskScore: 78,
    temp: 27.6,
    tempAnom: 1.3,
    rainfall: 145,
    rainAnom: 15,
    ndvi: 0.52,
    waterChange: 6.2,
    aqi: 142,
    confidence: 83,
    summary: 'East Kolkata Wetlands maintain critical storm-surge buffering despite encroaching urban margins. Elevated estuarine salinity trend observed across southern delta channels.',
    landCover: [18, 22, 34, 19, 7],
    source: 'Illustrative Sentinel-1 / Landsat-8 Demo',
    obsDate: '2026-12-11',
    tags: ['Delta', 'Wetlands', 'Salinity'],
  },
  {
    id: 'pune',
    name: 'Pune',
    country: 'India',
    region: 'India',
    lat: 18.5204,
    lon: 73.8567,
    type: 'vegetation',
    riskLevel: 'Moderate',
    riskScore: 54,
    temp: 26.8,
    tempAnom: 1.2,
    rainfall: 94,
    rainAnom: -6,
    ndvi: 0.58,
    waterChange: -4.1,
    aqi: 89,
    confidence: 80,
    summary: 'Western Ghats foothill canopy remains relatively resilient post-monsoon, though eastern peri-urban belts exhibit rapid conversion from scrubland to built-up classes.',
    landCover: [28, 29, 30, 7, 6],
    source: 'Illustrative MODIS NDVI / CHIRPS Demo',
    obsDate: '2026-12-08',
    tags: ['Foothills', 'Canopy', 'Urban Fringe'],
  },
  {
    id: 'coimbatore',
    name: 'Coimbatore',
    country: 'India',
    region: 'India',
    lat: 11.0168,
    lon: 76.9558,
    type: 'vegetation',
    riskLevel: 'Low',
    riskScore: 38,
    temp: 27.2,
    tempAnom: 0.9,
    rainfall: 76,
    rainAnom: 4,
    ndvi: 0.67,
    waterChange: 3.1,
    aqi: 64,
    confidence: 85,
    summary: 'Strong Western Ghats biomass index with healthy seasonal canopy recovery around Nilgiri biosphere buffer zones. Minor agricultural water demand spike noted pre-harvest.',
    landCover: [42, 31, 16, 6, 5],
    source: 'Illustrative Sentinel-2 MSI Demo',
    obsDate: '2026-12-13',
    tags: ['Western Ghats', 'NDVI High', 'Biosphere'],
  },
  {
    id: 'trichy',
    name: 'Tiruchirappalli',
    country: 'India',
    region: 'India',
    lat: 10.7905,
    lon: 78.7047,
    type: 'drought',
    riskLevel: 'Moderate',
    riskScore: 58,
    temp: 30.4,
    tempAnom: 1.5,
    rainfall: 64,
    rainAnom: -15,
    ndvi: 0.46,
    waterChange: -11.4,
    aqi: 72,
    confidence: 78,
    summary: 'Cauvery delta irrigation corridor indicates seasonal evapotranspiration pressure and sand-bed thermal anomalies during dry inter-monsoon windows.',
    landCover: [14, 48, 21, 10, 7],
    source: 'Illustrative Landsat-9 / ERA5 Demo',
    obsDate: '2026-12-07',
    tags: ['Agriculture', 'River Basin', 'Heat'],
  },
  {
    id: 'ahmedabad',
    name: 'Ahmedabad',
    country: 'India',
    region: 'India',
    lat: 23.0225,
    lon: 72.5714,
    type: 'temperature',
    riskLevel: 'High',
    riskScore: 74,
    temp: 32.1,
    tempAnom: 2.1,
    rainfall: 51,
    rainAnom: -22,
    ndvi: 0.34,
    waterChange: -13.7,
    aqi: 136,
    confidence: 84,
    summary: 'Persistent thermal anomaly corridor over central Sabarmati basin. High solar reflectance in industrial zones drives above-baseline night-time surface temperatures.',
    landCover: [8, 32, 46, 6, 8],
    source: 'Illustrative MODIS LST / Sentinel-2 Demo',
    obsDate: '2026-12-12',
    tags: ['Heat Island', 'Arid', 'Thermal'],
  },
  {
    id: 'jaipur',
    name: 'Jaipur',
    country: 'India',
    region: 'India',
    lat: 26.9124,
    lon: 75.7873,
    type: 'drought',
    riskLevel: 'High',
    riskScore: 71,
    temp: 28.9,
    tempAnom: 2,
    rainfall: 38,
    rainAnom: -26,
    ndvi: 0.29,
    waterChange: -17.8,
    aqi: 129,
    confidence: 81,
    summary: 'Aravalli ridge vegetation exhibits moisture stress following below-average monsoon recharge. Dust aerosol optical depth increases across western approaches.',
    landCover: [11, 34, 31, 4, 20],
    source: 'Illustrative SMAP / VIIRS Demo',
    obsDate: '2026-12-06',
    tags: ['Arid', 'Dust Aerosol', 'Aravalli'],
  },
  {
    id: 'bhopal',
    name: 'Bhopal',
    country: 'India',
    region: 'India',
    lat: 23.2599,
    lon: 77.4126,
    type: 'general',
    riskLevel: 'Low',
    riskScore: 42,
    temp: 25.3,
    tempAnom: 0.8,
    rainfall: 92,
    rainAnom: 6,
    ndvi: 0.61,
    waterChange: 2.4,
    aqi: 78,
    confidence: 82,
    summary: 'Upper Lake (Bhojtal) watershed maintains stable water-body extent with balanced forest-agriculture mosaic and moderate seasonal variability.',
    landCover: [32, 36, 17, 11, 4],
    source: 'Illustrative Sentinel-2 / CHIRPS Demo',
    obsDate: '2026-12-10',
    tags: ['Watershed', 'Balanced', 'Lakes'],
  },
  // INTERNATIONAL (8)
  {
    id: 'singapore',
    name: 'Singapore',
    country: 'Singapore',
    region: 'International',
    lat: 1.3521,
    lon: 103.8198,
    type: 'vegetation',
    riskLevel: 'Low',
    riskScore: 34,
    temp: 28.4,
    tempAnom: 0.9,
    rainfall: 192,
    rainAnom: 8,
    ndvi: 0.64,
    waterChange: 1.2,
    aqi: 52,
    confidence: 90,
    summary: 'Dense urban biophilic canopy sustains high normalized vegetation index despite compact built density. Coastal sea-level telemetry closely tracked across southern straits.',
    landCover: [36, 2, 48, 10, 4],
    source: 'Illustrative Sentinel-2 / ERA5 Demo',
    obsDate: '2026-12-15',
    tags: ['Urban Canopy', 'Equatorial', 'Coastal'],
  },
  {
    id: 'tokyo',
    name: 'Tokyo',
    country: 'Japan',
    region: 'International',
    lat: 35.6762,
    lon: 139.6503,
    type: 'temperature',
    riskLevel: 'Moderate',
    riskScore: 56,
    temp: 16.2,
    tempAnom: 1.7,
    rainfall: 128,
    rainAnom: 5,
    ndvi: 0.42,
    waterChange: 0.4,
    aqi: 41,
    confidence: 91,
    summary: 'Kanto Plain urban heat signature shows persistent positive anomaly relative to 1991–2020 baseline. Coastal flood defenses mitigate routine storm surge spikes.',
    landCover: [18, 11, 59, 8, 4],
    source: 'Illustrative Himawari / Landsat-9 Demo',
    obsDate: '2026-12-14',
    tags: ['Urban Heat', 'Pacific', 'Resilience'],
  },
  {
    id: 'london',
    name: 'London',
    country: 'United Kingdom',
    region: 'International',
    lat: 51.5074,
    lon: -0.1278,
    type: 'water',
    riskLevel: 'Moderate',
    riskScore: 49,
    temp: 9.4,
    tempAnom: 1.1,
    rainfall: 74,
    rainAnom: 19,
    ndvi: 0.56,
    waterChange: 5.8,
    aqi: 44,
    confidence: 89,
    summary: 'Thames basin winter precipitation anomalies exceed multi-decade average, elevating localized surface runoff. Greenbelt canopy remains stable.',
    landCover: [24, 21, 41, 9, 5],
    source: 'Illustrative Sentinel-1 / Copernicus Demo',
    obsDate: '2026-12-13',
    tags: ['River Basin', 'Rainfall+', 'Temperate'],
  },
  {
    id: 'newyork',
    name: 'New York',
    country: 'United States',
    region: 'International',
    lat: 40.7128,
    lon: -74.006,
    type: 'general',
    riskLevel: 'Moderate',
    riskScore: 53,
    temp: 8.1,
    tempAnom: 1.3,
    rainfall: 102,
    rainAnom: 11,
    ndvi: 0.45,
    waterChange: 2.1,
    aqi: 48,
    confidence: 90,
    summary: 'Coastal metropolitan corridor tracks gradual sea-surface warming along the Hudson estuary and seasonal urban canopy transpiration shifts.',
    landCover: [20, 6, 56, 14, 4],
    source: 'Illustrative Landsat-9 / NOAA Demo',
    obsDate: '2026-12-14',
    tags: ['Estuary', 'Coastal', 'Metro'],
  },
  {
    id: 'dubai',
    name: 'Dubai',
    country: 'UAE',
    region: 'International',
    lat: 25.2048,
    lon: 55.2708,
    type: 'temperature',
    riskLevel: 'High',
    riskScore: 77,
    temp: 31.4,
    tempAnom: 2.2,
    rainfall: 14,
    rainAnom: -10,
    ndvi: 0.14,
    waterChange: -5.4,
    aqi: 118,
    confidence: 85,
    summary: 'Extreme arid thermal baseline with episodic convective rain spikes. Coastal reclamation alters nearshore sediment transport plumes visible in multispectral bands.',
    landCover: [3, 4, 42, 8, 43],
    source: 'Illustrative MODIS LST / Sentinel-2 Demo',
    obsDate: '2026-12-11',
    tags: ['Desert', 'Thermal', 'Coastal'],
  },
  {
    id: 'sydney',
    name: 'Sydney',
    country: 'Australia',
    region: 'International',
    lat: -33.8688,
    lon: 151.2093,
    type: 'alert',
    riskLevel: 'High',
    riskScore: 69,
    temp: 24.8,
    tempAnom: 1.8,
    rainfall: 66,
    rainAnom: -14,
    ndvi: 0.59,
    waterChange: -6.3,
    aqi: 54,
    confidence: 87,
    summary: 'Blue Mountains eucalyptus perimeter displays elevated fuel-moisture dryness ahead of peak austral summer. Coastal water clarity remains high.',
    landCover: [44, 15, 27, 9, 5],
    source: 'Illustrative VIIRS / Sentinel-2 Demo',
    obsDate: '2026-12-15',
    tags: ['Wildfire Risk', 'Eucalyptus', 'Summer'],
  },
  {
    id: 'nairobi',
    name: 'Nairobi',
    country: 'Kenya',
    region: 'International',
    lat: -1.2921,
    lon: 36.8219,
    type: 'vegetation',
    riskLevel: 'Moderate',
    riskScore: 52,
    temp: 21.6,
    tempAnom: 1,
    rainfall: 88,
    rainAnom: 7,
    ndvi: 0.62,
    waterChange: 1.9,
    aqi: 68,
    confidence: 81,
    summary: 'Karura forest preserve maintains strong carbon-sink canopy density while surrounding peri-urban grasslands experience seasonal precipitation swings.',
    landCover: [34, 32, 22, 5, 7],
    source: 'Illustrative Sentinel-2 / CHIRPS Demo',
    obsDate: '2026-12-10',
    tags: ['Highland', 'Forest Sink', 'Savanna'],
  },
  {
    id: 'saopaulo',
    name: 'São Paulo',
    country: 'Brazil',
    region: 'International',
    lat: -23.5505,
    lon: -46.6333,
    type: 'alert',
    riskLevel: 'High',
    riskScore: 73,
    temp: 25.1,
    tempAnom: 1.6,
    rainfall: 148,
    rainAnom: -16,
    ndvi: 0.51,
    waterChange: -12.6,
    aqi: 84,
    confidence: 83,
    summary: 'Cantareira reservoir system reflects below-baseline inflow anomalies during regional atmospheric blocking. Atlantic Forest fringe monitoring remains active.',
    landCover: [28, 19, 41, 7, 5],
    source: 'Illustrative CBERS / MODIS Demo',
    obsDate: '2026-12-12',
    tags: ['Reservoir', 'Atlantic Forest', 'Hydro'],
  },
];

/** Generate a 12-month illustrative series for a location (mirrors the scratch prototype). */
export function buildDemoSeries(loc: Omit<DemoLocation, 'series'>): DemoLocationSeriesPoint[] {
  const seed = loc.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return DEMO_MONTHS.map((m, i) => {
    const wave = Math.sin((i + seed * 0.3) * 0.55);
    const rainBase = Math.max(10, loc.rainfall * (0.65 + 0.55 * Math.abs(Math.sin((i - 1) * 0.5))));
    const rainActual = Math.max(
      5,
      rainBase * (1 + (loc.rainAnom / 100) * (0.7 + 0.4 * wave)),
    );
    const tempBase = loc.temp - 2.5 + 3.2 * Math.sin((i - 2) * 0.52);
    const tempActual = tempBase + loc.tempAnom * (0.75 + 0.35 * Math.cos(i * 0.6));
    const ndviVal = Math.min(0.92, Math.max(0.08, loc.ndvi + 0.11 * Math.sin((i + seed) * 0.5)));
    const waterIdx = Math.max(
      20,
      100 + loc.waterChange * (0.5 + 0.5 * (i / 11)) + 4 * wave,
    );
    return {
      month: m,
      rainfall: Math.round(rainActual),
      baselineRain: Math.round(rainBase),
      rainAnom: Math.round(rainActual - rainBase),
      temp: Number(tempActual.toFixed(1)),
      baselineTemp: Number(tempBase.toFixed(1)),
      ndvi: Number(ndviVal.toFixed(2)),
      waterArea: Number(waterIdx.toFixed(1)),
    };
  });
}

/** Full 20-location demo catalogue with pre-computed monthly series. */
export const DEMO_LOCATIONS: DemoLocation[] = RAW_LOCATIONS.map((l) => ({
  ...l,
  series: buildDemoSeries(l),
}));

export const ACTIVITY_FEED: DemoActivityFeedItem[] = [
  {
    id: 1,
    locId: 'delhi',
    location: 'Delhi, IN',
    category: 'Air Quality',
    date: '14 min ago',
    severity: 'Critical',
    status: 'Corroborated',
    source: 'Illustrative TROPOMI',
  },
  {
    id: 2,
    locId: 'chennai',
    location: 'Chennai, IN',
    category: 'Wetland Shift',
    date: '42 min ago',
    severity: 'High',
    status: 'Under Review',
    source: 'Illustrative Sentinel-2',
  },
  {
    id: 3,
    locId: 'mumbai',
    location: 'Mumbai, IN',
    category: 'Coastal Tide',
    date: '1h 18m ago',
    severity: 'Critical',
    status: 'Corroborated',
    source: 'Illustrative Sentinel-1',
  },
  {
    id: 4,
    locId: 'sydney',
    location: 'Sydney, AU',
    category: 'Wildfire Fuel',
    date: '2h 05m ago',
    severity: 'High',
    status: 'Model Flag',
    source: 'Illustrative VIIRS',
  },
  {
    id: 5,
    locId: 'coimbatore',
    location: 'Coimbatore, IN',
    category: 'NDVI Recovery',
    date: '3h 40m ago',
    severity: 'Low',
    status: 'Verified Demo',
    source: 'Illustrative MODIS',
  },
  {
    id: 6,
    locId: 'saopaulo',
    location: 'São Paulo, BR',
    category: 'Reservoir Drop',
    date: '5h 12m ago',
    severity: 'High',
    status: 'Corroborated',
    source: 'Illustrative CBERS',
  },
];

/**
 * Adjusts demo metrics smoothly for a given year (2018-2026).
 * Earlier years run slightly cooler / lower risk than the 2026 baseline.
 */
export function getDemoYearAdjustedLoc(
  loc: Omit<DemoLocation, 'series'>,
  year: number,
): Omit<DemoLocation, 'series'> & {
  riskScore: number;
  tempAnom: number;
  ndvi: number;
  riskLevel: 'Low' | 'Moderate' | 'High' | 'Critical';
} {
  const delta = (year - 2026) * 0.08;
  const riskScore = Math.max(12, Math.min(98, Math.round(loc.riskScore + delta * 12)));
  const tempAnom = Number(Math.max(0.2, loc.tempAnom + delta * 0.7).toFixed(1));
  const ndvi = Number(Math.min(0.9, Math.max(0.08, loc.ndvi - delta * 0.05)).toFixed(2));
  const riskLevel: 'Low' | 'Moderate' | 'High' | 'Critical' =
    riskScore >= 80
      ? 'Critical'
      : riskScore >= 65
      ? 'High'
      : riskScore >= 45
      ? 'Moderate'
      : 'Low';
  return { ...loc, riskScore, tempAnom, ndvi, riskLevel };
}

export function findDemoLocation(id: string): DemoLocation | undefined {
  return DEMO_LOCATIONS.find((l) => l.id === id);
}

export const DEMO_MODE = 'DEMO_MODE_ILLUSTRATIVE_DATASET';
