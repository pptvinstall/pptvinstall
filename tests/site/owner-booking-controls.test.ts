import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("starting the web server cannot trigger unattended customer reminders or review requests", () => {
  const startup = readFileSync("server/index.ts", "utf8");
  assert.doesNotMatch(startup, /schedulerService|startScheduler\s*\(/);
});
