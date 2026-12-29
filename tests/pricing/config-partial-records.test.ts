import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_ECONOMICS_CONFIG, economicsConfigSchema } from "../../shared/pricing/config";

// In Zod 4, z.record() over a fixed list requires every key. Owner settings saved
// before an option was added don't have that key, so they must still load.
test("owner settings saved before a newer option existed still load", () => {
  const older = structuredClone(DEFAULT_ECONOMICS_CONFIG) as any;
  const removed = Object.keys(older.scheduleModifiers)[0];
  delete older.scheduleModifiers[removed];
  const result = economicsConfigSchema.safeParse(older);
  assert.equal(result.success, true, JSON.stringify(result.error?.issues));
});

test("owner settings still refuse an unknown option", () => {
  const wrong = structuredClone(DEFAULT_ECONOMICS_CONFIG) as any;
  wrong.scheduleModifiers.not_a_real_option = Object.values(wrong.scheduleModifiers)[0];
  assert.equal(economicsConfigSchema.safeParse(wrong).success, false);
});

test("loading the owner settings does not change them", () => {
  // Catches a library upgrade filling in template details the owner never set.
  assert.deepEqual(economicsConfigSchema.parse(structuredClone(DEFAULT_ECONOMICS_CONFIG)), DEFAULT_ECONOMICS_CONFIG);
});
