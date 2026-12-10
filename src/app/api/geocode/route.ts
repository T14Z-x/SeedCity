import { NextResponse } from "next/server";

interface NominatimItem {
  lat: string;
  lon: string;
  display_name: string;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim();

  if (q.length < 2) {
    return NextResponse.json(
      { error: "Please enter a neighborhood or city name" },
      { status: 400 }
    );
  }

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
      q
    )}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": "SeedCityDiorama/1.0 (https://localhost)",
        Accept: "application/json",
      },
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `Geocoder returned HTTP ${res.status}` },
        { status: 502 }
      );
    }

    const items = (await res.json()) as NominatimItem[];
    const first = items[0];
    if (!first) {
      return NextResponse.json(
        { error: `No location found for "${q}"` },
        { status: 404 }
      );
    }

    const shortLabel = first.display_name
      .split(",")
      .slice(0, 2)
      .map((s) => s.trim())
      .join(", ");

    return NextResponse.json({
      lat: Number(first.lat),
      lon: Number(first.lon),
      label: shortLabel || q,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Location search failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
