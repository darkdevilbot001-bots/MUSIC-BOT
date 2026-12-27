const ALLOWED_LICENSES = new Set([
  "http://creativecommons.org/licenses/by/3.0",
  "http://creativecommons.org/licenses/by/4.0",
  "http://creativecommons.org/licenses/by-sa/3.0",
  "http://creativecommons.org/licenses/by-sa/4.0",
  "http://creativecommons.org/publicdomain/mark/1.0",
  "http://creativecommons.org/publicdomain/zero/1.0"
]);

function normalizeLicense(value = "") {
  return value.trim().replace(/^https:/i, "http:").replace(/\/+$/, "");
}

export function isAllowedInternetArchiveLicense(value) {
  return ALLOWED_LICENSES.has(normalizeLicense(value));
}

export function mapInternetArchiveItem(identifier, item) {
  const metadata = item?.metadata || {};
  if (metadata.mediatype !== "audio" || !isAllowedInternetArchiveLicense(metadata.licenseurl)) {
    return null;
  }

  const audioFiles = (item.files || [])
    .filter((file) =>
      typeof file.name === "string" &&
      (!file.source || file.source === "original") &&
      !file.private &&
      /\.(mp3|m4a|ogg|opus|flac|wav)$/i.test(file.name)
    )
    .sort((a, b) => {
      const rank = (name) => {
        const extension = name.split(".").pop().toLowerCase();
        return ["mp3", "m4a", "ogg", "opus", "flac", "wav"].indexOf(extension);
      };
      return rank(a.name) - rank(b.name);
    });
  const audioFile = audioFiles[0];
  if (!audioFile) return null;

  const creator = Array.isArray(metadata.creator) ? metadata.creator[0] : metadata.creator;
  const trackTitle = audioFile.title || metadata.title || identifier;
  const title = creator && !trackTitle.toLowerCase().includes(String(creator).toLowerCase())
    ? `${creator} - ${trackTitle}`
    : trackTitle;
  const encodedFilename = audioFile.name.split("/").map(encodeURIComponent).join("/");

  return {
    provider: "internetArchive",
    title,
    url: `https://archive.org/details/${encodeURIComponent(identifier)}`,
    streamUrl: `https://archive.org/download/${encodeURIComponent(identifier)}/${encodedFilename}`,
    thumbnail: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
    licenseUrl: metadata.licenseurl,
    duration: Number(audioFile.length) || null
  };
}

function escapeSearchTerm(value) {
  return value.replace(/([+\-!(){}\[\]^"~*?:\\/&|])/g, "\\$1");
}

function buildSearchQuery(query) {
  const terms = query.trim().split(/\s+/).filter(Boolean).map(escapeSearchTerm);
  const licenses = [...ALLOWED_LICENSES].map((license) => `licenseurl:"${license}/"`).join(" OR ");
  return `mediatype:audio AND title:(${terms.join(" AND ")}) AND (${licenses})`;
}

export async function searchInternetArchive(query, limit = 5) {
  if (!query.trim()) return [];

  const url = new URL("https://archive.org/advancedsearch.php");
  const params = new URLSearchParams({
    q: buildSearchQuery(query),
    rows: String(Math.min(Math.max(limit * 2, 1), 10)),
    page: "1",
    output: "json"
  });
  for (const field of ["identifier", "title", "creator", "licenseurl"]) {
    params.append("fl[]", field);
  }
  url.search = params.toString();

  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) {
    throw new Error(`Internet Archive search returned HTTP ${response.status}`);
  }
  const payload = await response.json();
  if (payload.responseHeader?.status !== 0) {
    throw new Error("Internet Archive returned an invalid search response");
  }
  const documents = payload.response?.docs || [];

  const tracks = await Promise.all(documents.map(async ({ identifier }) => {
    if (!identifier) return null;
    try {
      const metadataResponse = await fetch(
        `https://archive.org/metadata/${encodeURIComponent(identifier)}`,
        { signal: AbortSignal.timeout(15_000) }
      );
      if (!metadataResponse.ok) return null;
      return mapInternetArchiveItem(identifier, await metadataResponse.json());
    } catch (error) {
      console.warn(`[archive] Could not load audio item ${identifier}: ${error.message}`);
      return null;
    }
  }));

  return tracks.filter(Boolean).slice(0, limit);
}
