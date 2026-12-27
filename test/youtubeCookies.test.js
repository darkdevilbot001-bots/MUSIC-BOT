import test from "node:test";
import assert from "node:assert/strict";
import musicPlayer from "../src/musicPlayer.cjs";

const { isValidNetscapeCookieFile, normalizeYouTubeUrl } = musicPlayer;

test("cookie validator accepts current tab-separated Netscape rows", () => {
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

test("YouTube URL normalization accepts supported hosts and rejects lookalikes", () => {
  assert.equal(
    normalizeYouTubeUrl("https://youtu.be/dQw4w9WgXcQ"),
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
  );
  assert.equal(normalizeYouTubeUrl("https://notyoutube.com/watch?v=dQw4w9WgXcQ"), null);
});

test("cookie validator rejects expired rows", () => {
  const cookies = [
    "# Netscape HTTP Cookie File",
    ".youtube.com\tTRUE\t/\tTRUE\t946684800\tPREF\tvalue"
  ].join("\n");

  assert.equal(isValidNetscapeCookieFile(cookies), false);
});
