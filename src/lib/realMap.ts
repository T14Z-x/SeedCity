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
