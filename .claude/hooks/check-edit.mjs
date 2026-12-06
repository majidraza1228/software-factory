#!/usr/bin/env node
// PostToolUse gate: after every edit to a TypeScript file, lint that file and typecheck the project.
// Failures are fed straight back to Claude, so it fixes them in the same turn.
import { spawnSync } from "node:child_process";
import { block, log, projectDir, readPayload, rel } from "./lib.mjs";

const payload = await readPayload();
const path = rel(payload.tool_input?.file_path ?? "");

if (!/^(src|test)\/.*\.ts$/.test(path) && path !== "vitest.config.ts") process.exit(0);

const run = (cmd, args) =>
  spawnSync(cmd, args, { cwd: projectDir, encoding: "utf8", shell: process.platform === "win32" });

const problems = [];
const lint = run("npx", ["--no-install", "eslint", "--max-warnings=0", path]);
if (lint.status !== 0) problems.push(`ESLint failed for ${path}:\n${lint.stdout}${lint.stderr}`);

const tsc = run("npx", ["--no-install", "tsc", "--noEmit", "--pretty", "false"]);
if (tsc.status !== 0) problems.push(`TypeScript errors:\n${tsc.stdout}${tsc.stderr}`);

if (problems.length > 0) {
  block("check-edit", `Verification failed after editing ${path}. Fix before continuing.\n\n${problems.join("\n\n").slice(0, 6000)}`, { path });
}
log("check-edit", "pass", { path });
process.exit(0);
