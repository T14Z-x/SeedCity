"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { LightingState } from "@/lib/lighting";
import { createBuildingFacadeTextures } from "@/lib/textures";
import type { GeneratedCity, ThemePreset } from "@/lib/types";

interface ProceduralBuildingsProps {
  city: GeneratedCity;
  seed: number;
  preset: ThemePreset;
  lighting: LightingState;
}

export function ProceduralBuildings({
  city,
  seed,
  preset,
  lighting,
}: ProceduralBuildingsProps) {
  const boxRef = useRef<THREE.InstancedMesh>(null);
  const taperedRef = useRef<THREE.InstancedMesh>(null);
  const hvacRef = useRef<THREE.InstancedMesh>(null);
  const antennaRef = useRef<THREE.InstancedMesh>(null);
  const beaconRef = useRef<THREE.InstancedMesh>(null);

  const textures = useMemo(
    () => createBuildingFacadeTextures(seed, preset),
    [seed, preset]
  );

  useEffect(() => {
    return () => {
      textures.dispose();
    };
  }, [textures]);

  // 6-face materials for rectangular building tiers: windowed sides + clean matte roof
  const boxMaterials = useMemo(() => {
    const wallMat = new THREE.MeshStandardMaterial({
      color: lighting.buildingBaseColor,
      map: textures.diffuseMap,
      emissive: new THREE.Color(lighting.windowEmissiveColor),
      emissiveMap: textures.emissiveMap,
      emissiveIntensity: lighting.windowEmissiveIntensity,
      roughness: lighting.buildingRoughness,
      metalness: lighting.buildingMetalness,
    });

    const roofMat = new THREE.MeshStandardMaterial({
      color: lighting.buildingBaseColor,
      roughness: Math.min(0.95, lighting.buildingRoughness + 0.1),
      metalness: lighting.buildingMetalness * 0.5,
    });

    return [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat];
  }, [
    lighting.buildingBaseColor,
    lighting.buildingMetalness,
    lighting.buildingRoughness,
    lighting.windowEmissiveColor,
    lighting.windowEmissiveIntensity,
    textures.diffuseMap,
    textures.emissiveMap,
  ]);

  // Tapered tower geometry: 4-sided truncated pyramid aligned to grid
  const taperedGeo = useMemo(() => {
    const geo = new THREE.CylinderGeometry(0.4, 0.70710678, 1, 4, 1);
    geo.rotateY(Math.PI / 4);
    geo.computeVertexNormals();
    return geo;
  }, []);

  const taperedMaterials = useMemo(() => {
    const wallMat = new THREE.MeshStandardMaterial({
      color: lighting.buildingBaseColor,
      map: textures.diffuseMap,
      emissive: new THREE.Color(lighting.windowEmissiveColor),
      emissiveMap: textures.emissiveMap,
      emissiveIntensity: lighting.windowEmissiveIntensity,
      roughness: lighting.buildingRoughness * 0.9,
      metalness: Math.min(0.8, lighting.buildingMetalness + 0.12),
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: lighting.buildingBaseColor,
      roughness: 0.85,
      metalness: 0.15,
    });
    // CylinderGeometry material groups: 0 = side, 1 = top cap, 2 = bottom cap
    return [wallMat, capMat, capMat];
  }, [
    lighting.buildingBaseColor,
    lighting.buildingMetalness,
    lighting.buildingRoughness,
    lighting.windowEmissiveColor,
    lighting.windowEmissiveIntensity,
    textures.diffuseMap,
    textures.emissiveMap,
  ]);

  useEffect(() => {
    return () => {
      taperedGeo.dispose();
    };
  }, [taperedGeo]);

  useEffect(() => {
    return () => {
      new Set(boxMaterials).forEach((m) => m.dispose());
    };
  }, [boxMaterials]);

  useEffect(() => {
    return () => {
      new Set(taperedMaterials).forEach((m) => m.dispose());
    };
  }, [taperedMaterials]);

  // Populate rectangular building boxes
  useEffect(() => {
    const mesh = boxRef.current;
    if (!mesh) return;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    city.buildingBoxes.forEach((b, i) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(b.sx, b.sy, b.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      // Subtle architectural shade variation
      const lum = 0.76 + b.shade * 0.24;
      color.setRGB(lum, lum, lum * (preset === "cyberpunk" ? 1.06 : 1.0));
      mesh.setColorAt(i, color);
    });

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [city.buildingBoxes, preset]);

  // Populate tapered towers
  useEffect(() => {
    const mesh = taperedRef.current;
    if (!mesh) return;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    city.taperedTowers.forEach((t, i) => {
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(t.sx, t.sy, t.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      const lum = 0.8 + t.shade * 0.2;
      color.setRGB(lum, lum, lum * (preset === "cyberpunk" ? 1.08 : 1.0));
      mesh.setColorAt(i, color);
    });

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [city.taperedTowers, preset]);

  // Populate rooftop HVAC units
  useEffect(() => {
    const mesh = hvacRef.current;
    if (!mesh) return;

    const dummy = new THREE.Object3D();
    city.hvacUnits.forEach((h, i) => {
      dummy.position.set(h.x, h.y, h.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(h.sx, h.sy, h.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [city.hvacUnits]);

  // Populate rooftop antennas
  useEffect(() => {
    const mesh = antennaRef.current;
    if (!mesh) return;

    const dummy = new THREE.Object3D();
    city.antennas.forEach((a, i) => {
      dummy.position.set(a.x, a.y, a.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(a.radius, a.height, a.radius);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [city.antennas]);

  // Animate blinking red aviation beacons
  const beaconDummy = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    const mesh = beaconRef.current;
    if (!mesh || city.beacons.length === 0) return;

    const t = clock.getElapsedTime();
    for (let i = 0; i < city.beacons.length; i++) {
      const b = city.beacons[i];
      if (!b) continue;
      const pulse = Math.sin(t * b.speed + b.phase);
      const isLit = pulse > 0.25;
      const scale = isLit ? 1.15 : 0.45;

      beaconDummy.position.set(b.x, b.y, b.z);
      beaconDummy.scale.setScalar(scale);
      beaconDummy.updateMatrix();
      mesh.setMatrixAt(i, beaconDummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      {/* Main & Stepped Rectangular Building Tiers */}
      {city.buildingBoxes.length > 0 && (
        <instancedMesh
          key={`boxes-${city.buildingBoxes.length}`}
          ref={boxRef}
          args={[undefined, undefined, city.buildingBoxes.length]}
          material={boxMaterials}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
      )}

      {/* Tapered Skyscraper Towers */}
      {city.taperedTowers.length > 0 && (
        <instancedMesh
          key={`tapered-${city.taperedTowers.length}`}
          ref={taperedRef}
          args={[taperedGeo, undefined, city.taperedTowers.length]}
          material={taperedMaterials}
          castShadow
          receiveShadow
        />
      )}

      {/* Rooftop HVAC Units */}
      {city.hvacUnits.length > 0 && (
        <instancedMesh
          key={`hvac-${city.hvacUnits.length}`}
          ref={hvacRef}
          args={[undefined, undefined, city.hvacUnits.length]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial
            color={preset === "cyberpunk" ? "#263045" : "#62666e"}
            roughness={0.8}
            metalness={0.35}
          />
        </instancedMesh>
      )}

      {/* Rooftop Antennas */}
      {city.antennas.length > 0 && (
        <instancedMesh
          key={`antennas-${city.antennas.length}`}
          ref={antennaRef}
          args={[undefined, undefined, city.antennas.length]}
          castShadow
        >
          <cylinderGeometry args={[0.55, 1, 1, 6]} />
          <meshStandardMaterial
            color="#9aa2b0"
            roughness={0.4}
            metalness={0.75}
          />
        </instancedMesh>
      )}

      {/* Blinking Red Aviation Beacons (HDR emissive for Bloom) */}
      {city.beacons.length > 0 && (
        <instancedMesh
          key={`beacons-${city.beacons.length}`}
          ref={beaconRef}
          args={[undefined, undefined, city.beacons.length]}
        >
          <sphereGeometry args={[0.045, 8, 8]} />
          <meshBasicMaterial color={[4.2, 0.25, 0.2]} toneMapped={false} />
        </instancedMesh>
      )}
    </group>
  );
}
