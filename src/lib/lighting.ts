import * as THREE from "three";
import type { ThemePreset } from "./types";

export interface LightingState {
  backgroundHex: string;
  fogHex: string;
  fogDensity: number;
  sunPosition: [number, number, number];
  sunColor: string;
  sunIntensity: number;
  fillColor: string;
  fillIntensity: number;
  ambientColor: string;
  ambientIntensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  windowEmissiveIntensity: number;
  windowEmissiveColor: string;
  buildingBaseColor: string;
  buildingRoughness: number;
  buildingMetalness: number;
  sidewalkColor: string;
  roadColor: string;
  plinthColor: string;
  bloomIntensity: number;
  bloomThreshold: number;
  nightFactor: number;
}

export interface PresetConfig {
  id: ThemePreset;
  label: string;
  defaultTime: number;
  description: string;
}

export const THEME_PRESETS: readonly PresetConfig[] = [
  {
    id: "monochrome",
    label: "Studio Monochrome",
    defaultTime: 14.2,
    description: "Architectural clay & concrete studio model",
  },
  {
    id: "golden",
    label: "Golden Hour",
    defaultTime: 17.8,
    description: "Warm low-angle sunlight with dramatic shadows",
  },
  {
    id: "cyberpunk",
    label: "Cyberpunk Night",
    defaultTime: 22.0,
    description: "Deep midnight fog with neon cyan & amber bloom",
  },
] as const;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

function lerpColorHex(hexA: string, hexB: string, t: number): string {
  const cA = new THREE.Color(hexA);
  const cB = new THREE.Color(hexB);
  cA.lerp(cB, clamp01(t));
  return `#${cA.getHexString()}`;
}

/**
 * Computes continuous physically-inspired lighting, fog, sun trajectory,
 * and emissive intensities for any timeOfDay in [0, 24] and ThemePreset.
 */
