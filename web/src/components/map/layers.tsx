"use client";
import type { FeatureCollection } from "geojson";

import type { ExpressionSpecification, GeoJSONSource, LayerSpecification, MapLayerMouseEvent } from "maplibre-gl";
import { useEffect, useMemo } from "react";
import { RISK_HEX, SENSOR_HEX, SENSOR_HEX_LIGHT } from "@/lib/colors";
import { useMap, useMapTheme } from "./base-map";
import { useExploreScope } from "@/components/explore/scope";

type FC = FeatureCollection;
const EMPTY: FC = { type: "FeatureCollection", features: [] };

/** Overlay colors per basemap theme. Dark mode glows toward white-hot; on paper that
 *  vanishes, so light mode stays in saturated, darker embers. */
export const LAYER_COLORS = {
  dark: {
    density: [0, "rgba(0,0,0,0)", 0.12, "#3d1218", 0.3, "#7a1526", 0.5, "#c22b2a", 0.7, "#f0592a", 0.85, "#ff9a3d", 1, "#fff3d6"],
    sensor: SENSOR_HEX,
    // ember halo behind each detection, by age (glows on the dark basemap)
    hotspotGlow: ["interpolate", ["linear"], ["get", "a"], 0, "#ff7a2a", 1, "#c22b2a", 3, "#5a1220"] as ExpressionSpecification | null,
    hotspotGlowOpacity: 0.38,
    hotspotStroke: "#fff4dc",
    regionLine: "#ffb37a",
    riskLine: "#0b0907",
    selected: "#fff4dc",
    signature: "#ff7a2a",
    signatureGlow: "#ff5a1f",
    aoiLine: "#ffc46b",
    aoiPoint: "#0b0907",
  },
  light: {
    density: [0, "rgba(0,0,0,0)", 0.12, "#f6c9a0", 0.35, "#f08a4a", 0.6, "#d2452a", 0.85, "#a8262a", 1, "#6e1420"],
    sensor: SENSOR_HEX_LIGHT,
    // on the light basemap a faint halo in the dot's own colour: an orange halo
    // under blue dots mixes into green
    hotspotGlow: null as ExpressionSpecification | null,
    hotspotGlowOpacity: 0.14,
    hotspotStroke: "#2a1a12",
    regionLine: "#b5532a",
    riskLine: "#3a2a20",
    selected: "#1a1410",
    signature: "#c2410c",
    signatureGlow: "#f07a2a",
    aoiLine: "#c2410c",
    aoiPoint: "#fffaf2",
  },
} as const;

/** A zoom interpolation with every stop's output multiplied by ``factor``. */
export function scaleStops(expr: ExpressionSpecification, factor: number): ExpressionSpecification {
  const [op, how, input, ...stops] = expr as unknown[];
  return [op, how, input, ...stops.map((v, i) => (i % 2 === 0 ? v : ["*", factor, v]))] as unknown as ExpressionSpecification;
}

export const useLayerColors = () => LAYER_COLORS[useMapTheme()];

/** Keep a GeoJSON source in sync with `data`. */
export function useGeoJson(id: string, data: FC | null | undefined, opts: { promoteId?: string } = {}) {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    if (!map.getSource(id)) map.addSource(id, { type: "geojson", data: data ?? EMPTY, promoteId: opts.promoteId });
    return () => {
      try {
        if (map.getStyle() && map.getSource(id)) {
          for (const l of map.getStyle().layers) if ("source" in l && l.source === id) map.removeLayer(l.id);
          map.removeSource(id);
        }
      } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, id]);
  useEffect(() => {
    (map?.getSource(id) as GeoJSONSource | undefined)?.setData(data ?? EMPTY);
  }, [map, id, data]);
}

