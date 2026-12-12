"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { LightingState } from "@/lib/lighting";
import type { GeneratedCity, RealMapData, ThemePreset } from "@/lib/types";

interface StreetDetailsProps {
  city: GeneratedCity;
  realMapData: RealMapData | null;
  isRealMap: boolean;
  preset: ThemePreset;
  lighting: LightingState;
}

interface LampPlacement {
  x: number;
  z: number;
}

interface TreePlacement {
  x: number;
  z: number;
  scale: number;
}

export function StreetDetails({
  city,
  realMapData,
  isRealMap,
  preset,
  lighting,
}: StreetDetailsProps) {
  const poleRef = useRef<THREE.InstancedMesh>(null);
  const bulbRef = useRef<THREE.InstancedMesh>(null);
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const crownRef = useRef<THREE.InstancedMesh>(null);

  const { lamps, trees } = useMemo(() => {
    const lampList: LampPlacement[] = [];
    const treeList: TreePlacement[] = [];

    if (isRealMap && realMapData) {
      // Place streetlamps along major & secondary OSM avenues
      for (const road of realMapData.roads) {
        if (road.tier === "residential" || road.points.length < 2) continue;
        let accum = 0;
        for (let i = 0; i < road.points.length - 1; i++) {
          const [x1, z1] = road.points[i]!;
          const [x2, z2] = road.points[i + 1]!;
          const dx = x2 - x1;
          const dz = z2 - z1;
          const len = Math.hypot(dx, dz);
          if (len < 0.05) continue;
          const nx = -dz / len;
          const nz = dx / len;
          const offset = road.width * 0.5 + 0.14;

          let dist = 1.6 - accum;
          while (dist < len) {
            const t = dist / len;
            const px = x1 + dx * t;
            const pz = z1 + dz * t;
            const side = lampList.length % 2 === 0 ? 1 : -1;
            const lx = px + nx * offset * side;
            const lz = pz + nz * offset * side;
            if (Math.abs(lx) < 10.6 && Math.abs(lz) < 10.6 && lampList.length < 140) {
              lampList.push({ x: lx, z: lz });
            }
            dist += 2.2;
          }
          accum = (accum + len) % 2.2;
        }
      }
    } else {
      // Procedural mode: line main avenues & cross streets with streetlamps and boulevard trees
      const half = city.cityExtent * 0.5 - 0.8;
      for (const road of city.roads) {
        const edgeOffset = road.width * 0.5 + 0.14;
        const step = road.isMainAvenue ? 2.4 : 3.4;
        for (let p = -half; p <= half; p += step) {
          if (lampList.length >= 160) break;
          for (const side of [-1, 1] as const) {
            const lx = road.axis === "z" ? road.x + edgeOffset * side : p;
            const lz = road.axis === "z" ? p : road.z + edgeOffset * side;
            if (Math.abs(lx) < 10.6 && Math.abs(lz) < 10.6) {
              lampList.push({ x: lx, z: lz });
            }
          }
          if (road.isMainAvenue && treeList.length < 90) {
            const tx =
              road.axis === "z"
                ? road.x + (edgeOffset + 0.18) * (treeList.length % 2 === 0 ? 1 : -1)
                : p + 1.1;
            const tz =
              road.axis === "z"
                ? p + 1.1
                : road.z + (edgeOffset + 0.18) * (treeList.length % 2 === 0 ? 1 : -1);
            if (Math.abs(tx) < 10.4 && Math.abs(tz) < 10.4) {
              treeList.push({
                x: tx,
                z: tz,
                scale: 0.78 + ((treeList.length * 37) % 10) * 0.04,
              });
            }
          }
        }
      }
    }

    return { lamps: lampList, trees: treeList };
  }, [city, realMapData, isRealMap]);

  useEffect(() => {
    const poleMesh = poleRef.current;
    const bulbMesh = bulbRef.current;
    if (!poleMesh || !bulbMesh) return;

    const dummy = new THREE.Object3D();
    const poleH = 0.42;
    const baseY = isRealMap ? 0.03 : 0.12;

    lamps.forEach((l, i) => {
      dummy.position.set(l.x, baseY + poleH * 0.5, l.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.022, poleH, 0.022);
      dummy.updateMatrix();
      poleMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(l.x, baseY + poleH + 0.02, l.z);
      dummy.scale.setScalar(0.045);
      dummy.updateMatrix();
      bulbMesh.setMatrixAt(i, dummy.matrix);
    });

    poleMesh.instanceMatrix.needsUpdate = true;
    bulbMesh.instanceMatrix.needsUpdate = true;
  }, [lamps, isRealMap]);

  useEffect(() => {
    const trunkMesh = trunkRef.current;
    const crownMesh = crownRef.current;
    if (!trunkMesh || !crownMesh) return;

    const dummy = new THREE.Object3D();
    const baseY = 0.12;

    trees.forEach((tr, i) => {
      const trunkH = 0.14 * tr.scale;
      dummy.position.set(tr.x, baseY + trunkH * 0.5, tr.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.035 * tr.scale, trunkH, 0.035 * tr.scale);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tr.x, baseY + trunkH + 0.13 * tr.scale, tr.z);
      dummy.scale.set(0.14 * tr.scale, 0.22 * tr.scale, 0.14 * tr.scale);
      dummy.updateMatrix();
      crownMesh.setMatrixAt(i, dummy.matrix);
    });

    trunkMesh.instanceMatrix.needsUpdate = true;
    crownMesh.instanceMatrix.needsUpdate = true;
  }, [trees]);

  // Streetlamps glow brightly at dusk/night and dim softly at noon
  const glowBoost = 0.5 + lighting.nightFactor * 3.0;
  const bulbColor: [number, number, number] =
    preset === "cyberpunk"
      ? [0.45 * glowBoost, 2.2 * glowBoost, 2.8 * glowBoost]
      : [2.6 * glowBoost, 2.0 * glowBoost, 1.2 * glowBoost];

  const foliageColor =
    preset === "cyberpunk"
      ? "#132c2b"
      : preset === "golden"
      ? "#2d3b26"
      : "#253028";

  return (
    <group>
      {lamps.length > 0 && (
        <>
          <instancedMesh
            key={`poles-${lamps.length}`}
            ref={poleRef}
            args={[undefined, undefined, lamps.length]}
          >
            <cylinderGeometry args={[0.7, 1, 1, 5]} />
            <meshStandardMaterial
              color="#3f3f46"
              roughness={0.5}
              metalness={0.7}
            />
          </instancedMesh>
          <instancedMesh
            key={`bulbs-${lamps.length}`}
            ref={bulbRef}
            args={[undefined, undefined, lamps.length]}
          >
            <sphereGeometry args={[1, 6, 6]} />
            <meshBasicMaterial color={bulbColor} toneMapped={false} />
          </instancedMesh>
        </>
      )}

      {trees.length > 0 && (
        <>
          <instancedMesh
            key={`trunks-${trees.length}`}
            ref={trunkRef}
            args={[undefined, undefined, trees.length]}
          >
            <cylinderGeometry args={[0.8, 1, 1, 5]} />
            <meshStandardMaterial color="#3b2f26" roughness={0.9} />
          </instancedMesh>
          <instancedMesh
            key={`crowns-${trees.length}`}
            ref={crownRef}
            args={[undefined, undefined, trees.length]}
            castShadow
            receiveShadow
          >
            <dodecahedronGeometry args={[1, 0]} />
            <meshStandardMaterial
              color={foliageColor}
              roughness={0.88}
              metalness={0.04}
            />
          </instancedMesh>
        </>
      )}
    </group>
  );
}
