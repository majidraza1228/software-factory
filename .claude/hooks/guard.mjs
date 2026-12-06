#!/usr/bin/env node
// PreToolUse gate: blocks edits to protected files, secret leaks, test-skipping, and dangerous or
// secret-reading shell commands before they run. Config edits need FACTORY_ALLOW_CONFIG=1 (a human).
import { block, log, readPayload, rel } from "./lib.mjs";
import { findSecrets } from "./secrets.mjs";

const payload = await readPayload();
const tool = payload.tool_name ?? "";
const input = payload.tool_input ?? {};

const PROTECTED = [
  [/^\.env(\..*)?$/, "secrets file"],
  [/(^|\/)package-lock\.json$/, "lockfile (change it with npm install, not by hand)"],
  [/^\.git\//, "git internals"],
  [/^\.githooks\//, "git hooks"],
  [/^\.claude\/hooks\//, "factory hooks"],
  [/^\.claude\/settings\.json$/, "factory settings"],
  [/^\.github\/workflows\//, "CI workflow"],
  [/^scripts\/factory\//, "factory scripts"],
];
const QUALITY_CONFIG = [/^tsconfig\.json$/, /^eslint\.config\.js$/, /^vitest\.config\.ts$/];
const SKIP_PATTERN = /\b(it|test|describe)\.(skip|only|todo)\s*\(|\bx(it|describe)\s*\(/;

if (["Edit", "Write", "MultiEdit"].includes(tool)) {
  const path = rel(input.file_path ?? "");
  const newText = [input.content, input.new_string, ...(input.edits ?? []).map((e) => e.new_string)]
    .filter(Boolean)
    .join("\n");

  if (path.startsWith("..")) block("guard", `Blocked: ${input.file_path} is outside the repository.`, { tool, path });

  for (const [pattern, why] of PROTECTED) {
    if (pattern.test(path)) block("guard", `Blocked: ${path} is a protected ${why}. Ask a human to change it.`, { tool, path });
  }

  if (QUALITY_CONFIG.some((p) => p.test(path)) && process.env.FACTORY_ALLOW_CONFIG !== "1") {
    block(
      "guard",
      `Blocked: ${path} defines quality gates (types, lint, coverage). Do not weaken them to pass ` +
        `checks. Fix the code instead, or ask a human to run with FACTORY_ALLOW_CONFIG=1.`,
      { tool, path },
    );
  }

  const secrets = findSecrets(newText);
  if (secrets.length > 0) {
    block(
      "guard",
      `Blocked: this edit to ${path} contains what looks like a secret (${secrets.join(", ")}). ` +
        `Read it from an environment variable instead and document it in .env.example.`,
      { tool, path, secrets },
    );
  }

  if (path.startsWith("test/") && SKIP_PATTERN.test(newText)) {
    block("guard", `Blocked: ${path} would skip or focus tests (.skip/.only/.todo/xit). Tests must all run.`, { tool, path });
  }
  log("guard", "allow", { tool, path });
}

if (tool === "Bash") {
  const cmd = String(input.command ?? "");
  const DANGEROUS = [
    [/--no-verify\b/, "skipping git hooks"],
    [/git\s+commit\b.*\s-n\b/, "skipping git hooks"],
    [/git\s+push\b.*(\s-f\b|--force)/, "force push"],
    [/git\s+push\b.*\b(origin\s+)?main\b/, "pushing directly to main"],
    [/git\s+reset\s+--hard/, "hard reset"],
    [/\brm\s+-[a-z]*r[a-z]*f|\brm\s+-[a-z]*f[a-z]*r/, "recursive force delete"],
    [/core\.hooksPath/, "changing git hook configuration"],
    [/(\bcat|\bless|\bmore|\bhead|\btail|\bsource|\bgrep|\bcp|\bscp)\b[^|;&]*\.env\b(?!\.example)/, "reading a secrets file"],
    [/^\s*(printenv|env)\s*($|\|)/, "dumping environment variables"],
    [/curl\b.*(-d|--data[a-z-]*|-F|--form)\s+@/, "uploading a local file"],
  ];
  for (const [pattern, why] of DANGEROUS) {
    if (pattern.test(cmd)) block("guard", `Blocked shell command (${why}): ${cmd}`, { tool, cmd });
  }
  const secrets = findSecrets(cmd);
  if (secrets.length > 0) block("guard", `Blocked: the command contains a secret (${secrets.join(", ")}).`, { tool });
  log("guard", "allow", { tool, cmd: cmd.slice(0, 200) });
}

process.exit(0);
