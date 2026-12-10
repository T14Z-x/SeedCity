"use client";

import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { LightingState } from "@/lib/lighting";
import type { CameraMode, ThemePreset } from "@/lib/types";

interface HelicopterProps {
  maxHeight: number;
  preset: ThemePreset;
  lighting: LightingState;
  cameraMode: CameraMode;
}

const DIORAMA_Y_OFFSET = -0.6;

/**
 * Evaluates the helicopter's smooth patrol trajectory in local diorama coordinates.
 */
function sampleFlightPosition(
  t: number,
  cruiseAlt: number,
  out: THREE.Vector3
): THREE.Vector3 {
  const angle = t * 0.24;
  const x = Math.cos(angle) * 8.4;
  const z = Math.sin(angle) * 7.6 + Math.sin(angle * 2) * 1.35;
  const y = cruiseAlt + Math.sin(t * 0.85) * 0.32;
  return out.set(x, y, z);
}

export function Helicopter({
  maxHeight,
  preset,
  lighting,
  cameraMode,
}: HelicopterProps) {
  const heliGroupRef = useRef<THREE.Group>(null);
  const mainRotorRef = useRef<THREE.Group>(null);
  const tailRotorRef = useRef<THREE.Group>(null);
  const strobeRef = useRef<THREE.Mesh>(null);
  const prevCameraModeRef = useRef<CameraMode>(cameraMode);

  const { camera } = useThree();

  // Scratch vectors to avoid per-frame allocations
  const posNow = useMemo(() => new THREE.Vector3(), []);
  const posAhead = useMemo(() => new THREE.Vector3(), []);
  const posFurther = useMemo(() => new THREE.Vector3(), []);
  const forward = useMemo(() => new THREE.Vector3(), []);
  const nextForward = useMemo(() => new THREE.Vector3(), []);
  const up = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const right = useMemo(() => new THREE.Vector3(), []);
  const rotMatrix = useMemo(() => new THREE.Matrix4(), []);
  const targetQuat = useMemo(() => new THREE.Quaternion(), []);
  const rollQuat = useMemo(() => new THREE.Quaternion(), []);
  const pitchQuat = useMemo(() => new THREE.Quaternion(), []);
  const localForwardAxis = useMemo(() => new THREE.Vector3(0, 0, 1), []);
  const localRightAxis = useMemo(() => new THREE.Vector3(1, 0, 0), []);

  // Camera smoothing state
  const camTargetPos = useMemo(() => new THREE.Vector3(), []);
  const camLookAt = useMemo(() => new THREE.Vector3(), []);
  const smoothedLookAt = useMemo(() => new THREE.Vector3(0, 2, 0), []);
  const skylineFocus = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ clock }, delta) => {
    const heli = heliGroupRef.current;
    if (!heli) return;

    const dt = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();
    const cruiseAlt = Math.max(5.2, maxHeight * 0.86 + 1.55);

    // Sample position and velocity tangent
    sampleFlightPosition(t, cruiseAlt, posNow);
    sampleFlightPosition(t + 0.08, cruiseAlt, posAhead);
    sampleFlightPosition(t + 0.16, cruiseAlt, posFurther);

    forward.subVectors(posAhead, posNow).normalize();
    nextForward.subVectors(posFurther, posAhead).normalize();

    // Estimate turn curvature for realistic banking roll
    const turnCrossY = forward.z * nextForward.x - forward.x * nextForward.z;
    const bankAngle = THREE.MathUtils.clamp(turnCrossY * 9.5, -0.32, 0.32);

    // Build orientation matrix (+Z is nose forward)
    right.crossVectors(up, forward).normalize();
    const orthoUp = new THREE.Vector3().crossVectors(forward, right).normalize();
    rotMatrix.makeBasis(right, orthoUp, forward);
    targetQuat.setFromRotationMatrix(rotMatrix);

    // Apply gentle forward cruise pitch and turn bank
    pitchQuat.setFromAxisAngle(localRightAxis, 0.09);
    rollQuat.setFromAxisAngle(localForwardAxis, bankAngle);
    targetQuat.multiply(pitchQuat).multiply(rollQuat);

    heli.position.copy(posNow);
    heli.quaternion.slerp(targetQuat, 1 - Math.exp(-dt * 8));

    // Spin main and tail rotors
    if (mainRotorRef.current) {
      mainRotorRef.current.rotation.y += dt * 28;
    }
    if (tailRotorRef.current) {
      tailRotorRef.current.rotation.x += dt * 42;
    }

    // Blink anti-collision strobe beacon
    if (strobeRef.current) {
      const pulse = Math.sin(t * 6.5);
      const lit = pulse > 0.72;
      strobeRef.current.scale.setScalar(lit ? 1.25 : 0.35);
    }

    // Handle camera mode transitions and Helicopter Cam tracking
    if (cameraMode === "helicopter") {
      // Position camera at the helicopter's nose gimbal in world space
      camTargetPos
        .copy(posNow)
        .addScaledVector(forward, 0.62)
        .addScaledVector(up, -0.16);
      camTargetPos.y += DIORAMA_Y_OFFSET;

      // Blend look-at between ahead-along-flight-path and downtown skyline center
      skylineFocus.set(0, maxHeight * 0.32 + DIORAMA_Y_OFFSET, 0);
      camLookAt
        .copy(posNow)
        .addScaledVector(forward, 7.5);
      camLookAt.y = Math.max(0.6, posNow.y - 3.0) + DIORAMA_Y_OFFSET;
      camLookAt.lerp(skylineFocus, 0.48);

      if (prevCameraModeRef.current !== "helicopter") {
        // Snap smoothly on initial entry so it immediately locks to heli view
        camera.position.copy(camTargetPos);
        smoothedLookAt.copy(camLookAt);
      } else {
        const lerpAlpha = 1 - Math.exp(-dt * 7.5);
        camera.position.lerp(camTargetPos, lerpAlpha);
        smoothedLookAt.lerp(camLookAt, lerpAlpha);
      }

      camera.lookAt(smoothedLookAt);
    } else if (
      prevCameraModeRef.current === "helicopter" &&
      cameraMode === "orbit"
    ) {
      // Restore clean studio isometric vantage when exiting Helicopter View to Orbit
      camera.position.set(20, 16.5, 20);
      camera.lookAt(0, 0.8, 0);
    }

    prevCameraModeRef.current = cameraMode;
  });

  const bodyColor =
    preset === "cyberpunk"
      ? "#1e293b"
      : preset === "golden"
      ? "#2c292b"
      : "#27272a";

  const accentColor =
    preset === "cyberpunk"
      ? "#38bdf8"
      : preset === "golden"
      ? "#f59e0b"
      : "#e4e4e7";

  const searchlightOpacity = 0.04 + lighting.nightFactor * 0.14;

  return (
    <group ref={heliGroupRef}>
      {/* Main Fuselage */}
      <mesh castShadow>
        <boxGeometry args={[0.38, 0.3, 0.82]} />
        <meshStandardMaterial
          color={bodyColor}
          roughness={0.42}
          metalness={0.55}
        />
      </mesh>

      {/* Tapered Forward Nose / Cockpit Canopy */}
      <mesh position={[0, -0.02, 0.5]} rotation={[0.22, 0, 0]} castShadow>
        <boxGeometry args={[0.34, 0.24, 0.36]} />
        <meshStandardMaterial
          color="#090d16"
          roughness={0.12}
          metalness={0.9}
        />
      </mesh>

      {/* Side Accent Stripe */}
      <mesh position={[0, 0.02, 0.02]}>
        <boxGeometry args={[0.395, 0.045, 0.66]} />
        <meshStandardMaterial
          color={accentColor}
          roughness={0.35}
          metalness={0.4}
        />
      </mesh>

      {/* Top Engine Cowling */}
      <mesh position={[0, 0.19, -0.05]} castShadow>
        <boxGeometry args={[0.24, 0.12, 0.48]} />
        <meshStandardMaterial
          color={bodyColor}
          roughness={0.5}
          metalness={0.5}
        />
      </mesh>

      {/* Tail Boom */}
      <mesh position={[0, 0.05, -0.82]} castShadow>
        <boxGeometry args={[0.1, 0.11, 0.92]} />
        <meshStandardMaterial
          color={bodyColor}
          roughness={0.45}
          metalness={0.5}
        />
      </mesh>

      {/* Vertical Tail Fin */}
      <mesh position={[0, 0.14, -1.24]} rotation={[-0.25, 0, 0]} castShadow>
        <boxGeometry args={[0.04, 0.34, 0.18]} />
        <meshStandardMaterial
          color={accentColor}
          roughness={0.4}
          metalness={0.45}
        />
      </mesh>

      {/* Horizontal Tail Stabilizer */}
      <mesh position={[0, 0.06, -1.04]}>
        <boxGeometry args={[0.42, 0.03, 0.12]} />
        <meshStandardMaterial
          color={bodyColor}
          roughness={0.45}
          metalness={0.5}
        />
      </mesh>

      {/* Landing Skids */}
      <group position={[0, -0.24, 0.06]}>
        <mesh position={[-0.22, 0, 0]}>
          <boxGeometry args={[0.035, 0.035, 0.92]} />
          <meshStandardMaterial color="#71717a" metalness={0.75} roughness={0.3} />
        </mesh>
        <mesh position={[0.22, 0, 0]}>
          <boxGeometry args={[0.035, 0.035, 0.92]} />
          <meshStandardMaterial color="#71717a" metalness={0.75} roughness={0.3} />
        </mesh>
        {/* Skid Struts */}
        {[-0.2, 0.2].map((sx) =>
          [-0.22, 0.22].map((sz) => (
            <mesh key={`strut-${sx}-${sz}`} position={[sx, 0.08, sz]}>
              <boxGeometry args={[0.025, 0.16, 0.025]} />
              <meshStandardMaterial color="#71717a" metalness={0.75} roughness={0.3} />
            </mesh>
          ))
        )}
      </group>

      {/* Rotor Mast */}
      <mesh position={[0, 0.31, -0.02]}>
        <cylinderGeometry args={[0.035, 0.04, 0.16, 8]} />
        <meshStandardMaterial color="#a1a1aa" metalness={0.8} roughness={0.25} />
      </mesh>

      {/* Spinning 4-Blade Main Rotor + Subtle Motion Disc */}
      <group ref={mainRotorRef} position={[0, 0.39, -0.02]}>
        <mesh>
          <boxGeometry args={[2.15, 0.014, 0.065]} />
          <meshStandardMaterial color="#18181b" roughness={0.4} metalness={0.6} />
        </mesh>
        <mesh rotation={[0, Math.PI / 2, 0]}>
          <boxGeometry args={[2.15, 0.014, 0.065]} />
          <meshStandardMaterial color="#18181b" roughness={0.4} metalness={0.6} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.18, 1.08, 32]} />
          <meshBasicMaterial
            color="#d4d4d8"
            transparent
            opacity={0.11}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Spinning Tail Rotor */}
      <group ref={tailRotorRef} position={[0.075, 0.14, -1.24]}>
        <mesh>
          <boxGeometry args={[0.016, 0.36, 0.035]} />
          <meshStandardMaterial color="#d4d4d8" roughness={0.4} metalness={0.6} />
        </mesh>
      </group>

      {/* Navigation Lights: Port (Red) & Starboard (Green) */}
      <mesh position={[0.21, -0.02, 0.2]}>
        <sphereGeometry args={[0.028, 8, 8]} />
        <meshBasicMaterial color={[3.6, 0.25, 0.2]} toneMapped={false} />
      </mesh>
      <mesh position={[-0.21, -0.02, 0.2]}>
        <sphereGeometry args={[0.028, 8, 8]} />
        <meshBasicMaterial color={[0.25, 3.4, 0.65]} toneMapped={false} />
      </mesh>

      {/* Blinking Anti-Collision Tail Strobe */}
      <mesh ref={strobeRef} position={[0, 0.33, -1.27]}>
        <sphereGeometry args={[0.032, 8, 8]} />
        <meshBasicMaterial color={[4.0, 3.6, 3.2]} toneMapped={false} />
      </mesh>

      {/* Nose Searchlight Lens + Subtle Volumetric Cone (visible when orbiting) */}
      <mesh position={[0, -0.14, 0.54]}>
        <sphereGeometry args={[0.036, 8, 8]} />
        <meshBasicMaterial color={[3.4, 3.3, 2.8]} toneMapped={false} />
      </mesh>

      {cameraMode === "orbit" && (
        <mesh position={[0, -1.75, 1.45]} rotation={[-0.45, 0, 0]}>
          <coneGeometry args={[1.15, 3.4, 20, 1, true]} />
          <meshBasicMaterial
            color={preset === "cyberpunk" ? "#7dd3fc" : "#fff7e6"}
            transparent
            opacity={searchlightOpacity}
            side={THREE.DoubleSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      )}
    </group>
  );
}
