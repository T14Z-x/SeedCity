# Seed City — 3D Procedural City Diorama Studio

An interactive, deterministic **3D Procedural City Diorama Generator** built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, and **React Three Fiber** (`@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing`, `three`).

---

## Features

- **Deterministic Seeded Generation:** Driven by a Mulberry32 PRNG (`src/lib/prng.ts`). Identical seeds and slider values always reproduce the exact same road grid, skyline silhouette, rooftop details, and facade patterns.
- **Cutaway Architectural Diorama:** A `24×24` studio plinth with dark concrete side walls, hairline coordinate grid markings, asphalt avenues with dashed lane dividers, raised sidewalk curbs, and smooth exponential fog (`FogExp2`).
- **60fps Instanced Procedural Architecture:** Renders 150–300 buildings using `THREE.InstancedMesh` across stepped skyscraper setbacks, tapered towers, modernist slabs, rooftop HVAC units, antennas, and animated blinking red aviation beacons.
- **Zero-Asset Procedural Facade Textures:** Generates paired diffuse + emissive window maps on offscreen HTML5 `<canvas>` elements (`src/lib/textures.ts`) so windows illuminate dynamically at dusk and night.
- **Living Traffic & Selective Bloom:** 28 instanced vehicles cruise along carved road lanes with HDR white headlights and red taillights, paired with high-threshold mipmap `Bloom`.
- **Dynamic 24-Hour Lighting & 3 Presets:** Continuous `Time of Day` (`00:00–24:00`) sun/moon trajectory, real-time soft shadows (`PCFSoftShadowMap`), plus quick presets: **Studio Monochrome**, **Golden Hour**, and **Cyberpunk Night**.
- **URL State Synchronization & Telemetry:** Every seed, slider, and preset syncs to URL query parameters for instant shareable links, alongside a live FPS, building count, and triangle count HUD footer.

---

## Getting Started

### Prerequisites
- Node.js `>= 20`
- npm `>= 10`

### Setup & Run
```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Production Build & Typecheck
```bash
npm run typecheck
npm run build
npm run start
```

---

## Architecture Overview

```text
src/
├── app/
│   ├── globals.css                 # Minimalist dark studio theme & slider styling
│   ├── layout.tsx                  # Space Grotesk & JetBrains Mono fonts, full-viewport shell
│   └── page.tsx                    # App Router entry point
├── lib/
│   ├── types.ts                    # Strict TypeScript domain models
│   ├── prng.ts                     # Mulberry32 deterministic PRNG
│   ├── cityGenerator.ts            # Pure procedural grid, skyline, rooftops & traffic solver
│   ├── textures.ts                 # Offscreen HTML5 <canvas> facade, road & plinth textures
│   ├── lighting.ts                 # Continuous 24h lighting, fog & preset interpolator
│   └── urlSync.ts                  # Query-param parser, serializer & share URL builder
└── components/
    ├── CityStudio.tsx              # Client state orchestrator & URL sync
    ├── canvas/
    │   ├── CityCanvas.tsx          # R3F <Canvas>, OrbitControls & Bloom post-processing
    │   ├── DioramaBase.tsx         # 24×24 cutaway plinth, roads & instanced sidewalks
    │   ├── ProceduralBuildings.tsx # Instanced boxes, tapered towers, HVAC, antennas & beacons
    │   ├── TrafficSystem.tsx       # Animated instanced vehicles with HDR head/taillights
    │   ├── SceneLighting.tsx       # Directional soft-shadow sun, fill, hemisphere & fog
    │   └── TelemetryTracker.tsx    # Throttled real-time FPS & triangle counter
    └── hud/
        ├── StudioHeader.tsx        # Minimalist floating wordmark & camera hints
        ├── ControlPanel.tsx        # 280px glassmorphic parameter panel
        └── TelemetryFooter.tsx     # Live FPS, building count & triangle readout
```

---

## Controls Guide

| Control | Action |
| --- | --- |
| **Left-Drag** | Orbit camera around the diorama |
| **Scroll Wheel** | Zoom in / out (clamped to keep diorama framed) |
| **Right-Drag** | Pan camera |
| **Regenerate** | Generate a new deterministic 6-digit city seed |
| **Share URL** | Copy a permalink containing the current seed, sliders, and preset |
| **Building Density** | Controls plot occupancy and downtown skyline density |
| **Max Skyline Height** | Scales downtown tower heights |
| **Time of Day** | Scrubs sun/moon elevation, shadow angles, fog, and window glow (`00:00–24:00`) |
| **Atmosphere Presets** | Switch between *Studio Monochrome*, *Golden Hour*, and *Cyberpunk Night* |
| **Auto-Orbit** | Toggle smooth turntable rotation |
