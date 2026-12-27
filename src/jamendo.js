export function toJamendoTrack(track) {
  if (!track?.audio || !/creativecommons\.org\/licenses\//i.test(track.license_ccurl || "")) {
    return null;
  }

  return {
    provider: "jamendo",
    title: [track.name, track.artist_name].filter(Boolean).join(" - ") || "Jamendo track",
    url: track.shareurl || track.shorturl || track.audio,
    streamUrl: track.audio,
    thumbnail: track.image || null,
    licenseUrl: track.license_ccurl
  };
}

export async function searchJamendo(query, clientId, limit = 5) {
  if (!clientId) {
    throw new Error("JAMENDO_CLIENT_ID is required for Jamendo search");
  }

  const url = new URL("https://api.jamendo.com/v3.0/tracks/");
  url.search = new URLSearchParams({
    client_id: clientId,
    format: "json",
    limit: String(limit),
    search: query,
    audioformat: "mp31",
    include: "licenses"
  }).toString();

  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) {
    throw new Error(`Jamendo returned HTTP ${response.status}`);
  }

  const payload = await response.json();
  if (payload.headers?.status !== "success") {
    throw new Error(payload.headers?.error_message || "Jamendo search failed");
  }

  return (payload.results || []).map(toJamendoTrack).filter(Boolean);
}
