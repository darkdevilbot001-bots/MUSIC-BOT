import test from "node:test";
import assert from "node:assert/strict";
import { isValidNetscapeCookieFile } from "../src/youtubeCookies.js";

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

test("cookie validator rejects expired rows", () => {
  const cookies = [
    "# Netscape HTTP Cookie File",
    ".youtube.com\tTRUE\t/\tTRUE\t946684800\tPREF\tvalue"
  ].join("\n");

  assert.equal(isValidNetscapeCookieFile(cookies), false);
});
