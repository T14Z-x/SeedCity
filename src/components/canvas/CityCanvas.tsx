"use client";

import { useMemo } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import * as THREE from "three";
import { generateCity } from "@/lib/cityGenerator";
import { computeLightingState } from "@/lib/lighting";
import type { CityParams, RealMapData, TelemetryData } from "@/lib/types";
import { DioramaBase } from "./DioramaBase";
import { Helicopter } from "./Helicopter";
import {
  PlayerCar,
  type CarPovMode,
  type DriveTelemetry,
} from "./PlayerCar";
import { ProceduralBuildings } from "./ProceduralBuildings";
import { RealMapScene } from "./RealMapScene";
import { SceneLighting } from "./SceneLighting";
import { StreetDetails } from "./StreetDetails";
import { TelemetryTracker } from "./TelemetryTracker";
import { TrafficSystem } from "./TrafficSystem";

interface CityCanvasProps {
  params: CityParams;
  realMapData: RealMapData | null;
  carPov: CarPovMode;
  carAutopilot: boolean;
  soundEnabled: boolean;
  onManualTakeover: () => void;
  onDriveTelemetry: (data: DriveTelemetry) => void;
  onTelemetry: (data: TelemetryData) => void;
}

export function CityCanvas({
  params,
  realMapData,
  carPov,
  carAutopilot,
  soundEnabled,
  onManualTakeover,
  onDriveTelemetry,
  onTelemetry,
}: CityCanvasProps) {
  const city = useMemo(
    () => generateCity(params.seed, params.density, params.maxHeight),
    [params.seed, params.density, params.maxHeight]
  );

  const lighting = useMemo(
    () => computeLightingState(params.timeOfDay, params.preset),
    [params.timeOfDay, params.preset]
  );

  const isRealMap = params.mode === "realmap" && realMapData !== null;
  const activeBuildingCount = isRealMap
    ? realMapData.buildings.length
    : city.buildingCount;

  return (
    <div className="fixed inset-0 h-screen w-screen overflow-hidden bg-[#09090B]">
      <Canvas
        shadows="soft"
        dpr={[1, 2]}
        camera={{
          position: [20, 16.5, 20],
          fov: 38,
          near: 0.5,
          far: 140,
        }}
        gl={{
          antialias: true,
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
      >
        <SceneLighting lighting={lighting} />

        <group position={[0, -0.6, 0]}>
          {isRealMap ? (
            <RealMapScene
              mapData={realMapData}
              maxHeight={params.maxHeight}
              preset={params.preset}
              lighting={lighting}
              showSatellite={params.showSatellite}
              showLabels={params.showLabels}
              cameraMode={params.cameraMode}
            />
          ) : (
            <>
              <DioramaBase city={city} lighting={lighting} />
              <ProceduralBuildings
                city={city}
                seed={params.seed}
                preset={params.preset}
                lighting={lighting}
              />
              <TrafficSystem
                city={city}
                preset={params.preset}
                cameraMode={params.cameraMode}
              />
            </>
          )}
          <StreetDetails
            city={city}
            realMapData={realMapData}
            isRealMap={isRealMap}
            preset={params.preset}
            lighting={lighting}
          />
          <PlayerCar
            city={city}
            realMapData={realMapData}
            isRealMap={isRealMap}
            preset={params.preset}
            lighting={lighting}
            cameraMode={params.cameraMode}
            carPov={carPov}
            autopilot={carAutopilot}
            soundEnabled={soundEnabled}
            onManualTakeover={onManualTakeover}
            onDriveTelemetry={onDriveTelemetry}
          />
          <Helicopter
            maxHeight={isRealMap ? Math.min(6.2, params.maxHeight * 0.72) : params.maxHeight}
            preset={params.preset}
            lighting={lighting}
            cameraMode={params.cameraMode}
          />
        </group>

        <OrbitControls
          makeDefault
          enabled={params.cameraMode === "orbit"}
          enableDamping
          dampingFactor={0.06}
          rotateSpeed={0.65}
          zoomSpeed={0.85}
          panSpeed={0.65}
          minDistance={10}
          maxDistance={46}
          minPolarAngle={0.22}
          maxPolarAngle={Math.PI / 2 - 0.08}
          target={[0, 0.8, 0]}
          autoRotate={params.cameraMode === "orbit" && params.autoOrbit}
          autoRotateSpeed={0.55}
        />

        <EffectComposer multisampling={4}>
          <Bloom
            mipmapBlur
            luminanceThreshold={lighting.bloomThreshold}
            luminanceSmoothing={0.22}
            intensity={lighting.bloomIntensity}
          />
        </EffectComposer>

        <TelemetryTracker
          buildingCount={activeBuildingCount}
          onUpdate={onTelemetry}
        />
      </Canvas>
    </div>
  );
}
