"use client";

import {
  Camera,
  Compass,
  ExternalLink,
  Navigation,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { CarPovMode, DriveTelemetry } from "@/components/canvas/PlayerCar";

interface DrivingHudProps {
  telemetry: DriveTelemetry;
  carPov: CarPovMode;
  autopilot: boolean;
  soundEnabled: boolean;
  streetViewUrl: string | null;
  onTogglePov: () => void;
  onToggleAutopilot: () => void;
  onToggleSound: () => void;
  onExit: () => void;
}

function formatCardinal(deg: number): string {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
  return dirs[Math.round(deg / 45) % 8] ?? "N";
}

export function DrivingHud({
  telemetry,
  carPov,
  autopilot,
  soundEnabled,
  streetViewUrl,
  onTogglePov,
  onToggleAutopilot,
  onToggleSound,
  onExit,
}: DrivingHudProps) {
  const speedPct = Math.min(100, (telemetry.speedKmh / 92) * 100);

  return (
    <div className="pointer-events-auto fixed bottom-5 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-2">
      {/* Main Digital Dashboard Bar */}
      <div className="flex items-center gap-4 rounded-2xl border border-white/15 bg-[#09090B]/80 px-4 py-2.5 text-zinc-100 shadow-[0_18px_45px_rgba(0,0,0,0.65)] backdrop-blur-md">
        {/* Speedometer */}
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono text-2xl font-semibold tracking-tight text-white tabular-nums">
            {String(telemetry.speedKmh).padStart(2, "0")}
          </span>
          <span className="font-mono text-[10px] tracking-widest text-zinc-400 uppercase">
            KM/H
          </span>
        </div>

        {/* RPM / Speed Bar */}
        <div className="flex w-20 flex-col gap-1">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className={`h-full rounded-full transition-all duration-100 ${
                telemetry.isBraking
                  ? "bg-rose-500 shadow-[0_0_8px_#f43f5e]"
                  : "bg-amber-400 shadow-[0_0_8px_#fbbf24]"
              }`}
              style={{ width: `${speedPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between font-mono text-[9px] text-zinc-500">
            <span>{autopilot ? "AUTO" : "DRIVE"}</span>
            <span className="flex items-center gap-0.5 text-zinc-400">
              <Compass className="h-2.5 w-2.5" />
              {formatCardinal(telemetry.headingDeg)}
            </span>
          </div>
        </div>

        <span className="h-6 w-px bg-white/10" aria-hidden="true" />

        {/* Quick Driving Action Pills */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onTogglePov}
            title="Toggle Hood POV / Chase Cam (C)"
            className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition-colors hover:border-white/30 hover:bg-white/[0.12]"
          >
            <Camera className="h-3.5 w-3.5 text-amber-300" />
            <span>{carPov === "hood" ? "Hood POV" : "Chase Cam"}</span>
          </button>

          <button
            type="button"
            onClick={onToggleAutopilot}
            title="Toggle Autopilot / Manual WASD"
            className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
              autopilot
                ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                : "border-white/15 bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]"
            }`}
          >
            <Navigation className="h-3.5 w-3.5" />
            <span>{autopilot ? "Autopilot" : "Manual"}</span>
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            title="Toggle Engine Audio (M)"
            aria-label="Toggle engine sound"
            className={`flex cursor-pointer items-center justify-center rounded-lg border p-1.5 transition-colors ${
              soundEnabled
                ? "border-sky-400/35 bg-sky-500/15 text-sky-200"
                : "border-white/15 bg-white/[0.06] text-zinc-400 hover:text-white"
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
          </button>

          {streetViewUrl && (
            <a
              href={streetViewUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Open Google Street View at this exact car position & heading"
              className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-medium text-sky-200 transition-colors hover:border-sky-300/55 hover:bg-sky-500/25"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Street View</span>
            </a>
          )}

          <button
            type="button"
            onClick={onExit}
            className="cursor-pointer rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-white/[0.14] hover:text-white"
          >
            Exit (Esc)
          </button>
        </div>
      </div>

      {/* Controls Hint */}
      <div className="rounded-lg border border-white/[0.08] bg-[#09090B]/65 px-3 py-1 text-[10px] text-zinc-400 backdrop-blur-sm">
        <span className="font-mono text-zinc-200">WASD</span> /{" "}
        <span className="font-mono text-zinc-200">Arrows</span> drive &middot;{" "}
        <span className="font-mono text-zinc-200">Space</span> brake &middot;{" "}
        <span className="font-mono text-zinc-200">C</span> switch POV &middot;{" "}
        <span className="font-mono text-zinc-200">M</span> audio
      </div>
    </div>
  );
}
