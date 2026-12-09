export interface ProviderInfo {
  name: string;
  role: string;
  detail: string;
  collection: string;
  href?: string;
}

export const HERO_PROVIDERS: ProviderInfo[] = [
  {
    name: "Copernicus Sentinel-2 L2A",
    role: "primary",
    detail:
      "13-band multispectral surface reflectance at 10–20 m, ~5-day revisit. Read as cloud-optimised GeoTIFFs from the AWS open-data mirror.",
    collection: "sentinel-2-l2a · Earth Search STAC",
    href: "https://earth-search.aws.element84.com/v1",
  },
  {
    name: "USGS Landsat Collection 2",
    role: "fallback",
    detail:
      "30 m multispectral surface reflectance used when no Sentinel-2 scene covers the window, with QA_PIXEL cloud masking.",
    collection: "landsat-c2-l2 · Earth Search STAC",
    href: "https://www.usgs.gov/landsat-missions",
  },
  {
    name: "NASA GIBS / EOSDIS",
    role: "visual context",
    detail:
      "Daily MODIS and VIIRS mosaics for the map basemap and date-based visual context. Never used to produce numeric statistics.",
    collection: "MODIS_Terra_CorrectedReflectance_TrueColor",
    href: "https://gibs.earthdata.nasa.gov",
  },
  {
    name: "OpenStreetMap Nominatim",
    role: "place lookup",
    detail:
      "Forward and reverse geocoding for the search box, with an offline gazetteer of monitoring regions as a fallback.",
    collection: "nominatim · ODbL data",
    href: "https://nominatim.org",
  },
];
