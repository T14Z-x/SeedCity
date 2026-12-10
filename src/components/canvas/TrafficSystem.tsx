"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { CameraMode, GeneratedCity, ThemePreset } from "@/lib/types";

interface TrafficSystemProps {
  city: GeneratedCity;
  preset: ThemePreset;
  cameraMode: CameraMode;
}

const DIORAMA_Y_OFFSET = -0.6;

export function TrafficSystem({
  city,
  preset,
  cameraMode,
}: TrafficSystemProps) {
  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const headlightRef = useRef<THREE.InstancedMesh>(null);
  const taillightRef = useRef<THREE.InstancedMesh>(null);
  const prevCameraModeRef = useRef<CameraMode>(cameraMode);
  const prevHeroPosRef = useRef<THREE.Vector3>(new THREE.Vector3());

  const { camera } = useThree();

  const halfExtent = city.cityExtent * 0.5;
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const camTargetPos = useMemo(() => new THREE.Vector3(), []);
  const camLookAt = useMemo(() => new THREE.Vector3(), []);
  const smoothedLookAt = useMemo(() => new THREE.Vector3(), []);

  // Initialize deterministic vehicle body colors
  useEffect(() => {
    const mesh = bodyRef.current;
    if (!mesh) return;

    const color = new THREE.Color();
    city.vehicles.forEach((v, i) => {
      if (preset === "cyberpunk") {
        const lum = 0.2 + v.shade * 0.35;
        color.setRGB(lum, lum * 1.05, lum * 1.25);
      } else {
        const lum = 0.22 + v.shade * 0.55;
        color.setRGB(lum, lum, lum);
      }
      mesh.setColorAt(i, color);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [city.vehicles, preset]);

  useFrame(({ clock }, delta) => {
    const bodyMesh = bodyRef.current;
    const headMesh = headlightRef.current;
    const tailMesh = taillightRef.current;
    if (!bodyMesh || !headMesh || !tailMesh || city.vehicles.length === 0) return;

    const dt = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();
    const span = city.cityExtent;

    for (let i = 0; i < city.vehicles.length; i++) {
      const v = city.vehicles[i];
      if (!v) continue;

      // Wrap smoothly within [-halfExtent, +halfExtent]
      const raw = v.initialPos + v.direction * v.speed * t;
      const wrapped = ((((raw + halfExtent) % span) + span) % span) - halfExtent;

      // Smoothly scale down right at the cutaway plinth edges
      const edgeDist = halfExtent - Math.abs(wrapped);
      const edgeScale = Math.min(1, Math.max(0.001, edgeDist / 0.75));

      const x = v.axis === "x" ? wrapped : v.laneCoord;
      const z = v.axis === "z" ? wrapped : v.laneCoord;
      const y = 0.02 + v.height * 0.5 * edgeScale;

      const rotY =
        v.axis === "z"
          ? v.direction === 1
            ? 0
            : Math.PI
          : v.direction === 1
          ? Math.PI / 2
          : -Math.PI / 2;

      // Vehicle body
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(
        v.width * edgeScale,
        v.height * edgeScale,
        v.length * edgeScale
      );
      dummy.updateMatrix();
      bodyMesh.setMatrixAt(i, dummy.matrix);

      // Forward direction vector in world space
      const fwdX = v.axis === "x" ? v.direction : 0;
      const fwdZ = v.axis === "z" ? v.direction : 0;
      const halfLen = v.length * 0.5 * edgeScale;

      // Headlights (front lightbar)
      dummy.position.set(
        x + fwdX * halfLen,
        0.02 + v.height * 0.42 * edgeScale,
        z + fwdZ * halfLen
      );
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(
        v.width * 0.78 * edgeScale,
        0.036 * edgeScale,
        0.035 * edgeScale
      );
      dummy.updateMatrix();
      headMesh.setMatrixAt(i, dummy.matrix);

      // Taillights (rear lightbar)
      dummy.position.set(
        x - fwdX * halfLen,
        0.02 + v.height * 0.44 * edgeScale,
        z - fwdZ * halfLen
      );
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(
        v.width * 0.78 * edgeScale,
        0.034 * edgeScale,
        0.035 * edgeScale
      );
      dummy.updateMatrix();
      tailMesh.setMatrixAt(i, dummy.matrix);

      // Street-level Car Cam mounted on hero vehicle #0
      if (i === 0 && cameraMode === "car") {
        camTargetPos.set(
          x + fwdX * 0.16,
          0.42 + DIORAMA_Y_OFFSET,
          z + fwdZ * 0.16
        );
        camLookAt.set(
          x + fwdX * 5.2,
          1.15 + DIORAMA_Y_OFFSET,
          z + fwdZ * 5.2
        );

        const jumped =
          prevCameraModeRef.current !== "car" ||
          prevHeroPosRef.current.distanceToSquared(camTargetPos) > 9;

        if (jumped) {
          camera.position.copy(camTargetPos);
          smoothedLookAt.copy(camLookAt);
        } else {
          const alpha = 1 - Math.exp(-dt * 10);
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

  if (city.vehicles.length === 0) return null;

  return (
    <group>
      {/* Vehicle Chassis */}
      <instancedMesh
        key={`vehicles-body-${city.vehicles.length}`}
        ref={bodyRef}
        args={[undefined, undefined, city.vehicles.length]}
        castShadow
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.45} metalness={0.45} />
      </instancedMesh>

      {/* Glowing White Headlights */}
      <instancedMesh
        key={`vehicles-head-${city.vehicles.length}`}
        ref={headlightRef}
        args={[undefined, undefined, city.vehicles.length]}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color={[3.2, 3.0, 2.5]} toneMapped={false} />
      </instancedMesh>

      {/* Glowing Red Taillights */}
      <instancedMesh
        key={`vehicles-tail-${city.vehicles.length}`}
        ref={taillightRef}
        args={[undefined, undefined, city.vehicles.length]}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color={[3.6, 0.24, 0.2]} toneMapped={false} />
      </instancedMesh>
    </group>
  );
}