export function useLayer(spec: LayerSpecification, before?: string) {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    if (!map.getLayer(spec.id)) map.addLayer(spec, before && map.getLayer(before) ? before : undefined);
    return () => {
      try {
        if (map.getStyle() && map.getLayer(spec.id)) map.removeLayer(spec.id);
      } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, spec.id]);
  // live paint, layout and filter updates
  const paint = JSON.stringify("paint" in spec ? spec.paint : {});
  const layout = JSON.stringify("layout" in spec ? spec.layout : {});
  const filter = JSON.stringify("filter" in spec ? (spec.filter ?? null) : null);
  useEffect(() => {
    if (!map?.getLayer(spec.id)) return;
    for (const [k, v] of Object.entries(JSON.parse(paint) as Record<string, unknown>)) map.setPaintProperty(spec.id, k, v);
    for (const [k, v] of Object.entries(JSON.parse(layout) as Record<string, unknown>)) map.setLayoutProperty(spec.id, k, v);
    map.setFilter(spec.id, JSON.parse(filter));
  }, [map, spec.id, paint, layout, filter]);
}

export interface HotspotPoint {
  lon: number;
  lat: number;
  sensor: "M" | "V";
  frp: number;
  age: number; // 0 = current week, 1..n = older (afterglow)
  /** day of the detection (partner maps only, for reporting a false positive) */
  date?: string;
}

/** Fire detections: soft glow underneath, crisp core on top, older weeks fade like embers. */
export function HotspotLayer({ points, visible = true, sensors = { M: true, V: true }, onImagery = false }: {
  points: HotspotPoint[];
  visible?: boolean;
  sensors?: { M: boolean; V: boolean };
  /** drawn over satellite imagery: same glow, a little bigger, over a soft shadow */
  onImagery?: boolean;
}) {
  const lc = useLayerColors();
  const theme = useMapTheme();
  const fc: FC = {
    type: "FeatureCollection",
    features: points
      .filter((p) => sensors[p.sensor])
      .map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: p.date ? { s: p.sensor, f: p.frp, a: p.age, d: p.date } : { s: p.sensor, f: p.frp, a: p.age } })),
  };
  useGeoJson("hotspots", fc);
  const vis = visible ? "visible" : "none";
  // a partner dashboard may bring its own light-basemap style (explore/scope.tsx)
  const explorescope = useExploreScope();
  const inScope = !!explorescope;
  const scopeLight = explorescope?.light;
  const paper = theme === "light" ? scopeLight : undefined;
  const color: ExpressionSpecification = ["match", ["get", "s"], "M", paper?.modis ?? lc.sensor.modis, paper?.viirs ?? lc.sensor.viirs];
  const fade: ExpressionSpecification = onImagery
    ? ["interpolate", ["linear"], ["get", "a"], 0, 1, 1, 0.6, 3, 0.25]
    : ["interpolate", ["linear"], ["get", "a"], 0, 1, 1, 0.45, 3, 0.12];
  // a touch larger over imagery (odlar.app); a partner map keeps one size so switching
  // between map and satellite does not make the dots jump
  const k = onImagery && !inScope ? 1.35 : 1;
  const glowRadius: ExpressionSpecification = [
    "interpolate", ["linear"], ["zoom"],
    5, ["*", k, ["case", ["==", ["get", "a"], 0], 1, 0.6], ["+", 2.5, ["*", 0.6, ["ln", ["+", 1, ["get", "f"]]]]]],
    10, ["*", k, ["case", ["==", ["get", "a"], 0], 1, 0.6], ["+", 10, ["*", 2.5, ["ln", ["+", 1, ["get", "f"]]]]]],
  ];
  // a soft dark shadow under each fire: contrast against bright clouds and sand
  // without a hard rim (only over imagery)
  useLayer({
    id: "hotspots-shade",
    type: "circle",
    source: "hotspots",
    // (not on a partner map: its own halo carries the contrast, and a dark disc under a
    // coloured dot reads as dirt; the dots also look the same on map and satellite)
    layout: { visibility: visible && onImagery && !inScope ? "visible" : "none" },
    // 1.15× the glow, scaled inside each zoom stop: MapLibre only accepts "zoom" in a
    // top-level interpolate, so wrapping glowRadius in "*" made it reject the layer
    paint: { "circle-radius": scaleStops(glowRadius, 1.15), "circle-color": "#120804", "circle-blur": 0.9, "circle-opacity": ["*", 0.45, fade] },
  });
  useLayer({
    id: "hotspots-glow",
    type: "circle",
    source: "hotspots",
    layout: { visibility: vis },
    paint: {
      "circle-radius": paper ? scaleStops(glowRadius, 0.8) : glowRadius,
      "circle-color": paper ? color : (lc.hotspotGlow ?? color),
      "circle-blur": 1,
      // on paper: a soft halo in the dot's own colour, like the dark theme's glow by age
      // (strong for this week, gone after three); it stays under its own dot
      "circle-opacity": paper
        ? ["interpolate", ["linear"], ["get", "a"], 0, 0.38, 1, 0.12, 3, 0]
        : ["*", Math.min(1, lc.hotspotGlowOpacity * (onImagery ? 1.5 : 1)), fade],
    },
  });
  useLayer({
    id: "hotspots-core",
    type: "circle",
    source: "hotspots",
    layout: { visibility: vis },
    paint: {
      "circle-radius": paper
        ? ["interpolate", ["linear"], ["zoom"], 5, ["*", k, ["match", ["get", "s"], "M", 2.6, 1.7]], 10, ["*", k, ["match", ["get", "s"], "M", 6, 3.8]]]
        : ["interpolate", ["linear"], ["zoom"], 5, ["*", k, ["match", ["get", "s"], "M", 1.8, 1.1]], 10, ["*", k, ["match", ["get", "s"], "M", 5, 3]]],
      "circle-color": color,
      "circle-opacity": paper ? ["interpolate", ["linear"], ["get", "a"], 0, 0.95, 1, 0.55, 3, 0.28] : fade,
      // a hairline only: a wider pale rim between dot and halo reads as a bullseye
      "circle-stroke-width": paper ? 0.4 : ["match", ["get", "s"], "M", 0.8, 0],
      "circle-stroke-color": paper ? paper.outline : lc.hotspotStroke,
      "circle-stroke-opacity": paper ? ["interpolate", ["linear"], ["get", "a"], 0, 0.5, 3, 0.3] : ["*", 0.5, fade],
    },
  });
  return null;
}

