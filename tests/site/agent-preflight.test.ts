import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const script = fileURLToPath(new URL("../../scripts/agent-preflight.mjs", import.meta.url));

function git(cwd: string, ...args: string[]) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();
}

test("agent preflight reports the actual worktree, base distance, and dirty state", async () => {
  const root = await mkdtemp(join(tmpdir(), "pptv-agent-preflight-"));
  const remote = join(root, "remote.git");
  const checkout = join(root, "checkout");
  try {
    git(root, "init", "--bare", remote);
    git(root, "clone", remote, checkout);
    git(checkout, "config", "user.name", "PPTV Test");
    git(checkout, "config", "user.email", "pptv-test@example.test");
    git(checkout, "checkout", "-b", "main");
    await writeFile(join(checkout, "README.md"), "base\n");
    git(checkout, "add", "README.md");
    git(checkout, "commit", "-m", "base");
    git(checkout, "push", "-u", "origin", "main");
    git(checkout, "checkout", "-b", "feature");
    await writeFile(join(checkout, "draft.txt"), "uncommitted\n");

    const result = spawnSync(process.execPath, [script], { cwd: checkout, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    const status = JSON.parse(result.stdout);
    assert.equal(status.root, checkout);
    assert.equal(status.branch, "feature");
    assert.equal(status.originMain, git(checkout, "rev-parse", "origin/main"));
    assert.equal(status.ahead, 0);
    assert.equal(status.behind, 0);
    assert.equal(status.dirty, true);
    assert.equal(status.dirtyEntries, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
