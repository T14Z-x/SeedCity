"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Html } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { LightingState } from "@/lib/lighting";
import { createRng } from "@/lib/prng";
import {
  createBuildingFacadeTextures,
  createPlinthGridTexture,
} from "@/lib/textures";
import type {
  CameraMode,
  OsmRoadPolyline,
  RealMapData,
  ThemePreset,
} from "@/lib/types";

interface RealMapSceneProps {
  mapData: RealMapData;
  maxHeight: number;
  preset: ThemePreset;
  lighting: LightingState;
  showSatellite: boolean;
  showLabels: boolean;
  cameraMode: CameraMode;
}

const PLINTH_SIZE = 24;
const CITY_EXTENT = 21.8; // Exact 2 * HALF_EXTENT (10.9) match for pixel-accurate satellite alignment
const PLINTH_HEIGHT = 1.6;
const BASE_Y = 0.04;
const DIORAMA_Y_OFFSET = -0.6;

interface RoadVehicle {
  points: [number, number][];
  cumLengths: number[];
  totalLength: number;
  offset: number;
  speed: number;
  direction: 1 | -1;
  laneShift: number;
  length: number;
  width: number;
  height: number;
}

/**
 * Lightweight 2D ear-clipping triangulator for simple polygons in XZ.
 * Returns index triples referencing `pts` (assumed CCW in XZ, i.e. signedArea < 0).
 */
function triangulateXZ(pts: [number, number][]): number[] {
  const n = pts.length;
  if (n < 3) return [];
  if (n === 3) return [0, 1, 2];

  const indices: number[] = [];
  for (let i = 0; i < n; i++) indices.push(i);

  const cross2 = (a: [number, number], b: [number, number], c: [number, number]) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

  const pointInTri = (
    p: [number, number],
    a: [number, number],
    b: [number, number],
    c: [number, number]
  ) => {
    const c1 = cross2(a, b, p);
    const c2 = cross2(b, c, p);
    const c3 = cross2(c, a, p);
    return (c1 <= 0 && c2 <= 0 && c3 <= 0) || (c1 >= 0 && c2 >= 0 && c3 >= 0);
  };

  // Determine orientation
  let area2 = 0;
  for (let i = 0; i < n; i++) {
    const [x1, z1] = pts[i]!;
    const [x2, z2] = pts[(i + 1) % n]!;
    area2 += x1 * z2 - x2 * z1;
  }
  const isCCW = area2 < 0;

  const triangles: number[] = [];
  let guard = n * n;

  while (indices.length > 3 && guard-- > 0) {
    let clipped = false;
    const len = indices.length;

    for (let i = 0; i < len; i++) {
      const iPrev = indices[(i - 1 + len) % len]!;
      const iCurr = indices[i]!;
      const iNext = indices[(i + 1) % len]!;

      const a = pts[iPrev]!;
      const b = pts[iCurr]!;
      const c = pts[iNext]!;

      const cr = cross2(a, b, c);
      const convex = isCCW ? cr < -1e-7 : cr > 1e-7;
      if (!convex) continue;

      let hasInside = false;
      for (let j = 0; j < len; j++) {
        const idx = indices[j]!;
        if (idx === iPrev || idx === iCurr || idx === iNext) continue;
        if (pointInTri(pts[idx]!, a, b, c)) {
          hasInside = true;
          break;
        }
      }
      if (hasInside) continue;

      if (isCCW) {
        triangles.push(iPrev, iCurr, iNext);
      } else {
        triangles.push(iPrev, iNext, iCurr);
      }
      indices.splice(i, 1);
      clipped = true;
      break;
    }

    if (!clipped) break;
  }

  if (indices.length === 3) {
    if (isCCW) {
      triangles.push(indices[0]!, indices[1]!, indices[2]!);
    } else {
      triangles.push(indices[0]!, indices[2]!, indices[1]!);
    }
  }

  return triangles;
}

