import test from "node:test";
import assert from "node:assert/strict";
import { commands } from "../src/commands.js";

test("music commands have unique names", () => {
  const names = commands.map((command) => command.name);
  assert.equal(new Set(names).size, names.length);
});

test("play command requires a query", () => {
  const play = commands.find((command) => command.name === "play");
  const query = play.options.find((option) => option.name === "query");
  assert.equal(query.required, true);
});

test("volume command is bounded from 0 to 100", () => {
  const volume = commands.find((command) => command.name === "volume");
  const level = volume.options.find((option) => option.name === "level");
  assert.equal(level.min_value, 0);
  assert.equal(level.max_value, 100);
});
