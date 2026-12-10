"use client";

import { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { TelemetryData } from "@/lib/types";

interface TelemetryTrackerProps {
  buildingCount: number;
  onUpdate: (data: TelemetryData) => void;
}

export function TelemetryTracker({
  buildingCount,
  onUpdate,
}: TelemetryTrackerProps) {
  const { gl } = useThree();
  const framesRef = useRef(0);
  const lastTimeRef = useRef(performance.now());

  useFrame(() => {
    framesRef.current += 1;
    const now = performance.now();
    const elapsed = now - lastTimeRef.current;

    if (elapsed >= 350) {
      const fps = Math.round((framesRef.current * 1000) / elapsed);
      const triangleCount = gl.info.render.triangles;
      onUpdate({
        fps: Math.min(240, Math.max(1, fps)),
        buildingCount,
        triangleCount,
      });
      framesRef.current = 0;
      lastTimeRef.current = now;
    }
  });

  return null;
}