function buildBuildingsGeometries(
  mapData: RealMapData,
  heightScale: number,
  preset: ThemePreset
): { wallGeo: THREE.BufferGeometry | null; roofGeo: THREE.BufferGeometry | null } {
  const wallPositions: number[] = [];
  const wallNormals: number[] = [];
  const wallUvs: number[] = [];
  const wallColors: number[] = [];

  const roofPositions: number[] = [];
  const roofNormals: number[] = [];
  const roofColors: number[] = [];

  for (const b of mapData.buildings) {
    const pts = b.points;
    if (pts.length < 3) continue;

    // Ensure consistent winding (compute signed area in XZ)
    let signedArea = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x1, z1] = pts[i]!;
      const [x2, z2] = pts[(i + 1) % pts.length]!;
      signedArea += x1 * z2 - x2 * z1;
    }
    const ordered = signedArea > 0 ? [...pts].reverse() : pts;

    const h = Math.max(0.2, b.height * heightScale);
    const y0 = BASE_Y;
    const y1 = BASE_Y + h;

    const lum = 0.74 + b.shade * 0.26;
    const cr = lum;
    const cg = lum;
    const cb = lum * (preset === "cyberpunk" ? 1.08 : 1.0);

    // Emit crisp vertical wall quads with world-unit window UVs
    for (let i = 0; i < ordered.length; i++) {
      const [x1, z1] = ordered[i]!;
      const [x2, z2] = ordered[(i + 1) % ordered.length]!;
      const dx = x2 - x1;
      const dz = z2 - z1;
      const edgeLen = Math.hypot(dx, dz);
      if (edgeLen < 0.01) continue;

      // Outward normal for CCW polygon in XZ (y up)
      const nx = -dz / edgeLen;
      const nz = dx / edgeLen;

      const uMax = edgeLen * 0.95;
      const vMax = h * 0.95;

      // Triangle 1: (p1,y0) -> (p2,y0) -> (p2,y1)
      wallPositions.push(x1, y0, z1, x2, y0, z2, x2, y1, z2);
      wallNormals.push(nx, 0, nz, nx, 0, nz, nx, 0, nz);
      wallUvs.push(0, 0, uMax, 0, uMax, vMax);
      wallColors.push(cr, cg, cb, cr, cg, cb, cr, cg, cb);

      // Triangle 2: (p1,y0) -> (p2,y1) -> (p1,y1)
      wallPositions.push(x1, y0, z1, x2, y1, z2, x1, y1, z1);
      wallNormals.push(nx, 0, nz, nx, 0, nz, nx, 0, nz);
      wallUvs.push(0, 0, uMax, vMax, 0, vMax);
      wallColors.push(cr, cg, cb, cr, cg, cb, cr, cg, cb);
    }

    // Emit flat roof cap triangles directly with subtle darker roof contrast
    const tris = triangulateXZ(ordered);
    const rr = cr * 0.78;
    const rg = cg * 0.78;
    const rb = cb * 0.8;
    for (let t = 0; t < tris.length; t += 3) {
      const p0 = ordered[tris[t]!]!;
      const p1 = ordered[tris[t + 1]!]!;
      const p2 = ordered[tris[t + 2]!]!;
      // Winding for +Y upward normal
      roofPositions.push(p0[0], y1, p0[1], p2[0], y1, p2[1], p1[0], y1, p1[1]);
      roofNormals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
      roofColors.push(rr, rg, rb, rr, rg, rb, rr, rg, rb);
    }
  }

  let wallGeo: THREE.BufferGeometry | null = null;
  if (wallPositions.length > 0) {
    wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(wallPositions, 3)
    );
    wallGeo.setAttribute(
      "normal",
      new THREE.Float32BufferAttribute(wallNormals, 3)
    );
    wallGeo.setAttribute("uv", new THREE.Float32BufferAttribute(wallUvs, 2));
    wallGeo.setAttribute(
      "color",
      new THREE.Float32BufferAttribute(wallColors, 3)
    );
    wallGeo.computeBoundingSphere();
  }

  let roofGeo: THREE.BufferGeometry | null = null;
  if (roofPositions.length > 0) {
    roofGeo = new THREE.BufferGeometry();
    roofGeo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(roofPositions, 3)
    );
    roofGeo.setAttribute(
      "normal",
      new THREE.Float32BufferAttribute(roofNormals, 3)
    );
    roofGeo.setAttribute(
      "color",
      new THREE.Float32BufferAttribute(roofColors, 3)
    );
    roofGeo.computeBoundingSphere();
  }

  return { wallGeo, roofGeo };
}

