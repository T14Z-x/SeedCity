import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import type {
  OsmAreaPolygon,
  OsmBuildingPolygon,
  OsmLandmark,
  OsmRoadPolyline,
  RealMapData,
} from "@/lib/types";

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
] as const;

const HALF_EXTENT = 10.9; // Slight inset inside the 22x22 city extent on the 24x24 plinth
const CACHE_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours
const DISK_CACHE_DIR = path.join(process.cwd(), ".cache", "osm");

interface CacheEntry {
  data: RealMapData;
  fetchedAt: number;
}

const mapCache = new Map<string, CacheEntry>();

function readDiskCache(key: string): RealMapData | null {
  try {
    const file = path.join(DISK_CACHE_DIR, `${key}.json`);
    if (!fs.existsSync(file)) return null;
    const stat = fs.statSync(file);
    if (Date.now() - stat.mtimeMs > CACHE_TTL_MS) return null;
    return JSON.parse(fs.readFileSync(file, "utf8")) as RealMapData;
  } catch {
    return null;
  }
}

function writeDiskCache(key: string, data: RealMapData): void {
  try {
    fs.mkdirSync(DISK_CACHE_DIR, { recursive: true });
    fs.writeFileSync(
      path.join(DISK_CACHE_DIR, `${key}.json`),
      JSON.stringify(data),
      "utf8"
    );
  } catch {
    // Non-fatal if filesystem is read-only
  }
}

interface OverpassGeomPoint {
  lat: number;
  lon: number;
}

interface OverpassElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  geometry?: OverpassGeomPoint[];
}

interface OverpassResponse {
  elements?: OverpassElement[];
}

function deterministicHash01(id: number): number {
  let x = (id ^ 0x45d9f3b) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return x / 4294967296;
}

function clampCoord(v: number): number {
  return Math.max(-HALF_EXTENT, Math.min(HALF_EXTENT, v));
}

function polygonArea(pts: [number, number][]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i]!;
    const [x2, z2] = pts[(i + 1) % pts.length]!;
    sum += x1 * z2 - x2 * z1;
  }
  return Math.abs(sum) * 0.5;
}

function parseBuildingHeightMeters(
  tags: Record<string, string>,
  id: number,
  footprintAreaDiorama: number
): { meters: number; hasExact: boolean } {
  const rawHeight = tags["height"];
  if (rawHeight) {
    const match = rawHeight.match(/[\d.]+/);
    if (match) {
      const val = parseFloat(match[0]);
      if (Number.isFinite(val) && val > 2 && val < 350) {
        return { meters: val, hasExact: true };
      }
    }
  }

  const rawLevels = tags["building:levels"];
  if (rawLevels) {
    const levels = parseFloat(rawLevels);
    if (Number.isFinite(levels) && levels >= 1 && levels <= 90) {
      return { meters: levels * 3.3 + 1.2, hasExact: true };
    }
  }

  // Deterministic height estimation for untagged Dhaka / urban buildings
  const h = deterministicHash01(id);
  const bType = tags["building"] ?? "yes";
  if (
    bType === "commercial" ||
    bType === "office" ||
    bType === "university" ||
    bType === "hospital"
  ) {
    return { meters: 18 + h * 26, hasExact: false };
  }
  if (bType === "apartments" || bType === "residential") {
    return { meters: 14 + h * 18, hasExact: false };
  }
  if (bType === "house" || bType === "hut" || bType === "shed" || bType === "garage") {
    return { meters: 5 + h * 5, hasExact: false };
  }

  // Larger footprint buildings tend to be taller multi-story structures
  const sizeBoost = Math.min(18, Math.sqrt(footprintAreaDiorama) * 18);
  return { meters: 9 + sizeBoost + h * 15, hasExact: false };
}

