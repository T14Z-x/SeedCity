export type ThemePreset = "monochrome" | "golden" | "cyberpunk";

export type CameraMode = "orbit" | "helicopter" | "car";

export type CityMode = "procedural" | "realmap";

export interface CityParams {
  mode: CityMode;
  seed: number;
  density: number;
  maxHeight: number;
  timeOfDay: number;
  preset: ThemePreset;
  autoOrbit: boolean;
  cameraMode: CameraMode;
  mapLat: number;
  mapLon: number;
  mapLabel: string;
  showSatellite: boolean;
  showLabels: boolean;
}

export interface OsmBuildingPolygon {
  /** Local diorama [x, z] vertices in [-11, +11] */
  points: [number, number][];
  /** Base height in diorama units (at default height scale) */
  height: number;
  /** Deterministic architectural shade [0..1] */
  shade: number;
  hasExactHeight: boolean;
}

export interface OsmRoadPolyline {
  points: [number, number][];
  width: number;
  tier: "major" | "secondary" | "residential";
}

export interface OsmAreaPolygon {
  points: [number, number][];
  kind: "water" | "park";
}

export interface OsmLandmark {
  name: string;
  x: number;
  z: number;
  y: number;
  kind: "landmark" | "road" | "water";
}

export interface RealMapData {
  label: string;
  lat: number;
  lon: number;
  radiusMeters: number;
  buildings: OsmBuildingPolygon[];
  roads: OsmRoadPolyline[];
  areas: OsmAreaPolygon[];
  landmarks: OsmLandmark[];
}

export interface TelemetryData {
  fps: number;
  buildingCount: number;
  triangleCount: number;
}

export interface RoadSegment {
  x: number;
  z: number;
  width: number;
  length: number;
  axis: "x" | "z";
  isMainAvenue: boolean;
}

export interface SidewalkBlock {
  x: number;
  z: number;
  width: number;
  depth: number;
}

export interface BoxInstanceData {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  shade: number; // 0..1 deterministic architectural tint variation
  uvScaleX: number;
  uvScaleY: number;
}

export interface TaperedTowerInstanceData {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  shade: number;
}

export interface HvacInstanceData {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
}

export interface AntennaInstanceData {
  x: number;
  y: number;
  z: number;
  height: number;
  radius: number;
}

export interface BeaconInstanceData {
  x: number;
  y: number;
  z: number;
  phase: number;
  speed: number;
}

export interface VehicleData {
  axis: "x" | "z";
  laneCoord: number; // fixed coordinate perpendicular to travel
  initialPos: number; // starting position along travel axis
  direction: 1 | -1;
  speed: number;
  length: number;
  width: number;
  height: number;
  shade: number;
}

export interface GeneratedCity {
  plinthSize: number;
  cityExtent: number;
  buildingCount: number;
  roads: RoadSegment[];
  sidewalks: SidewalkBlock[];
  buildingBoxes: BoxInstanceData[];
  taperedTowers: TaperedTowerInstanceData[];
  hvacUnits: HvacInstanceData[];
  antennas: AntennaInstanceData[];
  beacons: BeaconInstanceData[];
  vehicles: VehicleData[];
}
