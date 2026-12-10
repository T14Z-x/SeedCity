import { DEFAULT_MAP_PRESET } from "./realMap";
import type { CameraMode, CityMode, CityParams, ThemePreset } from "./types";

export const DEFAULT_CITY_PARAMS: CityParams = {
  mode: "procedural",
  seed: 402819,
  density: 0.78,
  maxHeight: 7.8,
  timeOfDay: 14.2,
  preset: "monochrome",
  autoOrbit: true,
  cameraMode: "orbit",
  mapLat: DEFAULT_MAP_PRESET.lat,
  mapLon: DEFAULT_MAP_PRESET.lon,
  mapLabel: DEFAULT_MAP_PRESET.label,
  showSatellite: true,
  showLabels: true,
};

const VALID_PRESETS: readonly ThemePreset[] = [
  "monochrome",
  "golden",
  "cyberpunk",
];

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function parseFinite(raw: string | null, fallback: number): number {
  if (raw === null) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

export function parseParamsFromSearch(search: string): CityParams {
  const qs = new URLSearchParams(search);
  const rawPreset = qs.get("preset");
  const preset: ThemePreset = VALID_PRESETS.includes(rawPreset as ThemePreset)
    ? (rawPreset as ThemePreset)
    : DEFAULT_CITY_PARAMS.preset;

  const rawOrbit = qs.get("orbit");
  const autoOrbit =
    rawOrbit === null
      ? DEFAULT_CITY_PARAMS.autoOrbit
      : rawOrbit !== "0" && rawOrbit !== "false";

  const rawCam = qs.get("cam");
  const cameraMode: CameraMode =
    rawCam === "helicopter" || rawCam === "heli"
      ? "helicopter"
      : rawCam === "car"
      ? "car"
      : "orbit";

  const rawMode = qs.get("mode");
  const mode: CityMode = rawMode === "realmap" ? "realmap" : "procedural";

  const mapLat = Number(
    clamp(
      parseFinite(qs.get("lat"), DEFAULT_CITY_PARAMS.mapLat),
      -85,
      85
    ).toFixed(5)
  );
  const mapLon = Number(
    clamp(
      parseFinite(qs.get("lon"), DEFAULT_CITY_PARAMS.mapLon),
      -180,
      180
    ).toFixed(5)
  );
  const rawLabel = qs.get("loc");
  const mapLabel =
    rawLabel && rawLabel.trim().length > 0
      ? rawLabel.trim().slice(0, 48)
      : DEFAULT_CITY_PARAMS.mapLabel;

  const rawSat = qs.get("sat");
  const showSatellite = rawSat === null ? true : rawSat !== "0" && rawSat !== "false";

  const rawLabels = qs.get("labels");
  const showLabels = rawLabels === null ? true : rawLabels !== "0" && rawLabels !== "false";

  return {
    mode,
    seed: Math.round(
      clamp(parseFinite(qs.get("seed"), DEFAULT_CITY_PARAMS.seed), 1, 999999)
    ),
    density: Number(
      clamp(
        parseFinite(qs.get("density"), DEFAULT_CITY_PARAMS.density),
        0.25,
        1.0
      ).toFixed(2)
    ),
    maxHeight: Number(
      clamp(
        parseFinite(qs.get("height"), DEFAULT_CITY_PARAMS.maxHeight),
        3.5,
        11.5
      ).toFixed(1)
    ),
    timeOfDay: Number(
      clamp(
        parseFinite(qs.get("time"), DEFAULT_CITY_PARAMS.timeOfDay),
        0.0,
        24.0
      ).toFixed(1)
    ),
    preset,
    autoOrbit,
    cameraMode,
    mapLat,
    mapLon,
    mapLabel,
    showSatellite,
    showLabels,
  };
}

export function buildQueryString(params: CityParams): string {
  const qs = new URLSearchParams();
  qs.set("mode", params.mode);
  if (params.mode === "realmap") {
    qs.set("lat", params.mapLat.toFixed(5));
    qs.set("lon", params.mapLon.toFixed(5));
    qs.set("loc", params.mapLabel);
    qs.set("sat", params.showSatellite ? "1" : "0");
    qs.set("labels", params.showLabels ? "1" : "0");
  } else {
    qs.set("seed", String(params.seed));
    qs.set("density", params.density.toFixed(2));
  }
  qs.set("height", params.maxHeight.toFixed(1));
  qs.set("time", params.timeOfDay.toFixed(1));
  qs.set("preset", params.preset);
  qs.set("orbit", params.autoOrbit ? "1" : "0");
  qs.set("cam", params.cameraMode);
  return qs.toString();
}

export function syncParamsToUrl(params: CityParams): void {
  if (typeof window === "undefined") return;
  const query = buildQueryString(params);
  const nextUrl = `${window.location.pathname}?${query}`;
  window.history.replaceState(null, "", nextUrl);
}

export function buildShareUrl(params: CityParams): string {
  if (typeof window === "undefined") return "";
  return `${window.location.origin}${window.location.pathname}?${buildQueryString(
    params
  )}`;
}

export function generateRandomSeed(): number {
  return Math.floor(100000 + Math.random() * 899999);
}

export function formatTimeOfDay(hour: number): string {
  const normalized = ((hour % 24) + 24) % 24;
  const h = Math.floor(normalized);
  const m = Math.round((normalized - h) * 60);
  const displayH = m === 60 ? (h + 1) % 24 : h;
  const displayM = m === 60 ? 0 : m;
  return `${String(displayH).padStart(2, "0")}:${String(displayM).padStart(2, "0")}`;
}
