// Shared helpers for factory hooks. Hooks get a JSON payload on stdin.
// Exit 0 = allow. Exit 2 = block; stderr is fed back to Claude so it can fix the problem.
// Every decision is appended to .factory/traces/<date>/<session>.jsonl for human inspection.
import { appendFileSync, mkdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";

export const projectDir = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
let sessionId = "manual";

export async function readPayload() {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;
  try {
    const payload = raw ? JSON.parse(raw) : {};
    if (payload.session_id) sessionId = payload.session_id;
    return payload;
  } catch {
    return {};
  }
}

export function rel(filePath) {
  return relative(projectDir, resolve(projectDir, filePath)).split("\\").join("/");
}

export function log(hook, decision, detail = {}) {
  try {
    const day = new Date().toISOString().slice(0, 10);
    const dir = join(projectDir, ".factory", "traces", day);
    mkdirSync(dir, { recursive: true });
    const entry = { ts: new Date().toISOString(), session: sessionId, hook, decision, ...detail };
    appendFileSync(join(dir, `${sessionId}.jsonl`), `${JSON.stringify(entry)}\n`);
  } catch {
    // tracing must never break a hook
  }
}

export function block(hook, message, detail = {}) {
  log(hook, "block", { reason: message.split("\n")[0], ...detail });
  process.stderr.write(`${message}\n`);
  process.exit(2);
}