/** All-years density heat from the 0.1° grid. */
export function DensityLayer({ cells, visible }: { cells: [number, number, number][]; visible: boolean }) {
  const lc = useLayerColors();
  const fc: FC = {
    type: "FeatureCollection",
    features: cells.map(([lon, lat, n]) => ({ type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] }, properties: { n } })),
  };
  useGeoJson("density", fc);
  useLayer({
    id: "density-heat",
    type: "heatmap",
    source: "density",
    layout: { visibility: visible ? "visible" : "none" },
    paint: {
      "heatmap-weight": ["interpolate", ["linear"], ["sqrt", ["get", "n"]], 0, 0, 40, 1],
      "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 2, 0.5, 5, 0.75, 9, 1.8],
      "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 2, 2, 5, 7, 7, 14, 10, 34],
      "heatmap-opacity": 0.9,
      "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], ...lc.density] as ExpressionSpecification,
    },
  });
  return null;
}

export type RegionMode = "outline" | "risk" | "density" | "forecast";

/** Expected detections per 1,000 km² in a week ahead (feature-state "fd", see ForecastStates). */
export const FORECAST_STOPS: [number, string][] = [
  [0.02, "#f6c9a0"], [0.1, "#f39a5a"], [0.5, "#e2562a"], [2, "#b8321c"], [8, "#7a1616"],
];

