"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { EngineAudioSynth } from "@/lib/engineAudio";
import type { LightingState } from "@/lib/lighting";
import type {
  CameraMode,
  GeneratedCity,
  RealMapData,
  ThemePreset,
} from "@/lib/types";

export type CarPovMode = "hood" | "chase";

export interface DriveTelemetry {
  speedKmh: number;
  headingDeg: number;
  isBraking: boolean;
  carX: number;
  carZ: number;
}

interface PlayerCarProps {
  city: GeneratedCity;
  realMapData: RealMapData | null;
  isRealMap: boolean;
  preset: ThemePreset;
  lighting: LightingState;
  cameraMode: CameraMode;
  carPov: CarPovMode;
  autopilot: boolean;
  soundEnabled: boolean;
  onManualTakeover: () => void;
  onDriveTelemetry: (data: DriveTelemetry) => void;
}

interface Aabb2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const DIORAMA_Y_OFFSET = -0.6;
const BOUND_LIMIT = 10.55;
const MAX_SPEED = 4.6; // diorama units/sec (~85 km/h visual scale)
const MAX_REVERSE = -1.6;

function buildCollisionBoxes(
  city: GeneratedCity,
  realMapData: RealMapData | null,
  isRealMap: boolean
): Aabb2D[] {
  const boxes: Aabb2D[] = [];
  if (isRealMap && realMapData) {
    for (const b of realMapData.buildings) {
      if (b.points.length < 3) continue;
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const [x, z] of b.points) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
      boxes.push({ minX, maxX, minZ, maxZ });
    }
  } else {
    for (const b of city.buildingBoxes) {
      // Only ground-level footprints matter for car collision
      if (b.y - b.sy * 0.5 > 0.35) continue;
      const hx = b.sx * 0.5;
      const hz = b.sz * 0.5;
      boxes.push({
        minX: b.x - hx,
        maxX: b.x + hx,
        minZ: b.z - hz,
        maxZ: b.z + hz,
      });
    }
  }
  return boxes;
}

function findSpawnPose(
  city: GeneratedCity,
  realMapData: RealMapData | null,
  isRealMap: boolean
): {
  x: number;
  z: number;
  heading: number;
  route: [number, number][] | null;
} {
  if (isRealMap && realMapData && realMapData.roads.length > 0) {
    // Pick the longest major/secondary road in the neighborhood
    let bestPts: [number, number][] | null = null;
    let bestScore = -1;
    for (const r of realMapData.roads) {
      if (r.points.length < 2) continue;
      let len = 0;
      for (let i = 0; i < r.points.length - 1; i++) {
        const [x1, z1] = r.points[i]!;
        const [x2, z2] = r.points[i + 1]!;
        len += Math.hypot(x2 - x1, z2 - z1);
      }
      const tierMult = r.tier === "major" ? 3 : r.tier === "secondary" ? 2 : 1;
      if (len * tierMult > bestScore) {
        bestScore = len * tierMult;
        bestPts = r.points;
      }
    }
    if (bestPts && bestPts.length >= 2) {
      const [x1, z1] = bestPts[0]!;
      const [x2, z2] = bestPts[1]!;
      return {
        x: x1,
        z: z1,
        heading: Math.atan2(x2 - x1, z2 - z1),
        route: bestPts,
      };
    }
  }

  // Procedural mode: spawn on the first main avenue
  const mainRoad =
    city.roads.find((r) => r.isMainAvenue) ?? city.roads[0];
  if (mainRoad) {
    if (mainRoad.axis === "z") {
      return {
        x: mainRoad.x + mainRoad.width * 0.22,
        z: -7.5,
        heading: 0, // +Z
        route: null,
      };
    }
    return {
      x: -7.5,
      z: mainRoad.z - mainRoad.width * 0.22,
      heading: Math.PI / 2, // +X
      route: null,
    };
  }

  return { x: 0, z: 0, heading: 0, route: null };
}