function classifyRoad(highway: string): {
  tier: "major" | "secondary" | "residential";
  width: number;
} | null {
  switch (highway) {
    case "motorway":
    case "trunk":
    case "primary":
    case "primary_link":
      return { tier: "major", width: 0.44 };
    case "secondary":
    case "secondary_link":
    case "tertiary":
    case "tertiary_link":
      return { tier: "secondary", width: 0.3 };
    case "residential":
    case "unclassified":
    case "living_street":
    case "service":
      return { tier: "residential", width: 0.18 };
    default:
      return null;
  }
}

async function fetchSingleOverpass(
  endpoint: string,
  query: string,
  timeoutMs: number
): Promise<OverpassResponse> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "SeedCityDiorama/1.0 (https://localhost)",
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${endpoint}`);
    }
    return (await res.json()) as OverpassResponse;
  } catch (err) {
    clearTimeout(timeoutId);
    throw err instanceof Error ? err : new Error(String(err));
  }
}

async function fetchOverpass(query: string): Promise<OverpassResponse> {
  // Race the fastest Overpass mirrors in parallel so a slow/rate-limited mirror
  // never stalls map loading for 15-30 seconds.
  try {
    return await Promise.any(
      OVERPASS_ENDPOINTS.map((endpoint) =>
        fetchSingleOverpass(endpoint, query, 25000)
      )
    );
  } catch (aggErr) {
    if (aggErr instanceof AggregateError && aggErr.errors.length > 0) {
      const first = aggErr.errors[0];
      throw first instanceof Error ? first : new Error(String(first));
    }
    throw new Error("All Overpass mirrors failed or timed out");
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const lat = Number(searchParams.get("lat"));
  const lon = Number(searchParams.get("lon"));
  const radius = Math.max(
    180,
    Math.min(600, Number(searchParams.get("radius")) || 380)
  );
  const label = (searchParams.get("label") ?? "Custom Location").slice(0, 64);

  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) {
    return NextResponse.json(
      { error: "Invalid lat/lon coordinates" },
      { status: 400 }
    );
  }

  const cacheKey = `${lat.toFixed(4)}_${lon.toFixed(4)}_${radius}`;
  const cached = mapCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return NextResponse.json(cached.data);
  }

  const diskCached = readDiskCache(cacheKey);
  if (diskCached) {
    mapCache.set(cacheKey, { data: diskCached, fetchedAt: Date.now() });
    return NextResponse.json(diskCached);
  }

  const metersPerDegLat = 111320;
  const metersPerDegLon = 111320 * Math.cos((lat * Math.PI) / 180);
  const dLat = radius / metersPerDegLat;
  const dLon = radius / metersPerDegLon;

  const south = (lat - dLat).toFixed(6);
  const north = (lat + dLat).toFixed(6);
  const west = (lon - dLon).toFixed(6);
  const east = (lon + dLon).toFixed(6);
  const bbox = `${south},${west},${north},${east}`;

  const query = `
    [out:json][timeout:25];
    (
      way["building"](${bbox});
      way["highway"~"^(motorway|trunk|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|residential|unclassified|living_street|service)$"](${bbox});
      way["natural"="water"](${bbox});
      way["waterway"="riverbank"](${bbox});
      way["leisure"~"^(park|pitch|playground)$"](${bbox});
      way["landuse"~"^(grass|recreation_ground|reservoir|basin)$"](${bbox});
      node["name"]["amenity"~"^(university|college|hospital|mosque|marketplace|school)$"](${bbox});
      node["name"]["place"~"^(suburb|neighbourhood|quarter)$"](${bbox});
    );
    out tags geom qt;
  `;

  try {
    const raw = await fetchOverpass(query);
    const elements = raw.elements ?? [];

    const scale = HALF_EXTENT / radius;
    const project = (pt: OverpassGeomPoint): [number, number] => {
      const dxMeters = (pt.lon - lon) * metersPerDegLon;
      const dyMeters = (pt.lat - lat) * metersPerDegLat;
      // Three.js: +X = East, -Z = North
      return [dxMeters * scale, -dyMeters * scale];
    };

    const buildings: OsmBuildingPolygon[] = [];
    const roads: OsmRoadPolyline[] = [];
    const areas: OsmAreaPolygon[] = [];
    const candidateLandmarks: (OsmLandmark & { priority: number })[] = [];

    // First pass: extract roads so we can identify major commercial corridors
    const majorRoadPts: [number, number][] = [];

    for (const el of elements) {
      if (el.type === "node" && el.lat !== undefined && el.lon !== undefined && el.tags) {
        const name = el.tags["name:en"] ?? el.tags["name"];
        if (name && name.length <= 36) {
          const [px, pz] = project({ lat: el.lat, lon: el.lon });
          if (Math.abs(px) <= HALF_EXTENT - 0.8 && Math.abs(pz) <= HALF_EXTENT - 0.8) {
            const isMajorPoi =
              el.tags["amenity"] === "university" ||
              el.tags["amenity"] === "hospital" ||
              Boolean(el.tags["place"]);
            candidateLandmarks.push({
              name,
              x: Number(px.toFixed(2)),
              z: Number(pz.toFixed(2)),
              y: 2.8,
              kind: "landmark",
              priority: isMajorPoi ? 10 : 6,
            });
          }
        }
        continue;
      }

      if (el.type !== "way" || !el.geometry || el.geometry.length < 2 || !el.tags) {
        continue;
      }
      const tags = el.tags;

      // Roads
      if (tags["highway"]) {
        const roadInfo = classifyRoad(tags["highway"]);
        if (!roadInfo) continue;

        const projected = el.geometry.map(project);
        const clipped: [number, number][] = [];
        for (const [x, z] of projected) {
          const cx = clampCoord(x);
          const cz = clampCoord(z);
          const prev = clipped[clipped.length - 1];
          if (!prev || Math.hypot(cx - prev[0], cz - prev[1]) > 0.03) {
            clipped.push([Number(cx.toFixed(3)), Number(cz.toFixed(3))]);
          }
        }
        if (clipped.length >= 2) {
          roads.push({
            points: clipped,
            width: roadInfo.width,
            tier: roadInfo.tier,
          });
          if (roadInfo.tier === "major" || roadInfo.tier === "secondary") {
            for (let k = 0; k < clipped.length; k += 2) {
              majorRoadPts.push(clipped[k]!);
            }
            const rName = tags["name:en"] ?? tags["name"];
            if (rName && rName.length <= 32) {
              const mid = clipped[Math.floor(clipped.length / 2)]!;
              if (Math.abs(mid[0]) <= HALF_EXTENT - 1.2 && Math.abs(mid[1]) <= HALF_EXTENT - 1.2) {
                candidateLandmarks.push({
                  name: rName,
                  x: mid[0],
                  z: mid[1],
                  y: 1.5,
                  kind: "road",
                  priority: roadInfo.tier === "major" ? 9 : 5,
                });
              }
            }
          }
        }
      }
    }

    // Second pass: buildings & areas (with corridor height boost)
    for (const el of elements) {
      if (el.type !== "way" || !el.geometry || el.geometry.length < 4 || !el.tags) {
        continue;
      }
      const tags = el.tags;

      if (tags["building"]) {
        const projected = el.geometry.map(project);
        const hasInside = projected.some(
          ([x, z]) => Math.abs(x) <= HALF_EXTENT && Math.abs(z) <= HALF_EXTENT
        );
        if (!hasInside) continue;

        const clipped: [number, number][] = projected
          .slice(0, -1)
          .map(([x, z]) => [clampCoord(x), clampCoord(z)]);

        if (clipped.length < 3) continue;
        const area = polygonArea(clipped);
        if (area < 0.004) continue;

        // Centroid for corridor proximity & landmark placement
        let cx = 0;
        let cz = 0;
        for (const [vx, vz] of clipped) {
          cx += vx;
          cz += vz;
        }
        cx /= clipped.length;
        cz /= clipped.length;

        let { meters, hasExact } = parseBuildingHeightMeters(tags, el.id, area);

        // Commercial corridor boost: buildings near major roads (e.g. Pragati Sarani) rise taller
        if (!hasExact && majorRoadPts.length > 0) {
          let nearMajor = false;
          for (let m = 0; m < majorRoadPts.length; m++) {
            const [rx, rz] = majorRoadPts[m]!;
            if (Math.abs(cx - rx) < 1.35 && Math.abs(cz - rz) < 1.35) {
              nearMajor = true;
              break;
            }
          }
          if (nearMajor) {
            meters *= 1.48;
          }
        }

        // Dramatic architectural diorama height proportion
        const dioramaHeight = Math.max(0.28, Math.min(6.0, meters * scale * 2.15));

        buildings.push({
          points: clipped,
          height: Number(dioramaHeight.toFixed(3)),
          shade: Number((0.28 + deterministicHash01(el.id * 7) * 0.72).toFixed(3)),
          hasExactHeight: hasExact,
        });

        const bName = tags["name:en"] ?? tags["name"];
        if (bName && bName.length <= 34 && area > 0.06) {
          candidateLandmarks.push({
            name: bName,
            x: Number(cx.toFixed(2)),
            z: Number(cz.toFixed(2)),
            y: Number((dioramaHeight + 0.9).toFixed(2)),
            kind: "landmark",
            priority: tags["amenity"] === "university" ? 11 : 7,
          });
        }
        continue;
      }

      // Water & Parks
      const isWater =
        tags["natural"] === "water" ||
        tags["waterway"] === "riverbank" ||
        tags["landuse"] === "reservoir" ||
        tags["landuse"] === "basin";
      const isPark =
        tags["leisure"] === "park" ||
        tags["leisure"] === "pitch" ||
        tags["leisure"] === "playground" ||
        tags["landuse"] === "grass" ||
        tags["landuse"] === "recreation_ground";

      if (isWater || isPark) {
        const projected = el.geometry.map(project);
        const hasInside = projected.some(
          ([x, z]) => Math.abs(x) <= HALF_EXTENT && Math.abs(z) <= HALF_EXTENT
        );
        if (!hasInside) continue;

        const clipped: [number, number][] = projected
          .slice(0, -1)
          .map(([x, z]) => [clampCoord(x), clampCoord(z)]);
        if (clipped.length >= 3 && polygonArea(clipped) > 0.02) {
          areas.push({
            points: clipped,
            kind: isWater ? "water" : "park",
          });

          const aName = tags["name:en"] ?? tags["name"];
          if (isWater && aName && aName.length <= 30) {
            let cx = 0;
            let cz = 0;
            for (const [vx, vz] of clipped) {
              cx += vx;
              cz += vz;
            }
            cx /= clipped.length;
            cz /= clipped.length;
            candidateLandmarks.push({
              name: aName,
              x: Number(cx.toFixed(2)),
              z: Number(cz.toFixed(2)),
              y: 1.4,
              kind: "water",
              priority: 9,
            });
          }
        }
      }
    }

    // Deduplicate & spatially declutter landmarks (max 10 crisp labels)
    candidateLandmarks.sort((a, b) => b.priority - a.priority);
    const landmarks: OsmLandmark[] = [];
    const seenNames = new Set<string>();
    for (const c of candidateLandmarks) {
      if (landmarks.length >= 10) break;
      const key = c.name.toLowerCase();
      if (seenNames.has(key)) continue;
      const tooClose = landmarks.some(
        (existing) => Math.hypot(existing.x - c.x, existing.z - c.z) < 3.4
      );
      if (tooClose) continue;
      seenNames.add(key);
      landmarks.push({
        name: c.name,
        x: c.x,
        z: c.z,
        y: c.y,
        kind: c.kind,
      });
    }

    const result: RealMapData = {
      label,
      lat,
      lon,
      radiusMeters: radius,
      buildings,
      roads,
      areas,
      landmarks,
    };

    mapCache.set(cacheKey, { data: result, fetchedAt: Date.now() });
    writeDiskCache(cacheKey, result);
    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load OpenStreetMap data";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
