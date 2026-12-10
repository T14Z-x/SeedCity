"use client";

import type { TelemetryData } from "@/lib/types";

interface TelemetryFooterProps {
  telemetry: TelemetryData;
}

function formatTriangles(count: number): string {
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1)}k`;
  }
  return String(count);
}

export function TelemetryFooter({ telemetry }: TelemetryFooterProps) {
  return (
    <footer
      aria-label="Live render telemetry"
      className="pointer-events-auto fixed bottom-5 left-5 z-20 flex items-center gap-4 rounded-xl border border-white/10 bg-[#09090B]/75 px-3.5 py-2 text-[11px] text-zinc-300 shadow-[0_12px_32px_rgba(0,0,0,0.5)] backdrop-blur-md"
    >
      <div className="flex items-center gap-2">
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            telemetry.fps >= 50
              ? "bg-emerald-400 shadow-[0_0_8px_#34d399]"
              : telemetry.fps >= 30
              ? "bg-amber-400"
              : "bg-rose-400"
          }`}
        />
        <span className="text-zinc-500">FPS</span>
        <span className="font-mono font-medium text-zinc-100 tabular-nums">
          {telemetry.fps}
        </span>
      </div>

      <span className="h-3 w-px bg-white/10" aria-hidden="true" />

      <div className="flex items-center gap-1.5">
        <span className="text-zinc-500">BUILDINGS</span>
        <span className="font-mono font-medium text-zinc-100 tabular-nums">
          {telemetry.buildingCount}
        </span>
      </div>

      <span className="h-3 w-px bg-white/10" aria-hidden="true" />

      <div className="flex items-center gap-1.5">
        <span className="text-zinc-500">TRIS</span>
        <span className="font-mono font-medium text-zinc-100 tabular-nums">
          {formatTriangles(telemetry.triangleCount)}
        </span>
      </div>
    </footer>
  );
}
