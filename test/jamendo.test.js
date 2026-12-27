import test from "node:test";
import assert from "node:assert/strict";
import { searchJamendo, toJamendoTrack } from "../src/jamendo.js";

test("Jamendo accepts playable Creative Commons tracks only", () => {
  const track = toJamendoTrack({
    name: "Open Song",
    artist_name: "Artist",
    audio: "https://audio.jamendo.com/track.mp3",
    shareurl: "https://www.jamendo.com/track/123",
    license_ccurl: "https://creativecommons.org/licenses/by/4.0/"
  });
  assert.equal(track.title, "Open Song - Artist");
  assert.equal(track.provider, "jamendo");
  assert.equal(track.streamUrl, "https://audio.jamendo.com/track.mp3");

  assert.equal(toJamendoTrack({ audio: "https://audio.jamendo.com/track.mp3" }), null);
  assert.equal(toJamendoTrack({ license_ccurl: "https://creativecommons.org/licenses/by/4.0/" }), null);
});

test("Jamendo search requests licensed stream results with its client ID", async () => {
  const originalFetch = globalThis.fetch;
  let requestUrl;
  globalThis.fetch = async (url) => {
    requestUrl = new URL(url);
    return {
      ok: true,
      json: async () => ({
        headers: { status: "success" },
        results: [{
          name: "Open Song",
          artist_name: "Artist",
          audio: "https://audio.jamendo.com/track.mp3",
          license_ccurl: "https://creativecommons.org/licenses/by/4.0/"
        }]
      })
    };
  };

  try {
    const tracks = await searchJamendo("open song", "test-client-id");
    assert.equal(requestUrl.searchParams.get("client_id"), "test-client-id");
    assert.equal(requestUrl.searchParams.get("audioformat"), "mp31");
    assert.equal(tracks.length, 1);
    assert.equal(tracks[0].provider, "jamendo");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
