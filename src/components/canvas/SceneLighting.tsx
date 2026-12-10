"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { LightingState } from "@/lib/lighting";

interface SceneLightingProps {
  lighting: LightingState;
}

export function SceneLighting({ lighting }: SceneLightingProps) {
  const dirLightRef = useRef<THREE.DirectionalLight>(null);

  useEffect(() => {
    const light = dirLightRef.current;
    if (!light) return;
    light.shadow.camera.left = -16.5;
    light.shadow.camera.right = 16.5;
    light.shadow.camera.top = 16.5;
    light.shadow.camera.bottom = -16.5;
    light.shadow.camera.near = 1;
    light.shadow.camera.far = 70;
    light.shadow.camera.updateProjectionMatrix();
  }, []);

  return (
    <>
      <color attach="background" args={[lighting.backgroundHex]} />
      <fogExp2 attach="fog" args={[lighting.fogHex, lighting.fogDensity]} />

      <ambientLight
        color={lighting.ambientColor}
        intensity={lighting.ambientIntensity}
      />

      <hemisphereLight
        args={[
          lighting.hemiSkyColor,
          lighting.hemiGroundColor,
          lighting.hemiIntensity,
        ]}
      />

      {/* Primary Shadow-Casting Sun / Moon Directional Light */}
      <directionalLight
        ref={dirLightRef}
        position={lighting.sunPosition}
        color={lighting.sunColor}
        intensity={lighting.sunIntensity}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      />

      {/* Subtle Rim / Fill Light from Opposite Quadrant */}
      <directionalLight
        position={[
          -lighting.sunPosition[0] * 0.65,
          12,
          -lighting.sunPosition[2] * 0.65,
        ]}
        color={lighting.fillColor}
        intensity={lighting.fillIntensity}
      />
    </>
  );
}