export function RegionsLayer({
  geojson, mode, selected, onHover, onClick, visible = true, leafOnly = true,
}: {
  geojson: FC | null;
  mode: RegionMode;
  selected?: string | null;
  onHover?: (p: { slug: string; name_az: string; name_en: string; risk_level?: string; probability?: number } | null, e?: MapLayerMouseEvent) => void;
  onClick?: (slug: string) => void;
  visible?: boolean;
  leafOnly?: boolean;
}) {
  const map = useMap();
  const lc = useLayerColors();
  const regionTheme = useMapTheme();
  const regionScope = useExploreScope();
  const scopeRegionLine = regionScope?.light?.regionLine;
  const paperLine = regionTheme === "light" ? scopeRegionLine : undefined;
  useGeoJson("regions", geojson, { promoteId: "id" });
  const filter: ExpressionSpecification = leafOnly ? ["!=", ["get", "level"], "country"] : ["==", ["get", "level"], "country"];
  // a partner with full-resolution tiles draws everything from those (see BorderTiles); the
  // simplified shapes stay as the data source (names, risk) but are not drawn or hovered
  const tiled = !!regionScope?.borders;
  const vis = visible && !tiled ? "visible" : "none";
  const riskColor: ExpressionSpecification = [
    "match", ["get", "risk_level"],
    "low", RISK_HEX.low, "moderate", RISK_HEX.moderate, "high", RISK_HEX.high, "very_high", RISK_HEX.very_high, "extreme", RISK_HEX.extreme,
    "rgba(0,0,0,0)",
  ];
  useLayer(
    {
      id: "regions-fill",
      type: "fill",
      source: "regions",
      filter,
      layout: { visibility: vis },
      paint: {
        "fill-color": mode === "risk" ? riskColor : mode === "forecast"
          ? ["interpolate", ["linear"], ["coalesce", ["feature-state", "fd"], 0], ...FORECAST_STOPS.flat()] as ExpressionSpecification
          : "#ff7a2a",
        "fill-opacity":
          mode === "forecast"
            ? ["case", ["<", ["coalesce", ["feature-state", "fd"], 0], 0.01], 0,
              ["boolean", ["feature-state", "hover"], false], 0.85, 0.66] as ExpressionSpecification
            : mode === "risk"
            ? ["case", ["boolean", ["feature-state", "hover"], false], 0.62, 0.42]
            : mode === "density"
              ? ["interpolate", ["linear"], ["get", "density"], 0, 0.02, 2, 0.12, 10, 0.4]
              : ["case", ["boolean", ["feature-state", "hover"], false], 0.1, 0.0],
      },
    },
    "places",
  );
  useLayer(
    {
      id: "regions-line",
      type: "line",
      source: "regions",
      filter,
      layout: { visibility: vis },
      paint: {
        "line-color": mode === "risk" ? lc.riskLine : (paperLine ?? lc.regionLine),
        // a partner map shows one country: its provinces are the map, visible from the first view
        "line-opacity": mode === "risk" ? 0.55 : regionScope ? 0.7 : 0.28,
        "line-width": regionScope ? ["interpolate", ["linear"], ["zoom"], 3, 0.7, 6, 1, 10, 1.5] : ["interpolate", ["linear"], ["zoom"], 5, 0.4, 10, 1.2],
      },
    },
    "places",
  );
  useLayer(
    {
      id: "regions-selected",
      type: "line",
      source: "regions",
      filter: ["==", ["get", "slug"], selected ?? "__none__"],
      layout: { visibility: vis },
      paint: { "line-color": lc.selected, "line-width": 2.2 },
    },
    "places",
  );

  useEffect(() => {
    if (!map || !visible) return;
    let hovered: number | string | null = null;
    const move = (e: MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f) return;
      if (hovered !== null && hovered !== f.id) map.setFeatureState({ source: "regions", id: hovered }, { hover: false });
      hovered = f.id ?? null;
      if (hovered !== null) map.setFeatureState({ source: "regions", id: hovered }, { hover: true });
      map.getCanvas().style.cursor = onClick ? "pointer" : "";
      onHover?.(f.properties as never, e);
    };
    const leave = () => {
      if (hovered !== null) map.setFeatureState({ source: "regions", id: hovered }, { hover: false });
      hovered = null;
      map.getCanvas().style.cursor = "";
      onHover?.(null);
    };
    const click = (e: MapLayerMouseEvent) => {
      const slug = e.features?.[0]?.properties?.slug;
      if (slug && onClick) onClick(slug);
    };
    map.on("mousemove", "regions-fill", move);
    map.on("mouseleave", "regions-fill", leave);
    map.on("click", "regions-fill", click);
    return () => {
      map.off("mousemove", "regions-fill", move);
      map.off("mouseleave", "regions-fill", leave);
      map.off("click", "regions-fill", click);
    };
  }, [map, onHover, onClick, visible]);
  return regionScope?.borders ? (
    <BorderTiles
      tiles={regionScope.borders.tiles}
      maxzoom={regionScope.borders.maxzoom}
      geojson={geojson}
      mode={mode}
      selected={selected}
      onHover={onHover}
      onClick={onClick}
      visible={visible}
      line={mode === "risk" ? lc.riskLine : (paperLine ?? lc.regionLine)}
      selectedLine={lc.selected}
    />
  ) : null;
}

