import { createRng, type SeededRng } from "./prng";
import type {
  AntennaInstanceData,
  BeaconInstanceData,
  BoxInstanceData,
  GeneratedCity,
  HvacInstanceData,
  RoadSegment,
  SidewalkBlock,
  TaperedTowerInstanceData,
  VehicleData,
} from "./types";

const PLINTH_SIZE = 24;
const CITY_EXTENT = 22; // [-11, +11]
const HALF_EXTENT = CITY_EXTENT / 2;
const SIDEWALK_HEIGHT = 0.12;

interface AxisBand {
  start: number;
  end: number;
  type: "road" | "block";
  isMainAvenue?: boolean;
}

/**
 * Partitions [-HALF_EXTENT, +HALF_EXTENT] along one axis into alternating
 * buildable block bands and carved road bands (main avenues + cross-streets).
 */
function partitionAxis(rng: SeededRng): AxisBand[] {
  // Choose 4 or 5 block rows/columns -> 3 or 4 interior roads
  const roadCount = rng.chance(0.55) ? 4 : 3;
  const mainIndex = rng.int(0, roadCount - 1);

  const roadWidths: number[] = [];
  for (let i = 0; i < roadCount; i++) {
    const isMain = i === mainIndex || (roadCount === 4 && i === (mainIndex + 2) % roadCount && rng.chance(0.45));
    roadWidths.push(isMain ? 1.55 : 1.02);
  }

  const totalRoadWidth = roadWidths.reduce((acc, w) => acc + w, 0);
  const blockCount = roadCount + 1;
  const availableBlockSpace = CITY_EXTENT - totalRoadWidth;

  // Assign slightly varied weights to each block band so the grid feels organic
  const weights: number[] = [];
  let weightSum = 0;
  for (let i = 0; i < blockCount; i++) {
    const w = rng.range(0.78, 1.28);
    weights.push(w);
    weightSum += w;
  }

  const bands: AxisBand[] = [];
  let cursor = -HALF_EXTENT;

  for (let i = 0; i < blockCount; i++) {
    const bw = (availableBlockSpace * (weights[i] as number)) / weightSum;
    bands.push({
      start: cursor,
      end: cursor + bw,
      type: "block",
    });
    cursor += bw;

    if (i < roadCount) {
      const rw = roadWidths[i] as number;
      bands.push({
        start: cursor,
        end: cursor + rw,
        type: "road",
        isMainAvenue: rw > 1.3,
      });
      cursor += rw;
    }
  }

  return bands;
}

/**
 * Pure deterministic procedural city generator.
 * Driven strictly by seed, density [0.25..1.0], and maxHeight [3.5..11.5].
 */
