#!/usr/bin/env node
// Secret scanner used by the git pre-commit hook (--staged) and CI (--all).
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { findSecrets } from "../../.claude/hooks/secrets.mjs";

const mode = process.argv[2] ?? "--staged";
const git = (...args) => spawnSync("git", args, { encoding: "utf8" }).stdout ?? "";
const ALLOW = [/^\.claude\/hooks\/secrets\.mjs$/, /^test\/hooks\.test\.ts$/, /^package-lock\.json$/];

const files = (mode === "--all" ? git("ls-files") : git("diff", "--cached", "--name-only", "--diff-filter=ACM"))
  .split("\n")
  .filter((f) => f && !ALLOW.some((re) => re.test(f)));

const findings = [];
for (const file of files) {
  if (/^\.env(\..*)?$/.test(file) && file !== ".env.example") findings.push(`${file}: secrets file must not be committed`);
  let text;
  try {
    text = mode === "--all" ? readFileSync(file, "utf8") : git("show", `:${file}`);
  } catch {
    continue;
  }
  for (const name of findSecrets(text)) findings.push(`${file}: ${name}`);
}

if (findings.length > 0) {
  console.error(`Secret scan failed:\n  ${findings.join("\n  ")}`);
  process.exit(1);
}
console.log(`Secret scan passed (${files.length} files).`);