function buildRoadsGeometry(roads: OsmRoadPolyline[]): THREE.BufferGeometry | null {
  const positions: number[] = [];
  const normals: number[] = [];

  for (const road of roads) {
    const pts = road.points;
    if (pts.length < 2) continue;
    const halfW = road.width * 0.5;
    const y = road.tier === "major" ? 0.032 : road.tier === "secondary" ? 0.028 : 0.024;

    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, z1] = pts[i]!;
      const [x2, z2] = pts[i + 1]!;
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.01) continue;

      const px = (-dz / len) * halfW;
      const pz = (dx / len) * halfW;

      const ax = x1 + px;
      const az = z1 + pz;
      const bx = x1 - px;
      const bz = z1 - pz;
      const cx = x2 - px;
      const cz = z2 - pz;
      const dxp = x2 + px;
      const dzp = z2 + pz;

      positions.push(
        ax, y, az,
        bx, y, bz,
        cx, y, cz,
        ax, y, az,
        cx, y, cz,
        dxp, y, dzp
      );
      for (let n = 0; n < 6; n++) {
        normals.push(0, 1, 0);
      }
    }
  }

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.computeBoundingSphere();
  return geo;
}

function buildAreaGeometry(
  mapData: RealMapData,
  kind: "water" | "park",
  yLevel: number
): THREE.BufferGeometry | null {
  const positions: number[] = [];
  const normals: number[] = [];

  for (const area of mapData.areas) {
    if (area.kind !== kind || area.points.length < 3) continue;
    const tris = triangulateXZ(area.points);
    for (let t = 0; t < tris.length; t += 3) {
      const p0 = area.points[tris[t]!]!;
      const p1 = area.points[tris[t + 1]!]!;
      const p2 = area.points[tris[t + 2]!]!;
      positions.push(
        p0[0], yLevel, p0[1],
        p2[0], yLevel, p2[1],
        p1[0], yLevel, p1[1]
      );
      normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    }
  }
  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.computeBoundingSphere();
  return geo;
}

function createRoadVehicles(roads: OsmRoadPolyline[]): RoadVehicle[] {
  const rng = createRng(7741);
  // Prefer major and secondary roads with meaningful length
  const candidates: { road: OsmRoadPolyline; cum: number[]; total: number }[] = [];

  for (const road of roads) {
    if (road.points.length < 2) continue;
    const cum: number[] = [0];
    let total = 0;
    for (let i = 0; i < road.points.length - 1; i++) {
      const [x1, z1] = road.points[i]!;
      const [x2, z2] = road.points[i + 1]!;
      total += Math.hypot(x2 - x1, z2 - z1);
      cum.push(total);
    }
    if (total > 2.2) {
      candidates.push({ road, cum, total });
    }
  }

  // Sort longest & highest tier first
  candidates.sort((a, b) => {
    const tierScore = (t: OsmRoadPolyline["tier"]) =>
      t === "major" ? 3 : t === "secondary" ? 2 : 1;
    return (
      tierScore(b.road.tier) * b.total - tierScore(a.road.tier) * a.total
    );
  });

  const pool = candidates.slice(0, 14);
  if (pool.length === 0) return [];

  const vehicles: RoadVehicle[] = [];
  const count = 26;
  for (let i = 0; i < count; i++) {
    const pick = pool[i % pool.length]!;
    const direction: 1 | -1 = rng.chance(0.5) ? 1 : -1;
    vehicles.push({
      points: pick.road.points,
      cumLengths: pick.cum,
      totalLength: pick.total,
      offset: rng.range(0, pick.total),
      speed: rng.range(1.1, 2.2) * (pick.road.tier === "major" ? 1.25 : 0.9),
      direction,
      laneShift: pick.road.width * 0.2 * direction,
      length: rng.range(0.24, 0.34),
      width: rng.range(0.12, 0.16),
      height: rng.range(0.08, 0.12),
    });
  }
  return vehicles;
}

