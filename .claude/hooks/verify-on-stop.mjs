#!/usr/bin/env node
// Stop gate: Claude may not end its turn with code changes unless the full `npm run verify`
// (lint + typecheck + tests + coverage thresholds) passes. Same command CI runs.
import { spawnSync } from "node:child_process";
import { block, log, projectDir, readPayload } from "./lib.mjs";

const payload = await readPayload();

// Avoid an infinite loop: if Claude is already continuing because of this hook, let it stop.
if (payload.stop_hook_active) {
  log("verify-on-stop", "skip (stop_hook_active)");
  process.exit(0);
}

const status = spawnSync("git", ["status", "--porcelain", "--", "src", "test", "package.json"], {
  cwd: projectDir,
  encoding: "utf8",
});
const committedAhead = spawnSync("git", ["diff", "--name-only", "main...HEAD", "--", "src", "test"], {
  cwd: projectDir,
  encoding: "utf8",
});
if (!status.stdout.trim() && !committedAhead.stdout.trim()) process.exit(0);

const verify = spawnSync("npm", ["run", "verify", "--silent"], {
  cwd: projectDir,
  encoding: "utf8",
  shell: process.platform === "win32",
});
if (verify.status !== 0) {
  const output = `${verify.stdout}\n${verify.stderr}`.trim().split("\n").slice(-60).join("\n");
  block("verify-on-stop", `npm run verify failed. You cannot finish until it passes.\n\n${output}`);
}
log("verify-on-stop", "pass");
process.exit(0);