export function computeLightingState(
  timeOfDay: number,
  preset: ThemePreset
): LightingState {
  const hour = ((timeOfDay % 24) + 24) % 24;

  // Daylight curve: 0 at night, 1 at midday. Sunrise ~6.0, Sunset ~18.8.
  const sunrise = smoothstep(5.0, 7.8, hour);
  const sunset = 1.0 - smoothstep(17.2, 20.0, hour);
  const dayFactor = clamp01(sunrise * sunset);
  const nightFactor = 1.0 - dayFactor;

  // Golden hour peak around dawn (6.2) and dusk (18.0)
  const dawnGlow = Math.exp(-Math.pow((hour - 6.3) / 1.35, 2));
  const duskGlow = Math.exp(-Math.pow((hour - 18.0) / 1.45, 2));
  const goldenFactor = clamp01(Math.max(dawnGlow, duskGlow));

  // Sun / Moon orbital trajectory
  let sunX: number;
  let sunY: number;
  let sunZ: number;

  if (dayFactor > 0.08) {
    // Map [5.5 .. 19.5] to [0 .. PI]
    const progress = clamp01((hour - 5.5) / 14.0);
    const elevation = Math.sin(progress * Math.PI);
    const azimuth = (progress - 0.5) * Math.PI * 1.15;
    const radius = 28;
    sunX = Math.sin(azimuth) * radius;
    sunY = Math.max(4.5, elevation * 26 + 3.5);
    sunZ = Math.cos(azimuth) * 16 + 4;
  } else {
    // Soft moonlight angle at night
    const nightProgress = hour >= 19.5 ? (hour - 19.5) / 10 : (hour + 4.5) / 10;
    const azimuth = (nightProgress - 0.5) * Math.PI * 0.9;
    sunX = Math.sin(azimuth) * 22;
    sunY = 17;
    sunZ = -14;
  }

  if (preset === "monochrome") {
    // Minimalist dark studio backdrop (#09090B) with crisp architectural clay lighting
    const bgHex = lerpColorHex("#070709", "#0b0b0e", dayFactor);
    const sunColor = lerpColorHex(
      "#8fa8c8",
      lerpColorHex("#ffffff", "#ffe8d0", goldenFactor * 0.45),
      dayFactor
    );
    const sunIntensity = lerpNum(0.85, 2.75, dayFactor);
    const windowEmissive = lerpNum(1.55, 0.06, smoothstep(0.1, 0.7, dayFactor));

    return {
      backgroundHex: bgHex,
      fogHex: bgHex,
      fogDensity: lerpNum(0.017, 0.013, dayFactor),
      sunPosition: [sunX, sunY, sunZ],
      sunColor,
      sunIntensity,
      fillColor: "#9aa6b8",
      fillIntensity: lerpNum(0.32, 0.55, dayFactor),
      ambientColor: "#d4d8df",
      ambientIntensity: lerpNum(0.24, 0.48, dayFactor),
      hemiSkyColor: lerpColorHex("#222733", "#e6e8ec", dayFactor),
      hemiGroundColor: "#141418",
      hemiIntensity: lerpNum(0.3, 0.65, dayFactor),
      windowEmissiveIntensity: windowEmissive,
      windowEmissiveColor: "#f5e7cf",
      buildingBaseColor: "#d8dadf",
      buildingRoughness: 0.84,
      buildingMetalness: 0.06,
      sidewalkColor: "#3a3c42",
      roadColor: "#17181c",
      plinthColor: "#18191d",
      bloomIntensity: lerpNum(0.65, 0.25, dayFactor),
      bloomThreshold: 0.95,
      nightFactor,
    };
  }

  if (preset === "golden") {
    // Rich warm golden hour palette that still responds smoothly across 24h
    const nightBg = "#0c0a14";
    const dayBg = "#1b1d26";
    const duskBg = "#221614";
    const bgBase = lerpColorHex(nightBg, dayBg, dayFactor);
    const bgHex = lerpColorHex(bgBase, duskBg, goldenFactor * 0.85);

    const sunColor = lerpColorHex(
      "#6f88b8",
      lerpColorHex("#fff1d6", "#ff8d47", clamp01(goldenFactor * 1.15)),
      dayFactor
    );
    const sunIntensity = lerpNum(0.75, 3.1, dayFactor) + goldenFactor * 0.5;
    const windowEmissive =
      lerpNum(2.1, 0.12, smoothstep(0.15, 0.8, dayFactor)) +
      goldenFactor * 0.75;

    return {
      backgroundHex: bgHex,
      fogHex: bgHex,
      fogDensity: lerpNum(0.019, 0.014, dayFactor),
      sunPosition: [sunX, Math.max(4.0, sunY * (1 - goldenFactor * 0.28)), sunZ],
      sunColor,
      sunIntensity,
      fillColor: lerpColorHex("#3a4b73", "#ffb67a", goldenFactor),
      fillIntensity: lerpNum(0.3, 0.6, dayFactor),
      ambientColor: lerpColorHex("#3a3852", "#ffdcc2", clamp01(dayFactor + goldenFactor * 0.4)),
      ambientIntensity: lerpNum(0.22, 0.46, dayFactor),
      hemiSkyColor: lerpColorHex("#1e2038", "#ffbe85", clamp01(dayFactor * 0.7 + goldenFactor * 0.6)),
      hemiGroundColor: "#1f1512",
      hemiIntensity: lerpNum(0.28, 0.68, dayFactor),
      windowEmissiveIntensity: windowEmissive,
      windowEmissiveColor: "#ffbe6b",
      buildingBaseColor: "#e2d5c8",
      buildingRoughness: 0.72,
      buildingMetalness: 0.14,
      sidewalkColor: "#3b3533",
      roadColor: "#18161a",
      plinthColor: "#1a1718",
      bloomIntensity: lerpNum(0.85, 0.4, dayFactor) + goldenFactor * 0.2,
      bloomThreshold: 0.88,
      nightFactor,
    };
  }

  // Cyberpunk Night preset
  const bgHex = lerpColorHex("#05060c", "#0f1526", dayFactor * 0.7);
  const sunColor = lerpColorHex("#4fd1ff", "#c4ddff", dayFactor);
  const sunIntensity = lerpNum(0.9, 1.9, dayFactor);
  const windowEmissive = lerpNum(2.85, 0.95, smoothstep(0.2, 0.9, dayFactor));

  return {
    backgroundHex: bgHex,
    fogHex: lerpColorHex("#070914", "#121a2e", dayFactor * 0.65),
    fogDensity: lerpNum(0.022, 0.015, dayFactor),
    sunPosition: [sunX, sunY, sunZ],
    sunColor,
    sunIntensity,
    fillColor: "#ff5c93",
    fillIntensity: lerpNum(0.55, 0.35, dayFactor),
    ambientColor: "#384b7a",
    ambientIntensity: lerpNum(0.26, 0.42, dayFactor),
    hemiSkyColor: "#1b2d52",
    hemiGroundColor: "#190c1e",
    hemiIntensity: lerpNum(0.45, 0.6, dayFactor),
    windowEmissiveIntensity: windowEmissive,
    windowEmissiveColor: "#8ef6ff",
    buildingBaseColor: "#384359",
    buildingRoughness: 0.52,
    buildingMetalness: 0.42,
    sidewalkColor: "#1e2433",
    roadColor: "#0c0f17",
    plinthColor: "#0d1018",
    bloomIntensity: lerpNum(1.25, 0.55, dayFactor),
    bloomThreshold: 0.78,
    nightFactor,
  };
}
