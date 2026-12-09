import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import type { LayerSpecification } from "maplibre-gl";
import type { Feature, FeatureCollection, Point } from "geojson";
import "maplibre-gl/dist/maplibre-gl.css";
import { severityColor } from "../../lib/risk";
import type { CommunityReport, Hotspot, LocationRecord } from "../../lib/types";

export interface MapSelection {
  kind: "location" | "hotspot" | "report";
  id: number;
  lat: number;
  lon: number;
}

interface PollutionMapProps {
  locations: LocationRecord[];
  hotspots: Hotspot[];
  reports: CommunityReport[];
  tileUrl: string;
  category: string;
  severity: string;
  showReports: boolean;
  focus: { key: number; lat: number; lon: number } | null;
  onSelect: (selection: MapSelection) => void;
  onFatalError: (message: string) => void;
}

type MapFeature = Feature<Point, Record<string, unknown>>;

function locationFeatures(locations: LocationRecord[]): MapFeature[] {
  return locations.map((item) => ({
    type: "Feature",
    geometry: { type: "Point", coordinates: [item.lon, item.lat] },
    properties: {
      kind: "location",
      id: item.id,
      name: item.name,
      color: severityColor(item.risk_label),
      risk_label: item.risk_label,
      risk_score: item.risk_score,
      lat: item.lat,
      lon: item.lon,
    },
  }));
}

function hotspotFeatures(hotspots: Hotspot[], category: string, severity: string): MapFeature[] {
  return hotspots
    .filter((item) => (category ? item.pollution_type === category : true))
    .filter((item) => (severity ? item.severity === severity : true))
    .map((item) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [item.lon, item.lat] },
      properties: {
        kind: "hotspot",
        id: item.id,
        name: item.name,
        color: severityColor(item.severity),
        severity: item.severity,
        score: item.score,
        lat: item.lat,
        lon: item.lon,
      },
    }));
}

function reportFeatures(reports: CommunityReport[], category: string, severity: string): MapFeature[] {
  return reports
    .filter((item) => (category ? item.category === category : true))
    .filter((item) => (severity ? item.severity === severity : true))
    .filter((item) => item.lat !== null && item.lon !== null)
    .map((item) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [item.lon as number, item.lat as number] },
      properties: {
        kind: "report",
        id: item.id,
        name: item.location_name,
        color: "#f3f0e8",
        severity: item.severity,
        lat: item.lat,
        lon: item.lon,
      },
    }));
}

function emptyCollection(): FeatureCollection<Point> {
  return { type: "FeatureCollection", features: [] };
}

/**
 * Interactive pollution map. Reuses the NASA GIBS raster basemap approach from
 * ExploreMap: an inline MapLibre style with an optional raster source.
 */
