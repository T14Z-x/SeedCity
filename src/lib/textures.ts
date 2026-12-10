import * as THREE from "three";
import { createRng } from "./prng";
import type { ThemePreset } from "./types";

export interface FacadeTextureSet {
  diffuseMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates paired procedural diffuse + emissive window facade textures
 * using an offscreen HTML5 <canvas>. Zero external image assets required.
 */
export function createBuildingFacadeTextures(
  seed: number,
  preset: ThemePreset
): FacadeTextureSet {
  const width = 512;
  const height = 512;

  const diffCanvas = document.createElement("canvas");
  diffCanvas.width = width;
  diffCanvas.height = height;
  const dCtx = diffCanvas.getContext("2d");

  const emisCanvas = document.createElement("canvas");
  emisCanvas.width = width;
  emisCanvas.height = height;
  const eCtx = emisCanvas.getContext("2d");

  if (dCtx && eCtx) {
    const rng = createRng(seed * 31 + (preset === "cyberpunk" ? 701 : preset === "golden" ? 313 : 107));

    // Base architectural cladding color
    if (preset === "cyberpunk") {
      dCtx.fillStyle = "#182030";
    } else if (preset === "golden") {
      dCtx.fillStyle = "#c9bfb4";
    } else {
      dCtx.fillStyle = "#c8cbd0";
    }
    dCtx.fillRect(0, 0, width, height);

    // Emissive background is pitch black (unlit walls)
    eCtx.fillStyle = "#000000";
    eCtx.fillRect(0, 0, width, height);

    // Subtle concrete/architectural panel grain on diffuse
    for (let i = 0; i < 1600; i++) {
      const gx = rng.range(0, width);
      const gy = rng.range(0, height);
      const alpha = rng.range(0.015, 0.05);
      dCtx.fillStyle = rng.chance(0.5)
        ? `rgba(255,255,255,${alpha.toFixed(3)})`
        : `rgba(0,0,0,${alpha.toFixed(3)})`;
      dCtx.fillRect(gx, gy, rng.range(1, 3), rng.range(1, 3));
    }

    const cols = 16;
    const rows = 24;
    const cellW = width / cols;
    const cellH = height / rows;
    const padX = cellW * 0.2;
    const padY = cellH * 0.24;
    const winW = cellW - padX * 2;
    const winH = cellH - padY * 2;

    // Horizontal architectural slab bands
    for (let r = 0; r < rows; r++) {
      const y = r * cellH;
      dCtx.fillStyle =
        preset === "cyberpunk"
          ? "rgba(8, 12, 22, 0.55)"
          : "rgba(30, 32, 38, 0.16)";
      dCtx.fillRect(0, y, width, 2);

      // Office-floor coherence: entire floors are more likely to be lit or dark together
      const floorLitBias = rng.chance(0.38)
        ? rng.range(0.55, 0.88)
        : rng.range(0.05, 0.28);

      for (let c = 0; c < cols; c++) {
        const x = c * cellW + padX;
        const wy = y + padY;

        // Window glass recess in diffuse map
        const glassShade = rng.range(0, 1);
        if (preset === "cyberpunk") {
          dCtx.fillStyle = glassShade > 0.5 ? "#0c1324" : "#111b30";
        } else if (preset === "golden") {
          dCtx.fillStyle = glassShade > 0.5 ? "#383d47" : "#4a4e57";
        } else {
          dCtx.fillStyle = glassShade > 0.5 ? "#3b3e46" : "#4c5059";
        }
        dCtx.fillRect(x, wy, winW, winH);

        // Subtle top glass reflection highlight
        dCtx.fillStyle = "rgba(255, 255, 255, 0.08)";
        dCtx.fillRect(x, wy, winW, winH * 0.25);

        // Emissive window state
        const isLit = rng.chance(floorLitBias);
        if (isLit) {
          const brightness = rng.range(0.55, 1.0);
          if (preset === "cyberpunk") {
            const paletteRoll = rng.next();
            if (paletteRoll < 0.48) {
              // Neon cyan
              eCtx.fillStyle = `rgba(${Math.round(45 * brightness)}, ${Math.round(
                235 * brightness
              )}, ${Math.round(255 * brightness)}, 1)`;
            } else if (paletteRoll < 0.82) {
              // Warm cyberpunk amber
              eCtx.fillStyle = `rgba(${Math.round(255 * brightness)}, ${Math.round(
                176 * brightness
              )}, ${Math.round(58 * brightness)}, 1)`;
            } else {
              // Electric magenta/coral accent
              eCtx.fillStyle = `rgba(${Math.round(255 * brightness)}, ${Math.round(
                72 * brightness
              )}, ${Math.round(145 * brightness)}, 1)`;
            }
          } else if (preset === "golden") {
            // Warm interior tungsten / golden glow
            eCtx.fillStyle = `rgba(${Math.round(255 * brightness)}, ${Math.round(
              204 * brightness
            )}, ${Math.round(128 * brightness)}, 1)`;
          } else {
            // Architectural warm-white / cool-white studio glow
            const warm = rng.chance(0.75);
            eCtx.fillStyle = warm
              ? `rgba(${Math.round(255 * brightness)}, ${Math.round(
                  236 * brightness
                )}, ${Math.round(204 * brightness)}, 1)`
              : `rgba(${Math.round(215 * brightness)}, ${Math.round(
                  232 * brightness
                )}, ${Math.round(255 * brightness)}, 1)`;
          }

          eCtx.fillRect(x + 0.5, wy + 0.5, winW - 1, winH - 1);
        }
      }
    }

    // Subtle vertical mullions
    dCtx.fillStyle =
      preset === "cyberpunk"
        ? "rgba(255,255,255,0.035)"
        : "rgba(0,0,0,0.06)";
    for (let c = 0; c < cols; c++) {
      dCtx.fillRect(c * cellW, 0, 1.5, height);
    }
  }

  const diffuseMap = new THREE.CanvasTexture(diffCanvas);
  diffuseMap.wrapS = THREE.RepeatWrapping;
  diffuseMap.wrapT = THREE.RepeatWrapping;
  diffuseMap.colorSpace = THREE.SRGBColorSpace;
  diffuseMap.anisotropy = 8;
  diffuseMap.needsUpdate = true;

  const emissiveMap = new THREE.CanvasTexture(emisCanvas);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = 8;
  emissiveMap.needsUpdate = true;

  return {
    diffuseMap,
    emissiveMap,
    dispose: () => {
      diffuseMap.dispose();
      emissiveMap.dispose();
    },
  };
}

/**
 * Generates an asphalt road surface texture with dashed center lane markings.
 */
export function createRoadTexture(): THREE.CanvasTexture {
  const width = 128;
  const height = 512;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.fillStyle = "#17181d";
    ctx.fillRect(0, 0, width, height);

    const rng = createRng(9001);
    for (let i = 0; i < 1800; i++) {
      const shade = rng.int(18, 34);
      ctx.fillStyle = `rgb(${shade},${shade},${shade + 2})`;
      ctx.fillRect(rng.range(0, width), rng.range(0, height), 1.5, 1.5);
    }

    // Subtle outer lane edge lines
    ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
    ctx.fillRect(8, 0, 2, height);
    ctx.fillRect(width - 10, 0, 2, height);

    // Center dashed lane divider
    ctx.fillStyle = "rgba(255, 255, 255, 0.34)";
    const dashLen = 28;
    const gapLen = 26;
    for (let y = 8; y < height; y += dashLen + gapLen) {
      ctx.fillRect(width * 0.5 - 1.5, y, 3, dashLen);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 7);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates an architectural plinth top texture with hairline studio grid markings.
 */
export function createPlinthGridTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.fillStyle = "#141519";
    ctx.fillRect(0, 0, size, size);

    // Subtle hairline grid
    ctx.strokeStyle = "rgba(255, 255, 255, 0.055)";
    ctx.lineWidth = 1;
    const divisions = 24;
    const step = size / divisions;
    for (let i = 0; i <= divisions; i++) {
      const p = i * step;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    // Crisp outer border hairline
    ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, size - 8, size - 8);

    // Corner registration ticks
    ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
    ctx.lineWidth = 2;
    const tick = 16;
    const corners: [number, number, number, number][] = [
      [12, 12, 1, 1],
      [size - 12, 12, -1, 1],
      [12, size - 12, 1, -1],
      [size - 12, size - 12, -1, -1],
    ];
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + dy * tick);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + dx * tick, cy);
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}
