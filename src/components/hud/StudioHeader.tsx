"use client";

import { Box, Loader2, MapPin } from "lucide-react";
import type { CityMode } from "@/lib/types";

interface StudioHeaderProps {
  mode: CityMode;
  mapLabel: string;
  mapLat: number;
  mapLon: number;
  mapLoading: boolean;
}

export function StudioHeader({
  mode,
  mapLabel,
  mapLat,
  mapLon,
  mapLoading,
}: StudioHeaderProps) {
  return (
    <header className="pointer-events-none fixed top-5 left-5 z-20 flex flex-col gap-1.5">
      <div className="pointer-events-auto inline-flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#09090B]/75 px-3.5 py-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.5)] backdrop-blur-md">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/15 bg-white/[0.06]">
          {mode === "realmap" ? (
            mapLoading ? (
              <Loader2 className="h-4 w-4 animate-spin text-zinc-100" />
            ) : (
              <MapPin className="h-4 w-4 text-zinc-100" />
            )
          ) : (
            <Box className="h-4 w-4 text-zinc-100" />
          )}
        </div>
        <div className="flex flex-col">
          <h1 className="text-xs font-semibold tracking-[0.16em] text-zinc-100 uppercase">
            {mode === "realmap" ? mapLabel : "Seed City"}
          </h1>
          <span className="font-mono text-[10px] tracking-[0.06em] text-zinc-400 tabular-nums">
            {mode === "realmap"
              ? mapLoading
                ? "Fetching OpenStreetMap footprints..."
                : `${mapLat.toFixed(4)}°N, ${mapLon.toFixed(4)}°E · OSM`
              : "Procedural 3D Diorama Studio"}
          </span>
        </div>
      </div>

      <div className="inline-flex w-fit items-center gap-2 rounded-lg border border-white/[0.07] bg-[#09090B]/55 px-2.5 py-1 text-[10px] text-zinc-500 backdrop-blur-sm">
        <span>Drag to orbit</span>
        <span aria-hidden="true">&middot;</span>
        <span>Scroll to zoom</span>
        <span aria-hidden="true">&middot;</span>
        <span>Right-drag to pan</span>
      </div>
    </header>
  );
}
