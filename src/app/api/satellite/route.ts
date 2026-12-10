import { NextResponse } from "next/server";

const CACHE_TTL_MS = 1000 * 60 * 60; // 1 hour

interface SatelliteCacheEntry {
  buffer: ArrayBuffer;
  contentType: string;
  fetchedAt: number;
}

const satCache = new Map<string, SatelliteCacheEntry>();

/**
 * Proxies free Esri World Imagery satellite tiles aligned pixel-for-pixel
 * to the exact (lat, lon, radius) degree bounding box used by /api/osm.
 * Zero API key required; avoids WebGL CORS issues and caches in memory.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const lat = Number(searchParams.get("lat"));
  const lon = Number(searchParams.get("lon"));
  const radius = Math.max(
    180,
    Math.min(600, Number(searchParams.get("radius")) || 380)
  );

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    Math.abs(lat) > 85 ||
    Math.abs(lon) > 180
  ) {
    return NextResponse.json(
      { error: "Invalid coordinates" },
      { status: 400 }
    );
  }

  const cacheKey = `${lat.toFixed(4)}_${lon.toFixed(4)}_${radius}`;
  const cached = satCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return new NextResponse(cached.buffer, {
      status: 200,
      headers: {
        "Content-Type": cached.contentType,
        "Cache-Control": "public, max-age=3600",
      },
    });
  }

  const metersPerDegLat = 111320;
  const metersPerDegLon = 111320 * Math.cos((lat * Math.PI) / 180);
  const dLat = radius / metersPerDegLat;
  const dLon = radius / metersPerDegLon;

  const south = (lat - dLat).toFixed(6);
  const north = (lat + dLat).toFixed(6);
  const west = (lon - dLon).toFixed(6);
  const east = (lon + dLon).toFixed(6);

  const esriUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=${west},${south},${east},${north}&bboxSR=4326&imageSR=4326&size=1024,1024&format=jpg&f=image`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 14000);

  try {
    const res = await fetch(esriUrl, {
      headers: {
        "User-Agent": "SeedCityDiorama/1.0 (https://localhost)",
      },
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      return NextResponse.json(
        { error: `Satellite imagery HTTP ${res.status}` },
        { status: 502 }
      );
    }

    const buffer = await res.arrayBuffer();
    const contentType = res.headers.get("content-type") ?? "image/jpeg";

    satCache.set(cacheKey, {
      buffer,
      contentType,
      fetchedAt: Date.now(),
    });

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch (err) {
    clearTimeout(timeoutId);
    const msg =
      err instanceof Error ? err.message : "Failed to fetch satellite imagery";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
