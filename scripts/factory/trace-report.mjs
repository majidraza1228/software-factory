#!/usr/bin/env node
// Summarise factory traces for human review: `npm run factory:trace [session-id]`.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = join(process.cwd(), ".factory", "traces");
if (!existsSync(root)) {
  console.log("No traces yet. They appear in .factory/traces/ once Claude Code runs with the factory hooks.");
  process.exit(0);
}
const files = readdirSync(root)
  .flatMap((day) => readdirSync(join(root, day)).map((f) => join(root, day, f)))
  .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
const wanted = process.argv[2];
const file = wanted ? files.find((f) => f.includes(wanted)) : files[0];
if (!file) {
  console.error(`No trace found for ${wanted}`);
  process.exit(1);
}

const entries = readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l));
const count = (pred) => entries.filter(pred).length;
const tools = {};
for (const e of entries.filter((e) => e.hook === "trace" && e.tool)) tools[e.tool] = (tools[e.tool] ?? 0) + 1;

console.log(`Trace: ${file}`);
console.log(`Window: ${entries[0]?.ts} -> ${entries.at(-1)?.ts}`);
console.log(`Tool calls: ${Object.entries(tools).map(([t, n]) => `${t}=${n}`).join(", ") || "none"}`);
console.log(`Sub-agents finished: ${entries.filter((e) => e.event === "SubagentStop").map((e) => e.agent ?? "?").join(", ") || "none"}`);
const edited = entries.filter((e) => e.hook === "trace" && e.event === "PostToolUse" && ["Edit", "Write", "MultiEdit"].includes(e.tool) && e.path);
console.log(`Files edited: ${[...new Set(edited.map((e) => e.path))].join(", ") || "none"}`);
const attempted = entries.filter((e) => e.hook === "guard" && e.decision === "block" && e.path);
if (attempted.length > 0) console.log(`Edits blocked before writing: ${[...new Set(attempted.map((e) => e.path))].join(", ")}`);
console.log(`Guard blocks: ${count((e) => e.hook === "guard" && e.decision === "block")}`);
for (const e of entries.filter((e) => e.decision === "block")) console.log(`  - [${e.hook}] ${e.reason}`);
console.log(`Edit checks: ${count((e) => e.hook === "check-edit" && e.decision === "pass")} pass, ${count((e) => e.hook === "check-edit" && e.decision === "block")} fail`);
const verifies = entries.filter((e) => e.hook === "verify-on-stop" && e.decision !== "skip");
console.log(`Verify gate: ${verifies.map((e) => `${e.decision} (${e.log ?? ""})`).join("; ") || "not run"}`);
