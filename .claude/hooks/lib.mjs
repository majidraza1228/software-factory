// Shared helpers for factory hooks. Hooks get a JSON payload on stdin.
// Exit 0 = allow. Exit 2 = block; stderr is fed back to Claude so it can fix the problem.
import { appendFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

export const projectDir = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();

export async function readPayload() {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function rel(filePath) {
  return relative(projectDir, resolve(projectDir, filePath)).split("\\").join("/");
}

export function log(event, detail) {
  try {
    const line = `${new Date().toISOString()} ${event} ${detail}\n`;
    appendFileSync(join(projectDir, ".claude", "factory.log"), line);
  } catch {
    // logging must never break a hook
  }
}

export function block(event, message) {
  log(event, `BLOCK ${message.split("\n")[0]}`);
  process.stderr.write(`${message}\n`);
  process.exit(2);
}
