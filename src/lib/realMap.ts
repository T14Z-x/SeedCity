export interface MapPreset {
  id: string;
  label: string;
  shortLabel: string;
  lat: number;
  lon: number;
  radiusMeters: number;
}

export const MAP_PRESETS: readonly MapPreset[] = [
  {
    id: "aftabnagar",
    label: "Aftabnagar, Dhaka",
    shortLabel: "Aftabnagar",
    lat: 23.7654,
    lon: 90.4368,
    radiusMeters: 380,
  },
  {
    id: "badda",
    label: "Badda, Dhaka",
    shortLabel: "Badda",
    lat: 23.7805,
    lon: 90.4264,
    radiusMeters: 380,
  },
  {
    id: "hatirjheel",
    label: "Hatirjheel, Dhaka",
    shortLabel: "Hatirjheel",
    lat: 23.7695,
    lon: 90.4158,
    radiusMeters: 420,
  },
] as const;

export const DEFAULT_MAP_PRESET = MAP_PRESETS[0]!;

const HALF_EXTENT = 10.9;

/**
 * Converts a local diorama position (x, z) back into real-world (lat, lon)
 * using the exact inverse of the projection in /api/osm.
 */
export function dioramaToLatLon(
  x: number,
  z: number,
  centerLat: number,
  centerLon: number,
  radiusMeters: number
): { lat: number; lon: number } {
  const scale = HALF_EXTENT / radiusMeters;
  const dxMeters = x / scale;
  const dyMeters = -z / scale;
  const metersPerDegLat = 111320;
  const metersPerDegLon = 111320 * Math.cos((centerLat * Math.PI) / 180);

  return {
    lat: centerLat + dyMeters / metersPerDegLat,
    lon: centerLon + dxMeters / metersPerDegLon,
  };
}

/**
 * Builds a zero-API-key Google Street View deep link at the exact GPS
 * coordinate and compass heading (0 = North, 90 = East, 180 = South, 270 = West).
 */
export function buildStreetViewUrl(
  lat: number,
  lon: number,
  headingDeg = 0
): string {
  const normalizedHeading = ((Math.round(headingDeg) % 360) + 360) % 360;
  return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat.toFixed(
    6
  )},${lon.toFixed(6)}&heading=${normalizedHeading}`;
}
