#!/usr/bin/env node
// PreToolUse gate: blocks edits to protected files, test-skipping, and dangerous shell commands
// before they happen. Override config edits only with FACTORY_ALLOW_CONFIG=1 (a human decision).
import { block, log, readPayload, rel } from "./lib.mjs";

const payload = await readPayload();
const tool = payload.tool_name ?? "";
const input = payload.tool_input ?? {};

const PROTECTED = [
  [/^\.env(\..*)?$/, "secrets file"],
  [/(^|\/)package-lock\.json$/, "lockfile (change it with npm install, not by hand)"],
  [/^\.git\//, "git internals"],
  [/^\.claude\/hooks\//, "factory hooks"],
  [/^\.claude\/settings\.json$/, "factory settings"],
  [/^\.github\/workflows\//, "CI workflow"],
];
const QUALITY_CONFIG = [/^tsconfig\.json$/, /^eslint\.config\.js$/, /^vitest\.config\.ts$/];
const SKIP_PATTERN = /\b(it|test|describe)\.(skip|only|todo)\s*\(|\bx(it|describe)\s*\(/;

if (["Edit", "Write", "MultiEdit"].includes(tool)) {
  const path = rel(input.file_path ?? "");

  if (path.startsWith("..")) block("guard", `Blocked: ${input.file_path} is outside the repository.`);

  for (const [pattern, why] of PROTECTED) {
    if (pattern.test(path)) block("guard", `Blocked: ${path} is a protected ${why}. Ask a human to change it.`);
  }

  if (QUALITY_CONFIG.some((p) => p.test(path)) && process.env.FACTORY_ALLOW_CONFIG !== "1") {
    block(
      "guard",
      `Blocked: ${path} defines quality gates (types, lint, coverage). Do not weaken them to pass ` +
        `checks. Fix the code instead, or ask a human to run with FACTORY_ALLOW_CONFIG=1.`,
    );
  }

  if (path.startsWith("test/")) {
    const newText = [input.content, input.new_string, ...(input.edits ?? []).map((e) => e.new_string)]
      .filter(Boolean)
      .join("\n");
    if (SKIP_PATTERN.test(newText)) {
      block("guard", `Blocked: ${path} would skip or focus tests (.skip/.only/.todo/xit). Tests must all run.`);
    }
  }
  log("guard", `allow ${tool} ${path}`);
}

if (tool === "Bash") {
  const cmd = String(input.command ?? "");
  const DANGEROUS = [
    [/--no-verify\b/, "skipping git hooks"],
    [/git\s+push\b.*(\s-f\b|--force)/, "force push"],
    [/git\s+reset\s+--hard/, "hard reset"],
    [/\brm\s+-[a-z]*r[a-z]*f|\brm\s+-[a-z]*f[a-z]*r/, "recursive force delete"],
    [/git\s+commit\b.*\s-n\b/, "skipping git hooks"],
  ];
  for (const [pattern, why] of DANGEROUS) {
    if (pattern.test(cmd)) block("guard", `Blocked shell command (${why}): ${cmd}`);
  }
}

process.exit(0);
