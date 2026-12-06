#!/usr/bin/env node
// SessionStart: print live project state. Stdout is added to Claude's context, so every session
// starts knowing the branch, uncommitted work, and which specs are in flight.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { projectDir } from "./lib.mjs";

const git = (...args) => spawnSync("git", args, { cwd: projectDir, encoding: "utf8" }).stdout.trim();
const specsDir = join(projectDir, "specs");
const specs = readdirSync(specsDir)
  .filter((f) => /^TASK-\d+.*\.md$/.test(f))
  .map((f) => {
    const text = readFileSync(join(specsDir, f), "utf8");
    const status = /^status:\s*(\S+)/m.exec(text)?.[1] ?? "unknown";
    return `- ${f}: ${status}`;
  });

console.log(
  [
    "## Factory state (from SessionStart hook)",
    `Branch: ${git("branch", "--show-current") || "(detached)"}`,
    `Uncommitted changes: ${git("status", "--porcelain").split("\n").filter(Boolean).length}`,
    "Specs:",
    ...specs,
    `Worktrees: ${git("worktree", "list").split("\n").filter(Boolean).length}`,
    "Reminder: no spec, no code. /ship-ticket <spec> for one ticket, /parallel-tickets for several.",
  ].join("\n"),
);
