"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { LightingState } from "@/lib/lighting";
import { createPlinthGridTexture, createRoadTexture } from "@/lib/textures";
import type { GeneratedCity } from "@/lib/types";

interface DioramaBaseProps {
  city: GeneratedCity;
  lighting: LightingState;
}

const PLINTH_HEIGHT = 1.6;
const SIDEWALK_HEIGHT = 0.12;

export function DioramaBase({ city, lighting }: DioramaBaseProps) {
  const sidewalkRef = useRef<THREE.InstancedMesh>(null);

  const plinthGridTex = useMemo(() => createPlinthGridTexture(), []);
  const roadTex = useMemo(() => createRoadTexture(), []);

  useEffect(() => {
    return () => {
      plinthGridTex.dispose();
      roadTex.dispose();
    };
  }, [plinthGridTex, roadTex]);

  // Populate instanced raised sidewalk blocks
  useEffect(() => {
    const mesh = sidewalkRef.current;
    if (!mesh) return;

    const dummy = new THREE.Object3D();
    city.sidewalks.forEach((block, i) => {
      dummy.position.set(block.x, SIDEWALK_HEIGHT * 0.5, block.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(block.width, SIDEWALK_HEIGHT, block.depth);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [city.sidewalks]);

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
      const unique = new Set(plinthMaterials);
      unique.forEach((m) => m.dispose());
    };
  }, [plinthMaterials]);

  return (
    <group>
      {/* Cutaway Architectural Plinth (24x24, top at y = 0) */}
      <mesh
        position={[0, -PLINTH_HEIGHT * 0.5, 0]}
        material={plinthMaterials}
        receiveShadow
        castShadow
      >
        <boxGeometry args={[city.plinthSize, PLINTH_HEIGHT, city.plinthSize]} />
      </mesh>

      {/* Subtle architectural plinth rim trim */}
      <mesh position={[0, -PLINTH_HEIGHT + 0.04, 0]} receiveShadow>
        <boxGeometry
          args={[city.plinthSize + 0.12, 0.08, city.plinthSize + 0.12]}
        />
        <meshStandardMaterial
          color="#0c0d10"
          roughness={0.75}
          metalness={0.25}
        />
      </mesh>

      {/* Base asphalt roadbed covering the 22x22 city extent */}
      <mesh
        position={[0, 0.008, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[city.cityExtent, city.cityExtent]} />
        <meshStandardMaterial
          color={lighting.roadColor}
          roughness={0.92}
          metalness={0.04}
        />
      </mesh>

      {/* Road lane markings along carved avenues & cross-streets */}
      {city.roads.map((road, idx) => {
        const isZ = road.axis === "z";
        // Tiny Y offset between axes avoids z-fighting at intersections
        const yOffset = isZ ? 0.014 : 0.017;
        return (
          <mesh
            key={`road-${road.axis}-${idx}`}
            position={[road.x, yOffset, road.z]}
            rotation={[-Math.PI / 2, 0, isZ ? 0 : Math.PI / 2]}
            receiveShadow
          >
            <planeGeometry args={[road.width, road.length]} />
            <meshStandardMaterial
              map={roadTex}
              color={lighting.roadColor === "#0c0f17" ? "#9aa8c7" : "#d8dce6"}
              roughness={0.9}
              metalness={0.05}
              transparent
              opacity={0.72}
              polygonOffset
              polygonOffsetFactor={-1}
            />
          </mesh>
        );
      })}

      {/* Instanced Raised Sidewalk Blocks */}
      {city.sidewalks.length > 0 && (
        <instancedMesh
          key={`sidewalks-${city.sidewalks.length}`}
          ref={sidewalkRef}
          args={[undefined, undefined, city.sidewalks.length]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial
            color={lighting.sidewalkColor}
            roughness={0.86}
            metalness={0.06}
          />
        </instancedMesh>
      )}
    </group>
  );
}
