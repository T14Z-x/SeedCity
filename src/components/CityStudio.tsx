"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CityParams,
  RealMapData,
  TelemetryData,
  ThemePreset,
} from "@/lib/types";
import {
  DEFAULT_CITY_PARAMS,
  generateRandomSeed,
  parseParamsFromSearch,
  syncParamsToUrl,
} from "@/lib/urlSync";
import { ControlPanel } from "./hud/ControlPanel";
import { StudioHeader } from "./hud/StudioHeader";
import { TelemetryFooter } from "./hud/TelemetryFooter";

const CityCanvas = dynamic(
  () => import("./canvas/CityCanvas").then((mod) => mod.CityCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="fixed inset-0 flex items-center justify-center bg-[#09090B]">
        <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-xs tracking-widest text-zinc-400 uppercase backdrop-blur-md">
          <span className="h-2 w-2 animate-pulse rounded-full bg-zinc-200" />
          Initializing WebGL Diorama
        </div>
      </div>
    ),
  }
);

export function CityStudio() {
  const [params, setParams] = useState<CityParams>(DEFAULT_CITY_PARAMS);
  const [realMapData, setRealMapData] = useState<RealMapData | null>(null);
  const [mapLoading, setMapLoading] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetryData>({
    fps: 60,
    buildingCount: 0,
    triangleCount: 0,
  });
  const hydratedRef = useRef(false);

  // Hydrate initial parameters from URL query string on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.search) {
      setParams(parseParamsFromSearch(window.location.search));
    }
    hydratedRef.current = true;
  }, []);

  // Keep URL query params synchronized with live slider & seed state
  useEffect(() => {
    if (!hydratedRef.current) return;
    syncParamsToUrl(params);
  }, [params]);

  // Fetch OpenStreetMap geometry whenever in Real Map mode and coordinates change
  useEffect(() => {
    if (params.mode !== "realmap") return;

    const controller = new AbortController();
    setMapLoading(true);
    setMapError(null);

    const url = `/api/osm?lat=${params.mapLat}&lon=${params.mapLon}&radius=380&label=${encodeURIComponent(
      params.mapLabel
    )}`;

    fetch(url, { signal: controller.signal })
      .then(async (res) => {
        const body = (await res.json()) as RealMapData & { error?: string };
        if (!res.ok) {
          throw new Error(body.error ?? `Map request failed (${res.status})`);
        }
        setRealMapData(body);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setMapError(
          err instanceof Error ? err.message : "Failed to fetch OSM data"
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setMapLoading(false);
        }
      });

    return () => controller.abort();
  }, [params.mode, params.mapLat, params.mapLon, params.mapLabel]);

  // Allow pressing Escape to exit Helicopter or Car View
  useEffect(() => {
    if (params.cameraMode === "orbit") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setParams((prev) => ({ ...prev, cameraMode: "orbit" }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [params.cameraMode]);

  const handlePatch = useCallback((patch: Partial<CityParams>) => {
    setParams((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleRegenerateSeed = useCallback(() => {
    setParams((prev) => ({ ...prev, seed: generateRandomSeed() }));
  }, []);

  const handleSelectPreset = useCallback(
    (preset: ThemePreset, defaultTime: number) => {
      setParams((prev) => ({
        ...prev,
        preset,
        timeOfDay: defaultTime,
      }));
    },
    []
  );

  const handleSearchLocation = useCallback(async (query: string) => {
    setMapLoading(true);
    setMapError(null);
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(query)}`);
      const data = (await res.json()) as {
        lat?: number;
        lon?: number;
        label?: string;
        error?: string;
      };
      if (!res.ok || data.lat === undefined || data.lon === undefined) {
        throw new Error(data.error ?? "Location not found");
      }
      setParams((prev) => ({
        ...prev,
        mode: "realmap",
        mapLat: Number(data.lat!.toFixed(5)),
        mapLon: Number(data.lon!.toFixed(5)),
        mapLabel: data.label ?? query,
      }));
    } catch (err) {
      setMapError(
        err instanceof Error ? err.message : "Failed to find location"
      );
      setMapLoading(false);
    }
  }, []);

  const handleTelemetry = useCallback((data: TelemetryData) => {
    setTelemetry(data);
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#09090B] select-none">
      <CityCanvas
        params={params}
        realMapData={realMapData}
        onTelemetry={handleTelemetry}
      />

      <StudioHeader
        mode={params.mode}
        mapLabel={params.mapLabel}
        mapLat={params.mapLat}
        mapLon={params.mapLon}
        mapLoading={mapLoading}
      />

      <ControlPanel
        params={params}
        mapLoading={mapLoading}
        mapError={mapError}
        onChange={handlePatch}
        onRegenerateSeed={handleRegenerateSeed}
        onSelectPreset={handleSelectPreset}
        onSearchLocation={handleSearchLocation}
      />

      <TelemetryFooter telemetry={telemetry} />

      {params.cameraMode === "helicopter" && (
        <div className="pointer-events-auto fixed right-5 bottom-5 z-20 flex items-center gap-3 rounded-xl border border-emerald-400/25 bg-[#09090B]/80 px-3.5 py-2 text-[11px] text-zinc-200 shadow-[0_12px_32px_rgba(0,0,0,0.55)] backdrop-blur-md">
          <span className="flex items-center gap-2 font-mono tracking-[0.1em] text-emerald-300 uppercase">
            <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500 shadow-[0_0_8px_#f43f5e]" />
            HELI-CAM // AERIAL
          </span>
          <span className="h-3 w-px bg-white/15" aria-hidden="true" />
          <span className="font-mono text-zinc-400 tabular-nums">
            ALT{" "}
            {Math.round(Math.max(5.2, params.maxHeight * 0.86 + 1.55) * 45)}ft
          </span>
          <button
            type="button"
            onClick={() => handlePatch({ cameraMode: "orbit" })}
            className="ml-1 cursor-pointer rounded-md border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-zinc-200 transition-colors hover:bg-white/[0.14]"
          >
            Exit (Esc)
          </button>
        </div>
      )}

      {params.cameraMode === "car" && (
        <div className="pointer-events-auto fixed right-5 bottom-5 z-20 flex items-center gap-3 rounded-xl border border-amber-400/25 bg-[#09090B]/80 px-3.5 py-2 text-[11px] text-zinc-200 shadow-[0_12px_32px_rgba(0,0,0,0.55)] backdrop-blur-md">
          <span className="flex items-center gap-2 font-mono tracking-[0.1em] text-amber-300 uppercase">
            <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400 shadow-[0_0_8px_#fbbf24]" />
            CAR-CAM // STREET
          </span>
          <span className="h-3 w-px bg-white/15" aria-hidden="true" />
          <span className="font-mono text-zinc-400 tabular-nums">
            42 KM/H
          </span>
          <button
            type="button"
            onClick={() => handlePatch({ cameraMode: "orbit" })}
            className="ml-1 cursor-pointer rounded-md border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-zinc-200 transition-colors hover:bg-white/[0.14]"
          >
            Exit (Esc)
          </button>
        </div>
      )}
    </main>
  );
}