/** A partner's provinces at full resolution, from static vector tiles (layers "provinces",
 *  feature id = region id, and "borders", each shared edge once): each zoom gets the detail
 *  it needs, so borders follow the basemap's bend for bend, and the fill, hover, risk and
 *  forecast colours and the selected outline use the very same geometry. Names and risk
 *  come from the simplified shapes (``geojson``), matched by region id. */
function BorderTiles({
  tiles, maxzoom, geojson, mode, selected, onHover, onClick, visible, line, selectedLine,
}: {
  tiles: string;
  maxzoom: number;
  geojson: FC | null;
  mode: RegionMode;
  selected?: string | null;
  onHover?: (p: { slug: string; name_az: string; name_en: string; risk_level?: string; probability?: number } | null, e?: MapLayerMouseEvent) => void;
  onClick?: (slug: string) => void;
  visible: boolean;
  line: string;
  selectedLine: string;
}) {
  const map = useMap();
  const SRC = "region-borders";
  useEffect(() => {
    if (!map) return;
    if (!map.getSource(SRC)) map.addSource(SRC, { type: "vector", tiles: [tiles], minzoom: 3, maxzoom });
    return () => {
      try {
        if (map.getStyle() && map.getSource(SRC)) {
          for (const l of map.getStyle().layers) if ("source" in l && l.source === SRC) map.removeLayer(l.id);
          map.removeSource(SRC);
        }
      } catch {}
    };
  }, [map, tiles, maxzoom]);
  const props = useMemo(() => new Map((geojson?.features ?? []).map((f) => [Number(f.properties?.id), f.properties ?? {}])), [geojson]);
  const riskById = useMemo<ExpressionSpecification | string>(() => {
    const pairs = [...props].flatMap(([id, p]) => {
      const c = RISK_HEX[p.risk_level as keyof typeof RISK_HEX];
      return c ? [id, c] : [];
    });
    return pairs.length ? (["match", ["id"], ...pairs, "rgba(0,0,0,0)"] as ExpressionSpecification) : "rgba(0,0,0,0)";
  }, [props]);
  const vis = visible ? "visible" : "none";
  const hover: ExpressionSpecification = ["boolean", ["feature-state", "hover"], false];
  const fd: ExpressionSpecification = ["coalesce", ["feature-state", "fd"], 0];
  useLayer(
    {
      id: "regions-tile-fill",
      type: "fill",
      source: SRC,
      "source-layer": "provinces",
      layout: { visibility: vis },
      paint: {
        "fill-color":
          mode === "risk" ? riskById : mode === "forecast" ? (["interpolate", ["linear"], fd, ...FORECAST_STOPS.flat()] as ExpressionSpecification) : "#ff7a2a",
        "fill-opacity":
          mode === "forecast"
            ? ["case", ["<", fd, 0.01], 0, hover, 0.85, 0.66]
            : mode === "risk"
              ? ["case", hover, 0.62, 0.42]
              : ["case", hover, 0.1, 0.0],
      },
    },
    "places",
  );
  useLayer(
    {
      id: "regions-borders",
      type: "line",
      source: SRC,
      "source-layer": "borders",
      layout: { visibility: vis, "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": line,
        "line-opacity": mode === "risk" ? 0.55 : 0.7,
        "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.7, 6, 1, 10, 1.5],
      },
    },
    "places",
  );
  useLayer(
    {
      id: "regions-tile-selected",
      type: "line",
      source: SRC,
      "source-layer": "provinces",
      filter: ["==", ["get", "slug"], selected ?? "__none__"],
      layout: { visibility: vis, "line-join": "round" },
      paint: { "line-color": selectedLine, "line-width": 2.2 },
    },
    "places",
  );
  useEffect(() => {
    if (!map || !visible) return;
    const at = (id: number | string) => ({ source: SRC, sourceLayer: "provinces", id });
    let hovered: number | string | null = null;
    const move = (e: MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f || f.id == null) return;
      if (hovered !== null && hovered !== f.id) map.setFeatureState(at(hovered), { hover: false });
      hovered = f.id;
      map.setFeatureState(at(hovered), { hover: true });
      map.getCanvas().style.cursor = onClick ? "pointer" : "";
      const p = props.get(Number(f.id));
      onHover?.((p ?? null) as never, e);
    };
    const leave = () => {
      if (hovered !== null) map.setFeatureState(at(hovered), { hover: false });
      hovered = null;
      map.getCanvas().style.cursor = "";
      onHover?.(null);
    };
    const click = (e: MapLayerMouseEvent) => {
      const slug = e.features?.[0]?.properties?.slug;
      if (slug && onClick) onClick(slug);
    };
    map.on("mousemove", "regions-tile-fill", move);
    map.on("mouseleave", "regions-tile-fill", leave);
    map.on("click", "regions-tile-fill", click);
    return () => {
      map.off("mousemove", "regions-tile-fill", move);
      map.off("mouseleave", "regions-tile-fill", leave);
      map.off("click", "regions-tile-fill", click);
    };
  }, [map, onHover, onClick, visible, props]);
  return null;
}

