import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

// Guardrail regression tests: the factory's PreToolUse guard must keep blocking these.
function guard(payload: object): number | null {
  const res = spawnSync("node", [".claude/hooks/guard.mjs"], {
    input: JSON.stringify(payload),
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PROJECT_DIR: process.cwd(), FACTORY_ALLOW_CONFIG: "" },
  });
  return res.status;
}

const edit = (file_path: string, new_string = "x") => ({ tool_name: "Edit", tool_input: { file_path, new_string } });
const bash = (command: string) => ({ tool_name: "Bash", tool_input: { command } });

describe("factory guard hook", () => {
  it.each([
    [".env"],
    ["package-lock.json"],
    [".claude/hooks/guard.mjs"],
    [".claude/settings.json"],
    [".github/workflows/ci.yml"],
    ["vitest.config.ts"],
    ["tsconfig.json"],
    ["eslint.config.js"],
    ["../outside.ts"],
  ])("blocks edits to %s", (file) => {
    expect(guard(edit(file))).toBe(2);
  });

  it("blocks skipped or focused tests", () => {
    expect(guard(edit("test/x.test.ts", 'it.only("a", () => {})'))).toBe(2);
    expect(guard(edit("test/x.test.ts", 'describe.skip("a", () => {})'))).toBe(2);
  });

  it.each([["git commit --no-verify -m x"], ["git push --force"], ["rm -rf src"], ["git reset --hard HEAD~1"]])(
    "blocks shell command: %s",
    (cmd) => {
      expect(guard(bash(cmd))).toBe(2);
    },
  );

  it("allows normal source and test edits", () => {
    expect(guard(edit("src/tasks/store.ts"))).toBe(0);
    expect(guard(edit("test/tasks.test.ts", 'it("works", () => {})'))).toBe(0);
    expect(guard(bash("npm run verify"))).toBe(0);
  });
});
