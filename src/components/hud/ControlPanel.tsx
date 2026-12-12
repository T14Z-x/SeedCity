"use client";

import { useState, type FormEvent } from "react";
import {
  Car,
  Check,
  Cpu,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  MapPin,
  Moon,
  Orbit,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sun,
  Sunset,
  Tag,
  Video,
} from "lucide-react";
import { THEME_PRESETS } from "@/lib/lighting";
import { buildStreetViewUrl, MAP_PRESETS } from "@/lib/realMap";
import type { CityParams, ThemePreset } from "@/lib/types";
import { buildShareUrl, formatTimeOfDay } from "@/lib/urlSync";

interface ControlPanelProps {
  params: CityParams;
  mapLoading: boolean;
  mapError: string | null;
  onChange: (patch: Partial<CityParams>) => void;
  onRegenerateSeed: () => void;
  onSelectPreset: (preset: ThemePreset, defaultTime: number) => void;
  onSearchLocation: (query: string) => Promise<void>;
}

export function ControlPanel({
  params,
  mapLoading,
  mapError,
  onChange,
  onRegenerateSeed,
  onSelectPreset,
  onSearchLocation,
}: ControlPanelProps) {
  const [copied, setCopied] = useState(false);
  const [searchText, setSearchText] = useState("");

  const handleCopyShareUrl = async () => {
    const url = buildShareUrl(params);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      const input = document.createElement("input");
      input.value = url;
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      document.body.removeChild(input);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleSearchSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = searchText.trim();
    if (!q || mapLoading) return;
    void onSearchLocation(q);
  };

  const isNight = params.timeOfDay < 6.0 || params.timeOfDay > 19.5;
  const isGolden =
    (params.timeOfDay >= 5.5 && params.timeOfDay <= 7.5) ||
    (params.timeOfDay >= 16.8 && params.timeOfDay <= 19.5);

  return (
    <aside
      aria-label="City generator controls"
      className="pointer-events-auto fixed top-5 right-5 z-20 flex max-h-[calc(100vh-2.5rem)] w-[280px] flex-col gap-3.5 overflow-y-auto rounded-xl border border-white/10 bg-[#09090B]/75 p-4 text-zinc-100 shadow-[0_20px_50px_rgba(0,0,0,0.65)] backdrop-blur-md"
    >
      {/* Panel Header */}
      <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-400" />
          <span className="text-[11px] font-medium tracking-[0.14em] text-zinc-300 uppercase">
            Studio Controls
          </span>
        </div>
        <span className="font-mono text-[10px] text-zinc-500 tabular-nums">
          {params.mode === "realmap" ? "OSM LIVE" : `SEED #${params.seed}`}
        </span>
      </div>

      {/* Mode Switcher: Procedural vs Real Map */}
      <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.02] p-1">
        <button
          type="button"
          onClick={() => onChange({ mode: "procedural" })}
          className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium transition-all ${
            params.mode === "procedural"
              ? "bg-white/[0.14] text-white shadow-sm"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <Cpu className="h-3 w-3" />
          <span>Procedural</span>
        </button>

        <button
          type="button"
          onClick={() => onChange({ mode: "realmap" })}
          className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium transition-all ${
            params.mode === "realmap"
              ? "bg-white/[0.14] text-white shadow-sm"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <MapPin className="h-3 w-3" />
          <span>Real Map</span>
        </button>
      </div>

      {/* Procedural Seed Controls OR Real Map Location Picker */}
      {params.mode === "procedural" ? (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onRegenerateSeed}
            className="group flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-2 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:bg-white/[0.09] active:scale-[0.98]"
          >
            <RefreshCw className="h-3.5 w-3.5 text-zinc-400 transition-transform duration-300 group-hover:rotate-180 group-hover:text-white" />
            <span>Regenerate</span>
          </button>

          <button
            type="button"
            onClick={handleCopyShareUrl}
            className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-2 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:bg-white/[0.09] active:scale-[0.98]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-emerald-300">Copied URL</span>
              </>
            ) : (
              <>
                <Link2 className="h-3.5 w-3.5 text-zinc-400" />
                <span>Share URL</span>
              </>
            )}
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-medium tracking-[0.14em] text-zinc-400 uppercase">
              Dhaka Presets (OSM)
            </span>
            <button
              type="button"
              onClick={handleCopyShareUrl}
              className="flex cursor-pointer items-center gap-1 text-[10px] text-zinc-400 transition-colors hover:text-white"
            >
              {copied ? (
                <Check className="h-3 w-3 text-emerald-400" />
              ) : (
                <Link2 className="h-3 w-3" />
              )}
              <span>{copied ? "Copied" : "Share"}</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {MAP_PRESETS.map((loc) => {
              const isSelected =
                Math.abs(params.mapLat - loc.lat) < 0.001 &&
                Math.abs(params.mapLon - loc.lon) < 0.001;
              return (
                <button
                  key={loc.id}
                  type="button"
                  disabled={mapLoading}
                  onClick={() =>
                    onChange({
                      mapLat: loc.lat,
                      mapLon: loc.lon,
                      mapLabel: loc.label,
                    })
                  }
                  className={`cursor-pointer truncate rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-all ${
                    isSelected
                      ? "border-white/30 bg-white/[0.14] text-white"
                      : "border-white/[0.07] bg-white/[0.03] text-zinc-400 hover:border-white/15 hover:text-zinc-200"
                  }`}
                >
                  {loc.shortLabel}
                </button>
              );
            })}
          </div>

          {/* Custom Place Search */}
          <form onSubmit={handleSearchSubmit} className="flex gap-1.5">
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search place (e.g. Gulshan)"
              className="w-full rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-white/30"
            />
            <button
              type="submit"
              disabled={mapLoading}
              aria-label="Search map location"
              className="flex cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] px-2.5 text-zinc-300 transition-colors hover:border-white/25 hover:bg-white/[0.12] hover:text-white disabled:opacity-50"
            >
              {mapLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Search className="h-3.5 w-3.5" />
              )}
            </button>
          </form>

          {/* Satellite Ground & Landmark Labels Toggles */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onChange({ showSatellite: !params.showSatellite })}
              className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-all ${
                params.showSatellite
                  ? "border-sky-400/35 bg-sky-500/15 text-sky-200"
                  : "border-white/[0.07] bg-white/[0.02] text-zinc-400 hover:border-white/15 hover:text-zinc-200"
              }`}
            >
              <Globe className="h-3 w-3" />
              <span>Satellite</span>
            </button>

            <button
              type="button"
              onClick={() => onChange({ showLabels: !params.showLabels })}
              className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-all ${
                params.showLabels
                  ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                  : "border-white/[0.07] bg-white/[0.02] text-zinc-400 hover:border-white/15 hover:text-zinc-200"
              }`}
            >
              <Tag className="h-3 w-3" />
              <span>Labels</span>
            </button>
          </div>

          <a
            href={buildStreetViewUrl(params.mapLat, params.mapLon, 90)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition-colors hover:border-sky-400/40 hover:bg-sky-500/15 hover:text-sky-200"
          >
            <ExternalLink className="h-3 w-3" />
            <span>Open Street View Here</span>
          </a>

          {mapError && (
            <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[10px] text-rose-300">
              {mapError}
            </p>
          )}
        </div>
      )}

      {/* Theme Presets */}
      <div className="flex flex-col gap-1.5 border-t border-white/10 pt-3">
        <span className="text-[10px] font-medium tracking-[0.14em] text-zinc-400 uppercase">
          Atmosphere Preset
        </span>
        <div className="grid grid-cols-1 gap-1.5">
          {THEME_PRESETS.map((preset) => {
            const active = params.preset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset.id, preset.defaultTime)}
                className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-1.5 text-left text-xs transition-all ${
                  active
                    ? "border-white/30 bg-white/[0.12] text-white shadow-inner"
                    : "border-white/[0.07] bg-white/[0.02] text-zinc-400 hover:border-white/15 hover:bg-white/[0.05] hover:text-zinc-200"
                }`}
              >
                <span className="font-medium">{preset.label}</span>
                <span
                  className={`h-1.5 w-1.5 rounded-full transition-colors ${
                    active
                      ? preset.id === "cyberpunk"
                        ? "bg-cyan-400 shadow-[0_0_8px_#22d3ee]"
                        : preset.id === "golden"
                        ? "bg-amber-400 shadow-[0_0_8px_#fbbf24]"
                        : "bg-white shadow-[0_0_8px_#ffffff]"
                      : "bg-zinc-700"
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Sliders */}
      <div className="flex flex-col gap-3 border-t border-white/10 pt-3">
        {params.mode === "procedural" && (
          <label className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-300">Building Density</span>
              <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                {Math.round(params.density * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.25}
              max={1.0}
              step={0.01}
              value={params.density}
              onChange={(e) => onChange({ density: Number(e.target.value) })}
              className="studio-slider"
            />
          </label>
        )}

        {/* Max Skyline Height / Vertical Scale */}
        <label className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-300">
              {params.mode === "realmap" ? "Height Scale" : "Max Skyline Height"}
            </span>
            <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
              {params.mode === "realmap"
                ? `${(params.maxHeight / 7.8).toFixed(2)}x`
                : `${params.maxHeight.toFixed(1)}u`}
            </span>
          </div>
          <input
            type="range"
            min={3.5}
            max={11.5}
            step={0.1}
            value={params.maxHeight}
            onChange={(e) => onChange({ maxHeight: Number(e.target.value) })}
            className="studio-slider"
          />
        </label>

        {/* Time of Day */}
        <label className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-zinc-300">
              {isNight ? (
                <Moon className="h-3.5 w-3.5 text-indigo-300" />
              ) : isGolden ? (
                <Sunset className="h-3.5 w-3.5 text-amber-300" />
              ) : (
                <Sun className="h-3.5 w-3.5 text-zinc-300" />
              )}
              <span>Time of Day</span>
            </span>
            <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
              {formatTimeOfDay(params.timeOfDay)}
            </span>
          </div>
          <input
            type="range"
            min={0.0}
            max={24.0}
            step={0.1}
            value={params.timeOfDay}
            onChange={(e) => onChange({ timeOfDay: Number(e.target.value) })}
            className="studio-slider"
          />
        </label>
      </div>

      {/* Camera View Mode */}
      <div className="flex flex-col gap-1.5 border-t border-white/10 pt-3">
        <span className="text-[10px] font-medium tracking-[0.14em] text-zinc-400 uppercase">
          Camera View
        </span>
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => onChange({ cameraMode: "orbit" })}
            className={`flex cursor-pointer items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-all ${
              params.cameraMode === "orbit"
                ? "border-white/30 bg-white/[0.12] text-white"
                : "border-white/[0.07] bg-white/[0.02] text-zinc-400 hover:border-white/15 hover:bg-white/[0.05] hover:text-zinc-200"
            }`}
          >
            <Orbit className="h-3 w-3" />
            <span>Orbit</span>
          </button>

          <button
            type="button"
            onClick={() => onChange({ cameraMode: "helicopter" })}
            className={`flex cursor-pointer items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-all ${
              params.cameraMode === "helicopter"
                ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200 shadow-[0_0_14px_rgba(16,185,129,0.18)]"
                : "border-white/[0.07] bg-white/[0.02] text-zinc-400 hover:border-white/15 hover:bg-white/[0.05] hover:text-zinc-200"
            }`}
          >
            <Video className="h-3 w-3" />
            <span>Heli</span>
          </button>

          <button
            type="button"
            onClick={() => onChange({ cameraMode: "car" })}
            className={`flex cursor-pointer items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-all ${
              params.cameraMode === "car"
                ? "border-amber-400/40 bg-amber-500/15 text-amber-200 shadow-[0_0_14px_rgba(245,158,11,0.18)]"
                : "border-white/[0.07] bg-white/[0.02] text-zinc-400 hover:border-white/15 hover:bg-white/[0.05] hover:text-zinc-200"
            }`}
          >
            <Car className="h-3 w-3" />
            <span>Car</span>
          </button>
        </div>
      </div>

      {/* Auto-Orbit Toggle */}
      <div
        className={`flex items-center justify-between border-t border-white/10 pt-2.5 transition-opacity ${
          params.cameraMode !== "orbit"
            ? "pointer-events-none opacity-40"
            : "opacity-100"
        }`}
      >
        <span className="flex items-center gap-1.5 text-xs text-zinc-300">
          <Orbit className="h-3.5 w-3.5 text-zinc-400" />
          <span>Auto-Orbit Camera</span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={params.autoOrbit}
          disabled={params.cameraMode !== "orbit"}
          onClick={() => onChange({ autoOrbit: !params.autoOrbit })}
          className={`relative inline-flex h-5 w-9 cursor-pointer items-center rounded-full border transition-colors ${
            params.autoOrbit
              ? "border-white/30 bg-white/25"
              : "border-white/10 bg-white/[0.06]"
          }`}
        >
          <span
            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
              params.autoOrbit ? "translate-x-4" : "translate-x-0.5"
            }`}
          />
        </button>
      </div>
    </aside>
  );
}
