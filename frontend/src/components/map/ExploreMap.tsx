import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

interface ExploreMapProps {
  lat: number;
  lon: number;
  onPick: (lat: number, lon: number) => void;
  bbox: number[] | null;
  tileUrl: string;
  attribute: string;
  markerLabel: string;
}

export default function ExploreMap({ lat, lon, onPick, bbox, tileUrl, attribute, markerLabel }: ExploreMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const marker = useRef<maplibregl.Marker | null>(null);
  const onPickRef = useRef(onPick);
  const [ready, setReady] = useState(false);
  const [tileError, setTileError] = useState(false);

  onPickRef.current = onPick;

  useEffect(() => {
    if (!container.current || map.current) return;

    const instance = new maplibregl.Map({
      container: container.current,
      style: {
        version: 8,
        sources: {
          gibs: { type: "raster", tiles: [tileUrl], tileSize: 256, attribution: attribute },
          aoi: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
        },
        layers: [
          { id: "void", type: "background", paint: { "background-color": "#101B17" } },
          {
            id: "gibs",
            type: "raster",
            source: "gibs",
            paint: { "raster-opacity": 0.92, "raster-saturation": -0.25, "raster-contrast": 0.08 },
          },
          { id: "aoi-fill", type: "fill", source: "aoi", paint: { "fill-color": "#56BDAA", "fill-opacity": 0.12 } },
          {
            id: "aoi-line",
            type: "line",
            source: "aoi",
            paint: { "line-color": "#B9D66B", "line-width": 1.4, "line-dasharray": [3, 2] },
          },
        ],
      },
      center: [lon, lat],
      zoom: 8.2,
      attributionControl: { compact: true },
      maxZoom: 9,
    });

    map.current = instance;
    instance.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");

    // The AOI layers live in the inline style above. "load" waits for a complete
    // first render, which never comes when the imagery tiles are missing, so
    // treat the parsed style as ready instead.
    instance.once("style.load", () => setReady(true));
    if (instance.isStyleLoaded()) setReady(true);

    instance.on("click", (event) => {
      onPickRef.current(event.lngLat.lat, event.lngLat.lng);
    });

    // GIBS has no mosaic for some dates. Say so instead of leaving a black box.
    instance.on("error", (event) => {
      const message = String(event.error?.message ?? "");
      const sourceId = (event as unknown as { sourceId?: string }).sourceId;
      if (sourceId === "gibs" || /not found|404/i.test(message)) setTileError(true);
    });

    return () => {
      instance.remove();
      map.current = null;
      // StrictMode remounts this effect: the old marker died with the old map.
      marker.current = null;
      setReady(false);
    };
    // tileUrl intentionally excluded: the source is refreshed in a separate effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Probe one tile of the current layer: if that date has no mosaic, the map
  // stays black, so explain it instead of showing an empty panel.
  useEffect(() => {
    if (!ready || !tileUrl) return;
    let cancelled = false;
    const zoom = 3;
    const span = 2 ** zoom;
    const x = Math.floor(((lon + 180) / 360) * span);
    const latRad = (lat * Math.PI) / 180;
    const y = Math.floor(
      ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * span,
    );
    const url = tileUrl
      .replace("{z}", String(zoom))
      .replace("{y}", String(y))
      .replace("{x}", String(x));
    setTileError(false);
    fetch(url, { mode: "cors" })
      .then((response) => {
        if (!cancelled) setTileError(!response.ok);
      })
      .catch(() => {
        if (!cancelled) setTileError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [ready, tileUrl, lat, lon]);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const source = instance.getSource("gibs") as maplibregl.RasterTileSource | undefined;
    if (source) {
      source.setTiles([tileUrl]);
    }
  }, [tileUrl]);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    if (!marker.current) {
      const element = document.createElement("div");
      element.className = "ts-marker";
      element.innerHTML =
        '<span class="ts-marker-ring"></span><span class="ts-marker-dot"></span><span class="ts-marker-label"></span>';
      marker.current = new maplibregl.Marker({ element, anchor: "center" }).setLngLat([lon, lat]).addTo(instance);
    } else {
      marker.current.setLngLat([lon, lat]);
    }
    const label = marker.current.getElement().querySelector(".ts-marker-label");
    if (label) label.textContent = markerLabel;
  }, [lat, lon, markerLabel]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;
    const source = instance.getSource("aoi") as maplibregl.GeoJSONSource | undefined;
    if (!source) return;
    if (!bbox || bbox.length !== 4) {
      source.setData({ type: "FeatureCollection", features: [] });
      return;
    }
    const [west, south, east, north] = bbox;
    source.setData({
      type: "Feature",
      properties: {},
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [west, south],
            [east, south],
            [east, north],
            [west, north],
            [west, south],
          ],
        ],
      },
    });
  }, [bbox, ready]);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    instance.easeTo({ center: [lon, lat], duration: 700 });
  }, [lat, lon]);

  return (
    <div className="relative h-full w-full">
      <div ref={container} className="h-full w-full" />
      {tileError && ready && (
        <div className="pointer-events-none absolute right-4 top-4 max-w-[300px] border border-mist/20 bg-ink/85 px-3 py-2 text-[11px] leading-relaxed text-mist/70">
          NASA GIBS has no mosaic for this date, so the map stays black. Change the layer or the
          date window.
        </div>
      )}
      <style>{`
        .ts-marker { position: relative; width: 1px; height: 1px; }
        .ts-marker-ring { position: absolute; left: -22px; top: -22px; width: 44px; height: 44px; border: 1px solid rgba(185,214,107,0.55); border-radius: 999px; animation: ts-pulse 2.8s ease-out infinite; }
        .ts-marker-dot { position: absolute; left: -3px; top: -3px; width: 6px; height: 6px; border-radius: 999px; background: #B9D66B; box-shadow: 0 0 14px 3px rgba(185,214,107,0.55); }
        .ts-marker-label { position: absolute; left: 18px; top: -30px; white-space: nowrap; font-family: 'JetBrains Mono', monospace; font-size: 9px; letter-spacing: 0.14em; text-transform: uppercase; color: #f3f0e8; background: rgba(8,14,28,0.82); border: 1px solid rgba(182,184,209,0.22); padding: 4px 8px; }
        @keyframes ts-pulse { 0% { transform: scale(0.6); opacity: 0.9; } 100% { transform: scale(1.35); opacity: 0; } }
        .maplibregl-ctrl-attrib { background: rgba(16,27,23,0.7) !important; color: #78966A !important; font-size: 9px !important; }
        .maplibregl-ctrl-attrib a { color: #56BDAA !important; }
        .maplibregl-ctrl-group { background: rgba(8,14,28,0.8) !important; border: 1px solid rgba(182,184,209,0.2) !important; }
        .maplibregl-ctrl-group button span { filter: invert(0.9); }
      `}</style>
    </div>
  );
}
