import test from "node:test";
import assert from "node:assert/strict";
import { resolveSearchTrack } from "../src/searchTrack.js";
import { isValidNetscapeCookieFile } from "../src/youtubeCookies.js";

test("search prefers YouTube when cookies are configured", async () => {
  const track = { title: "Song", source: "youtube" };
  let soundCloudCalled = false;

  const result = await resolveSearchTrack(
    "song",
    true,
    async (query) => {
      assert.equal(query, "ytsearch1:song");
      return track;
    },
    async () => {
      soundCloudCalled = true;
    }
  );

  assert.equal(result, track);
  assert.equal(soundCloudCalled, false);
});

test("search uses SoundCloud directly when cookies are not configured", async () => {
  const track = { title: "Song", source: "soundcloud" };

  const result = await resolveSearchTrack(
    "song",
    false,
    async () => {
      assert.fail("YouTube should not be called without cookies");
    },
    async (query) => {
      assert.equal(query, "song");
      return track;
    }
  );

  assert.equal(result, track);
});

test("search falls back to SoundCloud when YouTube resolution fails", async () => {
  const track = { title: "Song", source: "soundcloud" };
  const originalWarn = console.warn;
  console.warn = () => {};

  try {
    const result = await resolveSearchTrack(
      "song",
      true,
      async () => {
        throw new Error("YouTube unavailable");
      },
      async (query) => {
        assert.equal(query, "song");
        return track;
      }
    );

    assert.equal(result, track);
  } finally {
    console.warn = originalWarn;
  }
});

test("cookie validator accepts tab-separated Netscape rows", () => {
  const cookies = [
    "# Netscape HTTP Cookie File",
    ".youtube.com\tTRUE\t/\tTRUE\t2000000000\tPREF\tvalue"
  ].join("\n");

  assert.equal(isValidNetscapeCookieFile(cookies), true);
});

test("cookie validator rejects space-separated rows", () => {
  const cookies = [
    "# Netscape HTTP Cookie File",
    ".youtube.com TRUE / TRUE 2000000000 PREF value"
  ].join("\n");

  assert.equal(isValidNetscapeCookieFile(cookies), false);
});
