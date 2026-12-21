import assert from "node:assert/strict";
import test from "node:test";

import { cleanAiFlags } from "../../server/services/aiQuoteService";

const known = [{ size: "56+", exactInches: 65 }, { size: "32-55", exactInches: 55 }];

test("the Dec 17 live quote shows each question once and no travel note", () => {
  const followUp = "Can you confirm both walls are standard drywall and that no wire concealment is needed?";
  const flags = [
    'Please confirm the 65" TV is under 86 inches (we assumed it falls in the 56-85 range) and that both mounts are compatible with your TVs.',
    "Please confirm both walls are standard drywall.",
    "ZIP 30034 will be reviewed for route fit and scheduling before final booking; no travel fee is automatically applied.",
  ];
  assert.deepEqual(cleanAiFlags(flags, followUp, known), ["Make sure each mount fits your TV's size."]);
});

test("notes that protect the price are kept", () => {
  const flags = [
    "Please send photos of the brick fireplace so we can confirm the price.",
    "We confirm the exact model, weight, and VESA pattern for TVs 86 inches or larger.",
    "Extra outlet work may be needed because the outlet is far away.",
  ];
  assert.deepEqual(cleanAiFlags(flags, "Are the walls drywall?", known), flags);
});

test("an unknown large TV size is still checked", () => {
  const flags = ["Please confirm the TV is under 86 inches."];
  assert.deepEqual(cleanAiFlags(flags, "", [{ size: "56+", exactInches: null }]), flags);
});