export function PlayerCar({
  city,
  realMapData,
  isRealMap,
  preset,
  lighting,
  cameraMode,
  carPov,
  autopilot,
  soundEnabled,
  onManualTakeover,
  onDriveTelemetry,
}: PlayerCarProps) {
  const carGroupRef = useRef<THREE.Group>(null);
  const bodyTiltRef = useRef<THREE.Group>(null);
  const frontLeftWheelRef = useRef<THREE.Mesh>(null);
  const frontRightWheelRef = useRef<THREE.Mesh>(null);
  const headlightRef = useRef<THREE.SpotLight>(null);
  const headlightTargetRef = useRef<THREE.Object3D>(null);
  const brakeLightMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const { camera } = useThree();

  const colliders = useMemo(
    () => buildCollisionBoxes(city, realMapData, isRealMap),
    [city, realMapData, isRealMap]
  );

  const spawn = useMemo(
    () => findSpawnPose(city, realMapData, isRealMap),
    [city, realMapData, isRealMap]
  );

  // Mutable physics state (zero React re-renders per frame)
  const stateRef = useRef({
    x: spawn.x,
    z: spawn.z,
    heading: spawn.heading,
    speed: 2.1,
    steerAngle: 0,
    pitch: 0,
    roll: 0,
    routeDist: 0,
    lastTelemetryTime: 0,
  });

  // Reset car position when switching maps or seeds
  useEffect(() => {
    stateRef.current.x = spawn.x;
    stateRef.current.z = spawn.z;
    stateRef.current.heading = spawn.heading;
    stateRef.current.speed = 2.1;
    stateRef.current.steerAngle = 0;
    stateRef.current.routeDist = 0;
  }, [spawn]);

  // Precompute cumulative route lengths for Real Map autopilot
  const routeMeta = useMemo(() => {
    if (!spawn.route || spawn.route.length < 2) return null;
    const cum: number[] = [0];
    let total = 0;
    for (let i = 0; i < spawn.route.length - 1; i++) {
      const [x1, z1] = spawn.route[i]!;
      const [x2, z2] = spawn.route[i + 1]!;
      total += Math.hypot(x2 - x1, z2 - z1);
      cum.push(total);
    }
    return total > 1 ? { points: spawn.route, cum, total } : null;
  }, [spawn.route]);

  // Keyboard input state
  const keysRef = useRef({
    forward: false,
    backward: false,
    left: false,
    right: false,
    brake: false,
  });

  const autopilotRef = useRef(autopilot);
  autopilotRef.current = autopilot;

  useEffect(() => {
    if (cameraMode !== "car") {
      keysRef.current = {
        forward: false,
        backward: false,
        left: false,
        right: false,
        brake: false,
      };
      return;
    }

    const handleKey = (e: KeyboardEvent, down: boolean) => {
      // Ignore if typing inside the map search input
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;

      let isDriveKey = true;
      switch (e.code) {
        case "KeyW":
        case "ArrowUp":
          keysRef.current.forward = down;
          break;
        case "KeyS":
        case "ArrowDown":
          keysRef.current.backward = down;
          break;
        case "KeyA":
        case "ArrowLeft":
          keysRef.current.left = down;
          break;
        case "KeyD":
        case "ArrowRight":
          keysRef.current.right = down;
          break;
        case "Space":
          keysRef.current.brake = down;
          break;
        default:
          isDriveKey = false;
      }

      if (isDriveKey) {
        e.preventDefault();
        if (down && autopilotRef.current) {
          onManualTakeover();
        }
      }
    };

    const onDown = (e: KeyboardEvent) => handleKey(e, true);
    const onUp = (e: KeyboardEvent) => handleKey(e, false);
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
    };
  }, [cameraMode, onManualTakeover]);

  // Synthesized engine audio
  const audioRef = useRef<EngineAudioSynth | null>(null);
  useEffect(() => {
    const synth = new EngineAudioSynth();
    audioRef.current = synth;
    return () => {
      synth.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setEnabled(cameraMode === "car" && soundEnabled);
  }, [cameraMode, soundEnabled]);

  // Wire spotlight target once mounted
  useEffect(() => {
    if (headlightRef.current && headlightTargetRef.current) {
      headlightRef.current.target = headlightTargetRef.current;
    }
  }, []);

  const prevCameraModeRef = useRef<CameraMode>(cameraMode);
  const camPos = useMemo(() => new THREE.Vector3(), []);
  const camLook = useMemo(() => new THREE.Vector3(), []);
  const smoothedLook = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ clock }, delta) => {
    const car = carGroupRef.current;
    if (!car) return;

    const dt = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();
    const st = stateRef.current;
    const keys = keysRef.current;

    let isBraking = false;
    let targetSteer = 0;
    let accelForce = 0;

    if (autopilot || cameraMode !== "car") {
      // Smooth Autopilot cruising
      const cruiseSpeed = 2.15;
      st.speed += (cruiseSpeed - st.speed) * Math.min(1, dt * 3);

      if (routeMeta) {
        st.routeDist = (st.routeDist + st.speed * dt) % routeMeta.total;
        let segIdx = 0;
        for (let s = 0; s < routeMeta.cum.length - 1; s++) {
          if (
            st.routeDist >= routeMeta.cum[s]! &&
            st.routeDist <= routeMeta.cum[s + 1]!
          ) {
            segIdx = s;
            break;
          }
        }
        const [x1, z1] = routeMeta.points[segIdx]!;
        const [x2, z2] = routeMeta.points[segIdx + 1]!;
        const segStart = routeMeta.cum[segIdx]!;
        const segLen = Math.max(0.001, routeMeta.cum[segIdx + 1]! - segStart);
        const alpha = (st.routeDist - segStart) / segLen;

        const targetX = x1 + (x2 - x1) * alpha;
        const targetZ = z1 + (z2 - z1) * alpha;
        const desiredHeading = Math.atan2(x2 - x1, z2 - z1);

        // Smooth angular interpolation
        let diff = desiredHeading - st.heading;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        st.heading += diff * Math.min(1, dt * 7);
        targetSteer = THREE.MathUtils.clamp(diff * 0.8, -0.45, 0.45);

        st.x = targetX;
        st.z = targetZ;
      } else {
        // Procedural avenue cruise with smooth wrap at plinth edge
        const fx = Math.sin(st.heading);
        const fz = Math.cos(st.heading);
        st.x += fx * st.speed * dt;
        st.z += fz * st.speed * dt;

        if (st.z > BOUND_LIMIT) st.z = -BOUND_LIMIT;
        if (st.z < -BOUND_LIMIT) st.z = BOUND_LIMIT;
        if (st.x > BOUND_LIMIT) st.x = -BOUND_LIMIT;
        if (st.x < -BOUND_LIMIT) st.x = BOUND_LIMIT;
      }
    } else {
      // Interactive Manual WASD / Arrow Driving
      if (keys.forward) {
        accelForce = 5.4;
      } else if (keys.backward) {
        if (st.speed > 0.2) {
          accelForce = -8.5;
          isBraking = true;
        } else {
          accelForce = -3.4;
        }
      }

      if (keys.brake) {
        isBraking = true;
        st.speed *= Math.max(0, 1 - dt * 6.5);
      } else {
        st.speed += accelForce * dt;
        // Rolling resistance
        if (!keys.forward && !keys.backward) {
          st.speed *= Math.max(0, 1 - dt * 1.85);
          if (Math.abs(st.speed) < 0.03) st.speed = 0;
        }
      }

      st.speed = THREE.MathUtils.clamp(st.speed, MAX_REVERSE, MAX_SPEED);

      const steerInput = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
      targetSteer = steerInput * 0.52;

      const speedFactor = Math.min(1, Math.abs(st.speed) / 0.9);
      const turnDir = st.speed >= -0.05 ? 1 : -1;
      const turnRate = 2.45 * speedFactor * turnDir;
      st.heading += steerInput * turnRate * dt;

      const nextX = THREE.MathUtils.clamp(
        st.x + Math.sin(st.heading) * st.speed * dt,
        -BOUND_LIMIT,
        BOUND_LIMIT
      );
      const nextZ = THREE.MathUtils.clamp(
        st.z + Math.cos(st.heading) * st.speed * dt,
        -BOUND_LIMIT,
        BOUND_LIMIT
      );

      // Lightweight 2D building collision check (axis-separated for smooth sliding)
      const carPad = 0.17;
      let hitX = false;
      let hitZ = false;
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i]!;
        if (
          nextX + carPad > c.minX &&
          nextX - carPad < c.maxX &&
          st.z + carPad > c.minZ &&
          st.z - carPad < c.maxZ
        ) {
          hitX = true;
        }
        if (
          st.x + carPad > c.minX &&
          st.x - carPad < c.maxX &&
          nextZ + carPad > c.minZ &&
          nextZ - carPad < c.maxZ
        ) {
          hitZ = true;
        }
      }

      if (!hitX) st.x = nextX;
      if (!hitZ) st.z = nextZ;
      if (hitX || hitZ) {
        st.speed *= 0.45;
      }
    }

    // Smooth steering wheel visual & suspension pitch/roll
    st.steerAngle += (targetSteer - st.steerAngle) * Math.min(1, dt * 11);
    const targetPitch = isBraking ? 0.045 : accelForce > 0 ? -0.032 : 0;
    const targetRoll = -st.steerAngle * Math.min(1, Math.abs(st.speed) / 2.2) * 0.14;
    st.pitch += (targetPitch - st.pitch) * Math.min(1, dt * 9);
    st.roll += (targetRoll - st.roll) * Math.min(1, dt * 9);

    const roadY = isRealMap ? 0.04 : 0.025;
    const suspensionBob =
      Math.sin(t * (10 + Math.abs(st.speed) * 4)) *
      0.004 *
      Math.min(1, Math.abs(st.speed));

    car.position.set(st.x, roadY + suspensionBob, st.z);
    car.rotation.set(0, st.heading, 0);

    if (bodyTiltRef.current) {
      bodyTiltRef.current.rotation.x = st.pitch;
      bodyTiltRef.current.rotation.z = st.roll;
    }

    if (frontLeftWheelRef.current && frontRightWheelRef.current) {
      frontLeftWheelRef.current.rotation.y = st.steerAngle;
      frontRightWheelRef.current.rotation.y = st.steerAngle;
    }

    if (brakeLightMatRef.current) {
      brakeLightMatRef.current.color.setRGB(
        isBraking ? 6.0 : 3.2,
        isBraking ? 0.18 : 0.22,
        0.16
      );
    }

    // Update synthesized engine audio
    audioRef.current?.update(st.speed / MAX_SPEED);

    // Camera control when in Car mode
    const perspCam = camera as THREE.PerspectiveCamera;
    if (cameraMode === "car") {
      const fx = Math.sin(st.heading);
      const fz = Math.cos(st.heading);

      if (carPov === "hood") {
        // First-person Hood / Dashcam POV looking over the sculpted hood
        camPos.set(
          st.x + fx * 0.04,
          roadY + 0.24 + suspensionBob * 1.4 + DIORAMA_Y_OFFSET,
          st.z + fz * 0.04
        );
        camLook.set(
          st.x + fx * 6.0,
          roadY + 0.42 + DIORAMA_Y_OFFSET,
          st.z + fz * 6.0
        );

        const targetFov = 64 + (Math.abs(st.speed) / MAX_SPEED) * 6;
        if (Math.abs(perspCam.fov - targetFov) > 0.05) {
          perspCam.fov += (targetFov - perspCam.fov) * Math.min(1, dt * 7);
          perspCam.updateProjectionMatrix();
        }

        if (
          prevCameraModeRef.current !== "car" ||
          camera.position.distanceToSquared(camPos) > 12
        ) {
          camera.position.copy(camPos);
          smoothedLook.copy(camLook);
        } else {
          camera.position.lerp(camPos, 1 - Math.exp(-dt * 18));
          smoothedLook.lerp(camLook, 1 - Math.exp(-dt * 14));
        }
        camera.lookAt(smoothedLook);
      } else {
        // 3rd-Person Chase Cam behind & slightly above the sports sedan
        const chaseDist = 1.45 + (Math.abs(st.speed) / MAX_SPEED) * 0.35;
        camPos.set(
          st.x - fx * chaseDist,
          roadY + 0.68 + DIORAMA_Y_OFFSET,
          st.z - fz * chaseDist
        );
        camLook.set(
          st.x + fx * 2.6,
          roadY + 0.24 + DIORAMA_Y_OFFSET,
          st.z + fz * 2.6
        );

        const targetFov = 55 + (Math.abs(st.speed) / MAX_SPEED) * 7;
        if (Math.abs(perspCam.fov - targetFov) > 0.05) {
          perspCam.fov += (targetFov - perspCam.fov) * Math.min(1, dt * 7);
          perspCam.updateProjectionMatrix();
        }

        if (
          prevCameraModeRef.current !== "car" ||
          camera.position.distanceToSquared(camPos) > 16
        ) {
          camera.position.copy(camPos);
          smoothedLook.copy(camLook);
        } else {
          camera.position.lerp(camPos, 1 - Math.exp(-dt * 8.5));
          smoothedLook.lerp(camLook, 1 - Math.exp(-dt * 10));
        }
        camera.lookAt(smoothedLook);
      }

      // Throttled telemetry to Driving HUD (~12Hz)
      if (t - st.lastTelemetryTime > 0.08) {
        st.lastTelemetryTime = t;
        // True geographic compass heading (0 = North/-Z, 90 = East/+X, 180 = South/+Z, 270 = West/-X)
        const compassDeg =
          ((Math.atan2(Math.sin(st.heading), -Math.cos(st.heading)) * 180) /
            Math.PI +
            360) %
          360;
        onDriveTelemetry({
          speedKmh: Math.round((Math.abs(st.speed) / MAX_SPEED) * 92),
          headingDeg: Math.round(compassDeg),
          isBraking,
          carX: st.x,
          carZ: st.z,
        });
      }
    } else if (prevCameraModeRef.current === "car") {
      // Restore studio FOV & isometric vantage on exit
      if (perspCam.fov !== 38) {
        perspCam.fov = 38;
        perspCam.updateProjectionMatrix();
      }
      if (cameraMode === "orbit") {
        camera.position.set(20, 16.5, 20);
        camera.lookAt(0, 0.8, 0);
      }
    }

    prevCameraModeRef.current = cameraMode;
  });

  const paintColor =
    preset === "cyberpunk"
      ? "#1e293b"
      : preset === "golden"
      ? "#2a2426"
      : "#18181b";

  const headlightIntensity =
    cameraMode === "car" ? 2.5 + lighting.nightFactor * 6.5 : 0;

  return (
    <group ref={carGroupRef}>
      <group ref={bodyTiltRef}>
        {/* Lower Chassis Body */}
        <mesh position={[0, 0.085, 0]} castShadow>
          <boxGeometry args={[0.24, 0.09, 0.54]} />
          <meshStandardMaterial
            color={paintColor}
            roughness={0.28}
            metalness={0.78}
          />
        </mesh>

        {/* Sculpted Front Hood (visible in Hood POV!) */}
        <mesh position={[0, 0.125, 0.14]} rotation={[0.08, 0, 0]} castShadow>
          <boxGeometry args={[0.22, 0.03, 0.22]} />
          <meshStandardMaterial
            color={paintColor}
            roughness={0.22}
            metalness={0.85}
          />
        </mesh>

        {/* Sleek Cabin & Windshield (hidden in Hood POV so camera never clips interior) */}
        {!(cameraMode === "car" && carPov === "hood") && (
          <mesh position={[0, 0.165, -0.04]} castShadow>
            <boxGeometry args={[0.2, 0.085, 0.25]} />
            <meshStandardMaterial
              color="#090d16"
              roughness={0.1}
              metalness={0.92}
            />
          </mesh>
        )}

        {/* 4 Wheels */}
        <mesh
          ref={frontLeftWheelRef}
          position={[0.125, 0.045, 0.16]}
          rotation={[0, 0, Math.PI / 2]}
        >
          <cylinderGeometry args={[0.045, 0.045, 0.032, 10]} />
          <meshStandardMaterial color="#09090b" roughness={0.85} />
        </mesh>
        <mesh
          ref={frontRightWheelRef}
          position={[-0.125, 0.045, 0.16]}
          rotation={[0, 0, Math.PI / 2]}
        >
          <cylinderGeometry args={[0.045, 0.045, 0.032, 10]} />
          <meshStandardMaterial color="#09090b" roughness={0.85} />
        </mesh>
        <mesh position={[0.125, 0.045, -0.16]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.045, 0.045, 0.032, 10]} />
          <meshStandardMaterial color="#09090b" roughness={0.85} />
        </mesh>
        <mesh position={[-0.125, 0.045, -0.16]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.045, 0.045, 0.032, 10]} />
          <meshStandardMaterial color="#09090b" roughness={0.85} />
        </mesh>

        {/* Glowing LED Headlight Strip */}
        <mesh position={[0.078, 0.095, 0.272]}>
          <boxGeometry args={[0.06, 0.025, 0.015]} />
          <meshBasicMaterial color={[4.2, 4.0, 3.4]} toneMapped={false} />
        </mesh>
        <mesh position={[-0.078, 0.095, 0.272]}>
          <boxGeometry args={[0.06, 0.025, 0.015]} />
          <meshBasicMaterial color={[4.2, 4.0, 3.4]} toneMapped={false} />
        </mesh>

        {/* Brake-Reactive LED Taillight Bar */}
        <mesh position={[0, 0.098, -0.272]}>
          <boxGeometry args={[0.21, 0.024, 0.014]} />
          <meshBasicMaterial
            ref={brakeLightMatRef}
            color={[3.4, 0.22, 0.16]}
            toneMapped={false}
          />
        </mesh>

        {/* Dynamic Forward Headlight Beam (illuminates buildings & asphalt in Car Cam!) */}
        <spotLight
          ref={headlightRef}
          position={[0, 0.16, 0.28]}
          angle={0.55}
          penumbra={0.65}
          intensity={headlightIntensity}
          distance={9.5}
          decay={1.6}
          color={preset === "cyberpunk" ? "#d8f5ff" : "#fff4dc"}
        />
        <object3D ref={headlightTargetRef} position={[0, 0.02, 4.5]} />
      </group>
    </group>
  );
}
