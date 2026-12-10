import { execFileSync } from "node:child_process";

function git(args, { allowFailure = false } = {}) {
  try {
    return execFileSync("git", args, {
      cwd: process.cwd(),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch (error) {
    if (allowFailure) return "";
    const detail = error?.stderr?.toString().trim();
    throw new Error(detail || `git ${args.join(" ")} failed`);
  }
}

if (process.argv.includes("--fetch")) {
  execFileSync("git", ["fetch", "--prune", "origin", "main"], {
    cwd: process.cwd(),
    stdio: "inherit",
  });
}

const result = {
  root: git(["rev-parse", "--show-toplevel"]),
  branch: git(["branch", "--show-current"]) || "(detached HEAD)",
  head: git(["rev-parse", "HEAD"]),
  originMain: git(["rev-parse", "--verify", "origin/main"], { allowFailure: true }) || null,
  dirty: false,
  dirtyEntries: 0,
};

if (result.originMain) {
  const [behind, ahead] = git(["rev-list", "--left-right", "--count", "origin/main...HEAD"])
    .split(/\s+/)
    .map(Number);
  result.behind = behind;
  result.ahead = ahead;
}

const status = git(["status", "--short"]);
result.dirty = Boolean(status);
result.dirtyEntries = status ? status.split("\n").length : 0;
console.log(JSON.stringify(result, null, 2));

if (!result.originMain) {
  console.error("\nwarning: origin/main is unavailable; run with --fetch or fetch origin/main before relying on this result.");
  process.exitCode = 2;
}