export function RealMapScene({
  mapData,
  maxHeight,
  preset,
  lighting,
  showSatellite,
  showLabels,
  cameraMode,
}: RealMapSceneProps) {
  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const headRef = useRef<THREE.InstancedMesh>(null);
  const tailRef = useRef<THREE.InstancedMesh>(null);
  const prevCameraModeRef = useRef<CameraMode>(cameraMode);
  const prevHeroPosRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const [satTexture, setSatTexture] = useState<THREE.Texture | null>(null);

  const { camera } = useThree();
  const camTargetPos = useMemo(() => new THREE.Vector3(), []);
  const camLookAt = useMemo(() => new THREE.Vector3(), []);
  const smoothedLookAt = useMemo(() => new THREE.Vector3(), []);

  const heightScale = maxHeight / 7.8;

  // Load pixel-aligned free Esri World Imagery satellite texture
  useEffect(() => {
    if (!showSatellite) {
      setSatTexture(null);
      return;
    }

    let cancelled = false;
    const loader = new THREE.TextureLoader();
    const url = `/api/satellite?lat=${mapData.lat}&lon=${mapData.lon}&radius=${mapData.radiusMeters}`;

    loader.load(
      url,
      (tex) => {
        if (cancelled) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.needsUpdate = true;
        setSatTexture((prev) => {
          prev?.dispose();
          return tex;
        });
      },
      undefined,
      () => {
        if (!cancelled) setSatTexture(null);
      }
    );

    return () => {
      cancelled = true;
    };
  }, [mapData.lat, mapData.lon, mapData.radiusMeters, showSatellite]);

  useEffect(() => {
    return () => {
      satTexture?.dispose();
    };
  }, [satTexture]);

  const plinthGridTex = useMemo(() => createPlinthGridTexture(), []);
  const facadeTex = useMemo(
    () =>
      createBuildingFacadeTextures(
        Math.round(Math.abs(mapData.lat * 1000 + mapData.lon * 1000)),
        preset
      ),
    [mapData.lat, mapData.lon, preset]
  );

  useEffect(() => {
    return () => {
      plinthGridTex.dispose();
    };
  }, [plinthGridTex]);

  useEffect(() => {
    return () => {
      facadeTex.dispose();
    };
  }, [facadeTex]);

  const { wallGeo, roofGeo } = useMemo(
    () => buildBuildingsGeometries(mapData, heightScale, preset),
    [mapData, heightScale, preset]
  );

  const roadGeo = useMemo(() => buildRoadsGeometry(mapData.roads), [mapData.roads]);
  const waterGeo = useMemo(
    () => buildAreaGeometry(mapData, "water", 0.018),
    [mapData]
  );
  const parkGeo = useMemo(
    () => buildAreaGeometry(mapData, "park", 0.021),
    [mapData]
  );

  useEffect(() => {
    return () => {
      wallGeo?.dispose();
      roofGeo?.dispose();
    };
  }, [wallGeo, roofGeo]);

  useEffect(() => {
    return () => {
      roadGeo?.dispose();
    };
  }, [roadGeo]);

  useEffect(() => {
    return () => {
      waterGeo?.dispose();
      parkGeo?.dispose();
    };
  }, [waterGeo, parkGeo]);

  const plinthMaterials = useMemo(() => {
    const sideMat = new THREE.MeshStandardMaterial({
      color: lighting.plinthColor,
      roughness: 0.92,
      metalness: 0.08,
    });
    const topMat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      map: plinthGridTex,
      roughness: 0.88,
      metalness: 0.05,
    });
    return [sideMat, sideMat, topMat, sideMat, sideMat, sideMat];
  }, [lighting.plinthColor, plinthGridTex]);

  useEffect(() => {
    return () => {
      new Set(plinthMaterials).forEach((m) => m.dispose());
    };
  }, [plinthMaterials]);

  const vehicles = useMemo(() => createRoadVehicles(mapData.roads), [mapData.roads]);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame(({ clock }, delta) => {
    const bodyMesh = bodyRef.current;
    const headMesh = headRef.current;
    const tailMesh = tailRef.current;
    if (!bodyMesh || !headMesh || !tailMesh || vehicles.length === 0) return;

    const dt = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i]!;
      const rawDist = v.offset + v.direction * v.speed * t;
      const dist =
        ((rawDist % v.totalLength) + v.totalLength) % v.totalLength;

      // Find polyline segment containing `dist`
      let segIdx = 0;
      for (let s = 0; s < v.cumLengths.length - 1; s++) {
        if (dist >= v.cumLengths[s]! && dist <= v.cumLengths[s + 1]!) {
          segIdx = s;
          break;
        }
      }

      const [x1, z1] = v.points[segIdx]!;
      const [x2, z2] = v.points[segIdx + 1]!;
      const segStart = v.cumLengths[segIdx]!;
      const segLen = Math.max(0.001, v.cumLengths[segIdx + 1]! - segStart);
      const alpha = (dist - segStart) / segLen;

      const dx = x2 - x1;
      const dz = z2 - z1;
      const dirLen = Math.max(0.001, Math.hypot(dx, dz));
      const fx = (dx / dirLen) * v.direction;
      const fz = (dz / dirLen) * v.direction;
      const rx = -dz / dirLen;
      const rz = dx / dirLen;

      const x = x1 + dx * alpha + rx * v.laneShift;
      const z = z1 + dz * alpha + rz * v.laneShift;

      const edgeDist = Math.min(10.9 - Math.abs(x), 10.9 - Math.abs(z));
      const edgeScale = Math.min(1, Math.max(0.001, edgeDist / 0.55));
      const rotY = Math.atan2(fx, fz);

      dummy.position.set(x, 0.035 + v.height * 0.5 * edgeScale, z);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(
        v.width * edgeScale,
        v.height * edgeScale,
        v.length * edgeScale
      );
      dummy.updateMatrix();
      bodyMesh.setMatrixAt(i, dummy.matrix);

      const halfLen = v.length * 0.5 * edgeScale;
      dummy.position.set(
        x + fx * halfLen,
        0.035 + v.height * 0.45 * edgeScale,
        z + fz * halfLen
      );
      dummy.scale.set(
        v.width * 0.78 * edgeScale,
        0.03 * edgeScale,
        0.03 * edgeScale
      );
      dummy.updateMatrix();
      headMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(
        x - fx * halfLen,
        0.035 + v.height * 0.45 * edgeScale,
        z - fz * halfLen
      );
      dummy.updateMatrix();
      tailMesh.setMatrixAt(i, dummy.matrix);

      // Street-level Car Cam driving down the real main avenue (vehicle #0)
      if (i === 0 && cameraMode === "car") {
        camTargetPos.set(
          x + fx * 0.14,
          0.36 + DIORAMA_Y_OFFSET,
          z + fz * 0.14
        );
        camLookAt.set(
          x + fx * 4.4,
          0.95 + DIORAMA_Y_OFFSET,
          z + fz * 4.4
        );

        const jumped =
          prevCameraModeRef.current !== "car" ||
          prevHeroPosRef.current.distanceToSquared(camTargetPos) > 6;

        if (jumped) {
          camera.position.copy(camTargetPos);
          smoothedLookAt.copy(camLookAt);
        } else {
          const alpha = 1 - Math.exp(-dt * 8.5);
          camera.position.lerp(camTargetPos, alpha);
          smoothedLookAt.lerp(camLookAt, alpha);
        }
        prevHeroPosRef.current.copy(camTargetPos);
        camera.lookAt(smoothedLookAt);
      }
    }

    if (prevCameraModeRef.current === "car" && cameraMode === "orbit") {
      camera.position.set(20, 16.5, 20);
      camera.lookAt(0, 0.8, 0);
    }
    prevCameraModeRef.current = cameraMode;

    bodyMesh.instanceMatrix.needsUpdate = true;
    headMesh.instanceMatrix.needsUpdate = true;
    tailMesh.instanceMatrix.needsUpdate = true;
  });

  const waterColor =
    preset === "cyberpunk"
      ? "#071a2e"
      : preset === "golden"
      ? "#182430"
      : "#111824";

  const parkColor =
    preset === "cyberpunk"
      ? "#0d2420"
      : preset === "golden"
      ? "#243022"
      : "#1f2722";

  const hasSatellite = showSatellite && satTexture !== null;

  // Slightly darken/cool satellite imagery at night or in Cyberpunk preset
  const satelliteTint =
    preset === "cyberpunk"
      ? "#5b7699"
      : lighting.nightFactor > 0.6
      ? "#6b768c"
      : preset === "golden"
      ? "#f7dfc8"
      : "#d9dce2";

  return (
    <group>
      {/* Cutaway Architectural Plinth */}
      <mesh
        position={[0, -PLINTH_HEIGHT * 0.5, 0]}
        material={plinthMaterials}
        receiveShadow
        castShadow
      >
        <boxGeometry args={[PLINTH_SIZE, PLINTH_HEIGHT, PLINTH_SIZE]} />
      </mesh>

      {/* Plinth Base Rim */}
      <mesh position={[0, -PLINTH_HEIGHT + 0.04, 0]} receiveShadow>
        <boxGeometry args={[PLINTH_SIZE + 0.12, 0.08, PLINTH_SIZE + 0.12]} />
        <meshStandardMaterial
          color="#0c0d10"
          roughness={0.75}
          metalness={0.25}
        />
      </mesh>

      {/* Base Terrain Ground Plane (Real Satellite Imagery OR Studio Clay) */}
      <mesh
        position={[0, 0.012, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[CITY_EXTENT, CITY_EXTENT]} />
        {hasSatellite ? (
          <meshStandardMaterial
            map={satTexture}
            color={satelliteTint}
            roughness={0.94}
            metalness={0.02}
          />
        ) : (
          <meshStandardMaterial
            color={lighting.sidewalkColor}
            roughness={0.92}
            metalness={0.04}
          />
        )}
      </mesh>

      {/* Real Water Bodies (reflective sheen over satellite or studio clay) */}
      {waterGeo && (
        <mesh geometry={waterGeo} receiveShadow>
          <meshStandardMaterial
            color={waterColor}
            roughness={0.14}
            metalness={0.72}
            transparent={hasSatellite}
            opacity={hasSatellite ? 0.55 : 1}
          />
        </mesh>
      )}

      {/* Real Parks & Green Spaces (Studio Clay mode only; satellite already shows real trees) */}
      {parkGeo && !hasSatellite && (
        <mesh geometry={parkGeo} receiveShadow>
          <meshStandardMaterial
            color={parkColor}
            roughness={0.94}
            metalness={0.02}
          />
        </mesh>
      )}

      {/* Real OSM Road Network (subtle blend over satellite, solid in studio clay) */}
      {roadGeo && (
        <mesh geometry={roadGeo} receiveShadow>
          <meshStandardMaterial
            color={lighting.roadColor}
            roughness={0.88}
            metalness={0.06}
            transparent={hasSatellite}
            opacity={hasSatellite ? 0.28 : 1}
          />
        </mesh>
      )}

      {/* Floating 3D Landmark & Street Labels */}
      {showLabels &&
        mapData.landmarks &&
        mapData.landmarks.map((lm, idx) => {
          const pinY = Math.max(1.2, lm.y * heightScale);
          return (
            <group key={`lm-${idx}-${lm.name}`} position={[lm.x, pinY, lm.z]}>
              {/* Subtle vertical leader stem */}
              <mesh position={[0, -pinY * 0.45, 0]}>
                <cylinderGeometry args={[0.012, 0.012, pinY * 0.9, 4]} />
                <meshBasicMaterial
                  color="#ffffff"
                  transparent
                  opacity={0.35}
                />
              </mesh>
              <Html
                center
                distanceFactor={26}
                zIndexRange={[10, 0]}
                style={{ pointerEvents: "none" }}
              >
                <div className="flex items-center gap-1.5 rounded-md border border-white/15 bg-[#09090B]/80 px-2 py-0.5 text-[10px] font-medium whitespace-nowrap text-zinc-100 shadow-lg backdrop-blur-md">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      lm.kind === "water"
                        ? "bg-sky-400"
                        : lm.kind === "road"
                        ? "bg-amber-400"
                        : "bg-emerald-400"
                    }`}
                  />
                  <span>{lm.name}</span>
                </div>
              </Html>
            </group>
          );
        })}

      {/* Merged Real OSM Building Walls (Windowed + Emissive) */}
      {wallGeo && (
        <mesh geometry={wallGeo} castShadow receiveShadow>
          <meshStandardMaterial
            vertexColors
            color={lighting.buildingBaseColor}
            map={facadeTex.diffuseMap}
            emissive={lighting.windowEmissiveColor}
            emissiveMap={facadeTex.emissiveMap}
            emissiveIntensity={lighting.windowEmissiveIntensity}
            roughness={lighting.buildingRoughness}
            metalness={lighting.buildingMetalness}
          />
        </mesh>
      )}

      {/* Merged Real OSM Building Roof Caps (Clean Matte) */}
      {roofGeo && (
        <mesh geometry={roofGeo} castShadow receiveShadow>
          <meshStandardMaterial
            vertexColors
            color={lighting.buildingBaseColor}
            roughness={Math.min(0.95, lighting.buildingRoughness + 0.1)}
            metalness={lighting.buildingMetalness * 0.5}
          />
        </mesh>
      )}

      {/* Living Traffic Following Real Streets */}
      {vehicles.length > 0 && (
        <group>
          <instancedMesh
            key={`osm-veh-body-${vehicles.length}`}
            ref={bodyRef}
            args={[undefined, undefined, vehicles.length]}
            castShadow
          >
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial
              color="#71717a"
              roughness={0.45}
              metalness={0.45}
            />
          </instancedMesh>
          <instancedMesh
            key={`osm-veh-head-${vehicles.length}`}
            ref={headRef}
            args={[undefined, undefined, vehicles.length]}
          >
            <boxGeometry args={[1, 1, 1]} />
            <meshBasicMaterial color={[3.2, 3.0, 2.5]} toneMapped={false} />
          </instancedMesh>
          <instancedMesh
            key={`osm-veh-tail-${vehicles.length}`}
            ref={tailRef}
            args={[undefined, undefined, vehicles.length]}
          >
            <boxGeometry args={[1, 1, 1]} />
            <meshBasicMaterial color={[3.6, 0.24, 0.2]} toneMapped={false} />
          </instancedMesh>
        </group>
      )}
    </group>
  );
}
