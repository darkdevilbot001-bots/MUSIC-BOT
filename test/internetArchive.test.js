import test from "node:test";
import assert from "node:assert/strict";
import {
  isAllowedInternetArchiveLicense,
  mapInternetArchiveItem,
  searchInternetArchive
} from "../src/internetArchive.js";

test("Internet Archive maps playable audio only when its license is allowed", () => {
  const track = mapInternetArchiveItem("open-item", {
    metadata: {
      mediatype: "audio",
      title: "Open Song",
      creator: "Artist",
      licenseurl: "https://creativecommons.org/licenses/by/4.0/"
    },
    files: [
      { name: "cover.jpg", source: "original" },
      { name: "song.flac", source: "original", title: "Open Song" },
      { name: "song.mp3", source: "original", title: "Open Song", length: "125" }
    ]
  });

  assert.equal(track.title, "Artist - Open Song");
  assert.equal(track.provider, "internetArchive");
  assert.equal(track.duration, 125);
  assert.match(track.streamUrl, /song\.mp3$/);
  assert.equal(isAllowedInternetArchiveLicense("http://creativecommons.org/licenses/by-nc/4.0/"), false);
  assert.equal(mapInternetArchiveItem("unlicensed", {
    metadata: { mediatype: "audio", licenseurl: "" },
    files: [{ name: "song.mp3" }]
  }), null);
});

test("Internet Archive search restricts results to audio and allowed licenses", async () => {
  const originalFetch = globalThis.fetch;
  const requestedUrls = [];
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    requestedUrls.push(url);
    if (url.pathname.endsWith("/advancedsearch.php")) {
      return {
        ok: true,
        json: async () => ({
          responseHeader: { status: 0 },
          response: { docs: [{ identifier: "open-item" }] }
        })
      };
    }
    return {
      ok: true,
      json: async () => ({
        metadata: {
          mediatype: "audio",
          title: "Open Song",
          creator: "Artist",
          licenseurl: "http://creativecommons.org/licenses/by/3.0/"
        },
        files: [{ name: "song.mp3", source: "original" }]
      })
    };
  };

  try {
    const tracks = await searchInternetArchive("open song", 1);
    const searchUrl = requestedUrls[0];
    assert.match(searchUrl.searchParams.get("q"), /licenseurl:/);
    assert.deepEqual(searchUrl.searchParams.getAll("fl[]"), ["identifier", "title", "creator", "licenseurl"]);
    assert.equal(tracks.length, 1);
    assert.equal(tracks[0].provider, "internetArchive");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