export default function PollutionMap({
  locations,
  hotspots,
  reports,
  tileUrl,
  category,
  severity,
  showReports,
  focus,
  onSelect,
  onFatalError,
}: PollutionMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const [ready, setReady] = useState(false);
  const onSelectRef = useRef(onSelect);
  const onErrorRef = useRef(onFatalError);
  onSelectRef.current = onSelect;
  onErrorRef.current = onFatalError;

  useEffect(() => {
    if (!container.current || map.current) return;

    let instance: maplibregl.Map;
    try {
      // Data-driven circle colour: the expression stays an array at runtime, so
      // it is cast through `string` to satisfy the paint property type.
      const colorExpr = ["get", "color"] as unknown as string;
      const layers: LayerSpecification[] = [
        { id: "void", type: "background", paint: { "background-color": "#060a14" } },
      ];
      if (tileUrl) {
        layers.push({
          id: "basemap",
          type: "raster",
          source: "basemap",
          paint: { "raster-opacity": 0.9, "raster-saturation": -0.3, "raster-contrast": 0.1 },
        });
      }
      layers.push(
        {
          id: "locations-circle",
          type: "circle",
          source: "locations",
          paint: {
            "circle-radius": 7,
            "circle-color": colorExpr,
            "circle-opacity": 0.9,
            "circle-stroke-width": 2,
            "circle-stroke-color": "#080e1c",
          },
        },
        {
          id: "hotspots-circle",
          type: "circle",
          source: "hotspots",
          paint: {
            "circle-radius": 13,
            "circle-color": colorExpr,
            "circle-opacity": 0.75,
            "circle-stroke-width": 3,
            "circle-stroke-color": "rgba(8,14,28,0.9)",
          },
        },
        {
          id: "reports-circle",
          type: "circle",
          source: "reports",
          paint: {
            "circle-radius": 6,
            "circle-color": "#f3f0e8",
            "circle-opacity": 0.95,
            "circle-stroke-width": 2,
            "circle-stroke-color": "#38ddf2",
          },
        },
      );

      instance = new maplibregl.Map({
        container: container.current,
        style: {
          version: 8,
          sources: {
            ...(tileUrl
              ? { basemap: { type: "raster", tiles: [tileUrl], tileSize: 256, attribution: "NASA GIBS / EOSDIS" } }
              : {}),
            locations: { type: "geojson", data: emptyCollection() },
            hotspots: { type: "geojson", data: emptyCollection() },
            reports: { type: "geojson", data: emptyCollection() },
          },
          layers,
        },
        center: [20, 12],
        zoom: 1.6,
        attributionControl: { compact: true },
        minZoom: 1,
        maxZoom: 12,
      });
    } catch (err) {
      onErrorRef.current(
        err instanceof Error ? err.message : "WebGL could not be initialised in this browser.",
      );
      return;
    }

    map.current = instance;
    instance.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");

    instance.once("style.load", () => setReady(true));
    if (instance.isStyleLoaded()) setReady(true);

    instance.on("error", (event) => {
      const message = String(event.error?.message ?? "");
      if (/webgl|context lost|failed to initialize/i.test(message)) {
        onErrorRef.current(message);
      }
    });

    const handleClick = (event: maplibregl.MapMouseEvent) => {
      const target = instance;
      const features = target.queryRenderedFeatures(event.point, {
        layers: ["locations-circle", "hotspots-circle", "reports-circle"].filter((id) =>
          target.getLayer(id),
        ),
      });
      const first = features[0];
      if (!first) return;
      const props = first.properties as Record<string, unknown>;
      onSelectRef.current({
        kind: String(props.kind) as MapSelection["kind"],
        id: Number(props.id),
        lat: Number(props.lat),
        lon: Number(props.lon),
      });
    };
    instance.on("click", handleClick);
    instance.on("mouseenter", "locations-circle", () => (instance.getCanvas().style.cursor = "pointer"));
    instance.on("mouseleave", "locations-circle", () => (instance.getCanvas().style.cursor = ""));
    instance.on("mouseenter", "hotspots-circle", () => (instance.getCanvas().style.cursor = "pointer"));
    instance.on("mouseleave", "hotspots-circle", () => (instance.getCanvas().style.cursor = ""));
    instance.on("mouseenter", "reports-circle", () => (instance.getCanvas().style.cursor = "pointer"));
    instance.on("mouseleave", "reports-circle", () => (instance.getCanvas().style.cursor = ""));

    return () => {
      instance.remove();
      map.current = null;
      setReady(false);
    };
    // tileUrl is applied by the source-refresh effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Refresh the basemap tiles when the catalogue returns (or changes layer).
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready || !tileUrl) return;
    if (!instance.getSource("basemap")) {
      instance.addSource("basemap", { type: "raster", tiles: [tileUrl], tileSize: 256, attribution: "NASA GIBS / EOSDIS" });
      if (!instance.getLayer("basemap")) {
        instance.addLayer({
          id: "basemap",
          type: "raster",
          source: "basemap",
          paint: { "raster-opacity": 0.9, "raster-saturation": -0.3, "raster-contrast": 0.1 },
        });
      }
      return;
    }
    const source = instance.getSource("basemap") as maplibregl.RasterTileSource | undefined;
    source?.setTiles([tileUrl]);
  }, [tileUrl, ready]);

  // Push filtered data into the sources.
  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;
    const write = (id: string, features: MapFeature[]) => {
      const source = instance.getSource(id) as maplibregl.GeoJSONSource | undefined;
      source?.setData({ type: "FeatureCollection", features } as FeatureCollection);;
    };
    write("locations", locationFeatures(locations));
    write("hotspots", hotspotFeatures(hotspots, category, severity));
    write("reports", showReports ? reportFeatures(reports, category, severity) : []);
  }, [locations, hotspots, reports, category, severity, showReports, ready]);

  // Fly to the item chosen from the keyboard-reachable list.
  useEffect(() => {
    const instance = map.current;
    if (!instance || !focus) return;
    instance.easeTo({ center: [focus.lon, focus.lat], duration: 600, zoom: Math.max(instance.getZoom(), 5) });
  }, [focus]);

  return <div ref={container} className="h-full w-full" />;
}
