export async function searchJamendo(query, clientId, limit = 10) {
  if (!clientId) return [];

  const url = new URL("https://api.jamendo.com/v3.0/tracks/");
  url.search = new URLSearchParams({
    client_id: clientId,
    format: "json",
    limit: String(limit),
    search: query
  }).toString();

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Jamendo returned HTTP ${response.status}`);
  }

  const payload = await response.json();
  if (payload.headers?.status !== "success") {
    throw new Error(payload.headers?.error_message || "Jamendo search failed");
  }
  return payload.results || [];
}

export const jamendoTrackLabel = (track) =>
  `${track.name || "Unknown track"} — ${track.artist_name || "Unknown artist"}`;