export function generateCity(
  seed: number,
  density: number,
  maxHeight: number
): GeneratedCity {
  const rng = createRng(seed);

  const xBands = partitionAxis(rng);
  const zBands = partitionAxis(rng);

  const roads: RoadSegment[] = [];
  const sidewalks: SidewalkBlock[] = [];
  const buildingBoxes: BoxInstanceData[] = [];
  const taperedTowers: TaperedTowerInstanceData[] = [];
  const hvacUnits: HvacInstanceData[] = [];
  const antennas: AntennaInstanceData[] = [];
  const beacons: BeaconInstanceData[] = [];
  const vehicles: VehicleData[] = [];

  // Record road segments along Z (vertical roads at constant X) and X (horizontal roads at constant Z)
  const zRoads = xBands.filter((b) => b.type === "road");
  const xRoads = zBands.filter((b) => b.type === "road");

  for (const r of zRoads) {
    const width = r.end - r.start;
    roads.push({
      x: (r.start + r.end) * 0.5,
      z: 0,
      width,
      length: CITY_EXTENT,
      axis: "z",
      isMainAvenue: Boolean(r.isMainAvenue),
    });
  }

  for (const r of xRoads) {
    const width = r.end - r.start;
    roads.push({
      x: 0,
      z: (r.start + r.end) * 0.5,
      width,
      length: CITY_EXTENT,
      axis: "x",
      isMainAvenue: Boolean(r.isMainAvenue),
    });
  }

  // Downtown skyline core slightly offset from origin per seed
  const coreX = rng.range(-2.6, 2.6);
  const coreZ = rng.range(-2.6, 2.6);

  // Secondary sub-cluster for more interesting skyline rhythm
  const subCoreX = -coreX * 0.75 + rng.range(-3.0, 3.0);
  const subCoreZ = -coreZ * 0.75 + rng.range(-3.0, 3.0);

  let buildingCount = 0;

  const xBlocks = xBands.filter((b) => b.type === "block");
  const zBlocks = zBands.filter((b) => b.type === "block");

  for (const xb of xBlocks) {
    for (const zb of zBlocks) {
      const bw = xb.end - xb.start;
      const bd = zb.end - zb.start;
      if (bw < 1.0 || bd < 1.0) continue;

      const cx = (xb.start + xb.end) * 0.5;
      const cz = (zb.start + zb.end) * 0.5;

      // Raised sidewalk parcel inset slightly from the asphalt curb
      const curbInset = 0.08;
      sidewalks.push({
        x: cx,
        z: cz,
        width: bw - curbInset * 2,
        depth: bd - curbInset * 2,
      });

      // Subdivide block into buildable plots
      const usableStartX = xb.start + 0.22;
      const usableEndX = xb.end - 0.22;
      const usableStartZ = zb.start + 0.22;
      const usableEndZ = zb.end - 0.22;
      const usableW = usableEndX - usableStartX;
      const usableD = usableEndZ - usableStartZ;
      if (usableW < 0.65 || usableD < 0.65) continue;

      // Target plot size ~0.85 to 1.35 units so we get ~160-280 buildings total
      const cols = Math.max(1, Math.min(4, Math.round(usableW / rng.range(0.95, 1.25))));
      const rows = Math.max(1, Math.min(4, Math.round(usableD / rng.range(0.95, 1.25))));

      const cellW = usableW / cols;
      const cellD = usableD / rows;

      for (let ix = 0; ix < cols; ix++) {
        for (let iz = 0; iz < rows; iz++) {
          const px = usableStartX + (ix + 0.5) * cellW;
          const pz = usableStartZ + (iz + 0.5) * cellD;

          // Radial skyline influence (Gaussian falloff from primary + secondary cores)
          const dPrimary = Math.hypot(px - coreX, pz - coreZ);
          const dSub = Math.hypot(px - subCoreX, pz - subCoreZ);
          const primaryFactor = Math.exp(-(dPrimary * dPrimary) / 42);
          const subFactor = 0.55 * Math.exp(-(dSub * dSub) / 28);
          const skylineFactor = Math.min(1, Math.max(primaryFactor, subFactor));

          // Occupancy probability scales with density and downtown proximity
          const occupancyProb = Math.min(
            0.97,
            density * (0.68 + 0.36 * skylineFactor)
          );
          if (!rng.chance(occupancyProb)) continue;

          buildingCount += 1;

          // Plot footprint with slight setback gap between neighbors
          const gapX = Math.min(0.16, cellW * 0.14);
          const gapZ = Math.min(0.16, cellD * 0.14);
          const baseW = Math.max(0.45, (cellW - gapX) * rng.range(0.8, 0.98));
          const baseD = Math.max(0.45, (cellD - gapZ) * rng.range(0.8, 0.98));

          // Building height driven by skyline curve, density, and maxHeight
          const densityHeightBoost = 0.65 + 0.35 * density;
          const rawHeight =
            (0.55 + skylineFactor * maxHeight * rng.range(0.58, 1.08)) *
            densityHeightBoost;
          const totalHeight = Math.max(0.48, Math.min(maxHeight * 1.06, rawHeight));

          const shade = rng.range(0.25, 1.0);
          const archStyle = rng.next();

          let roofY = SIDEWALK_HEIGHT;
          let roofW = baseW;
          let roofD = baseD;

          if (totalHeight > 2.6 && archStyle < 0.42) {
            // Style A: Stepped Skyscraper Setback (podium + main shaft + upper crown)
            const podiumH = totalHeight * rng.range(0.18, 0.28);
            const shaftH = totalHeight * rng.range(0.45, 0.56);
            const crownH = Math.max(0.35, totalHeight - podiumH - shaftH);

            buildingBoxes.push({
              x: px,
              y: SIDEWALK_HEIGHT + podiumH * 0.5,
              z: pz,
              sx: baseW,
              sy: podiumH,
              sz: baseD,
              shade: shade * 0.9,
              uvScaleX: Math.max(1, Math.round(baseW * 2)),
              uvScaleY: Math.max(1, Math.round(podiumH * 1.6)),
            });

            const shaftW = baseW * rng.range(0.76, 0.86);
            const shaftD = baseD * rng.range(0.76, 0.86);
            buildingBoxes.push({
              x: px,
              y: SIDEWALK_HEIGHT + podiumH + shaftH * 0.5,
              z: pz,
              sx: shaftW,
              sy: shaftH,
              sz: shaftD,
              shade,
              uvScaleX: Math.max(1, Math.round(shaftW * 2)),
              uvScaleY: Math.max(1, Math.round(shaftH * 1.6)),
            });

            const crownW = shaftW * rng.range(0.66, 0.78);
            const crownD = shaftD * rng.range(0.66, 0.78);
            buildingBoxes.push({
              x: px,
              y: SIDEWALK_HEIGHT + podiumH + shaftH + crownH * 0.5,
              z: pz,
              sx: crownW,
              sy: crownH,
              sz: crownD,
              shade: Math.min(1, shade * 1.08),
              uvScaleX: Math.max(1, Math.round(crownW * 2)),
              uvScaleY: Math.max(1, Math.round(crownH * 1.6)),
            });

            roofY = SIDEWALK_HEIGHT + podiumH + shaftH + crownH;
            roofW = crownW;
            roofD = crownD;
          } else if (totalHeight > 2.2 && archStyle < 0.66) {
            // Style B: Tapered Architectural Tower (box podium + tapered spire shaft)
            const podiumH = totalHeight * rng.range(0.22, 0.34);
            const taperH = totalHeight - podiumH;

            buildingBoxes.push({
              x: px,
              y: SIDEWALK_HEIGHT + podiumH * 0.5,
              z: pz,
              sx: baseW,
              sy: podiumH,
              sz: baseD,
              shade: shade * 0.92,
              uvScaleX: Math.max(1, Math.round(baseW * 2)),
              uvScaleY: Math.max(1, Math.round(podiumH * 1.6)),
            });

            const taperW = baseW * rng.range(0.84, 0.94);
            const taperD = baseD * rng.range(0.84, 0.94);
            taperedTowers.push({
              x: px,
              y: SIDEWALK_HEIGHT + podiumH + taperH * 0.5,
              z: pz,
              sx: taperW,
              sy: taperH,
              sz: taperD,
              shade: Math.min(1, shade * 1.05),
            });

            roofY = SIDEWALK_HEIGHT + podiumH + taperH;
            roofW = taperW * 0.55;
            roofD = taperD * 0.55;
          } else {
            // Style C: Modernist Slab / Mid-rise / Podium Block
            buildingBoxes.push({
              x: px,
              y: SIDEWALK_HEIGHT + totalHeight * 0.5,
              z: pz,
              sx: baseW,
              sy: totalHeight,
              sz: baseD,
              shade,
              uvScaleX: Math.max(1, Math.round(baseW * 2)),
              uvScaleY: Math.max(1, Math.round(totalHeight * 1.6)),
            });

            roofY = SIDEWALK_HEIGHT + totalHeight;
            roofW = baseW;
            roofD = baseD;
          }

          // Rooftop HVAC mechanical units
          if (roofW > 0.38 && roofD > 0.38 && rng.chance(0.72)) {
            const unitCount = rng.chance(0.45) ? 2 : 1;
            for (let u = 0; u < unitCount; u++) {
              const hx = Math.min(roofW * 0.38, rng.range(0.14, 0.28));
              const hz = Math.min(roofD * 0.38, rng.range(0.14, 0.28));
              const hy = rng.range(0.08, 0.17);
              const offX = rng.range(-(roofW - hx) * 0.34, (roofW - hx) * 0.34);
              const offZ = rng.range(-(roofD - hz) * 0.34, (roofD - hz) * 0.34);

              hvacUnits.push({
                x: px + offX,
                y: roofY + hy * 0.5,
                z: pz + offZ,
                sx: hx,
                sy: hy,
                sz: hz,
              });
            }
          }

          // Antennas & blinking aviation beacons on tall towers
          if (totalHeight > Math.max(2.6, maxHeight * 0.48) && rng.chance(0.55)) {
            const antH = rng.range(0.55, 1.35);
            const antOffX = rng.range(-roofW * 0.16, roofW * 0.16);
            const antOffZ = rng.range(-roofD * 0.16, roofD * 0.16);

            antennas.push({
              x: px + antOffX,
              y: roofY + antH * 0.5,
              z: pz + antOffZ,
              height: antH,
              radius: 0.022,
            });

            if (totalHeight > maxHeight * 0.58 || rng.chance(0.45)) {
              beacons.push({
                x: px + antOffX,
                y: roofY + antH + 0.035,
                z: pz + antOffZ,
                phase: rng.range(0, Math.PI * 2),
                speed: rng.range(1.6, 2.8),
              });
            }
          }
        }
      }
    }
  }

  // Generate 28 living traffic vehicles distributed cleanly across road lanes
  const targetVehicles = 28;
  if (roads.length > 0) {
    for (let i = 0; i < targetVehicles; i++) {
      const road = roads[i % roads.length] as RoadSegment;
      const direction: 1 | -1 = rng.chance(0.5) ? 1 : -1;
      const laneOffset = road.width * 0.24 * (direction === 1 ? 1 : -1);
      const laneCoord =
        road.axis === "z" ? road.x + laneOffset : road.z - laneOffset;

      vehicles.push({
        axis: road.axis,
        laneCoord,
        initialPos: rng.range(-HALF_EXTENT, HALF_EXTENT),
        direction,
        speed: rng.range(1.6, 3.1) * (road.isMainAvenue ? 1.2 : 0.95),
        length: rng.range(0.32, 0.44),
        width: rng.range(0.16, 0.2),
        height: rng.range(0.1, 0.14),
        shade: rng.range(0.25, 0.95),
      });
    }
  }

  return {
    plinthSize: PLINTH_SIZE,
    cityExtent: CITY_EXTENT,
    buildingCount,
    roads,
    sidewalks,
    buildingBoxes,
    taperedTowers,
    hvacUnits,
    antennas,
    beacons,
    vehicles,
  };
}
