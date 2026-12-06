import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const source = readFileSync(new URL("../../client/src/pages/city/CityPage.tsx", import.meta.url), "utf8");

test("city page prices always show a dollar sign", () => {
  const prices = [...source.matchAll(/price: `([^`]*)`/g)].map((m) => m[1]);
  assert.ok(prices.length > 0);
  for (const price of prices) assert.match(price, /\$\$\{/, `missing $ in: ${price}`);
});

test("city pages only quote named, real Google reviews", () => {
  assert.ok(!source.includes("Verified Google Review"), "unsourced review label is back");
  assert.match(source, /Josh B/);
});