/** Azerbaijan, ODLAR's home: a warm tint, a crisp ember border and a soft glow, so it reads
 *  as the signature on a world map without competing with the fire layers. */
export function SignatureLayer({ geojson, country = "az" }: { geojson: FC | null | undefined; country?: string }) {
  const lc = useLayerColors();
  const fc = useMemo<FC | null>(
    () =>
      geojson
        ? {
            type: "FeatureCollection",
            features: geojson.features.filter((f) => f.properties?.level === "country" && f.properties?.country === country),
          }
        : null,
    [geojson, country],
  );
  useGeoJson("signature", fc);
  useLayer(
    { id: "signature-fill", type: "fill", source: "signature", paint: { "fill-color": lc.signature, "fill-opacity": 0.07 } },
    "places",
  );
  useLayer(
    {
      id: "signature-glow",
      type: "line",
      source: "signature",
      paint: {
        "line-color": lc.signatureGlow,
        "line-width": ["interpolate", ["linear"], ["zoom"], 2, 4, 6, 10, 10, 16],
        "line-blur": ["interpolate", ["linear"], ["zoom"], 2, 4, 6, 8, 10, 12],
        "line-opacity": 0.35,
      },
    },
    "places",
  );
  useLayer(
    {
      id: "signature-line",
      type: "line",
      source: "signature",
      paint: { "line-color": lc.signature, "line-width": ["interpolate", ["linear"], ["zoom"], 2, 0.8, 6, 1.6, 10, 2.2], "line-opacity": 0.9 },
    },
    "places",
  );
  return null;
}
