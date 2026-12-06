#!/usr/bin/env node
// Git worktrees so several tickets (and their agents) run in parallel without touching main.
//   npm run factory:wt -- new TASK-002 [base]   create ../<repo>-worktrees/task-002 on feat/task-002-<slug>
//   npm run factory:wt -- list
//   npm run factory:wt -- remove TASK-002
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, readdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { encoding: "utf8", stdio: "inherit", shell: process.platform === "win32", ...opts });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
const repoRoot = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).stdout.trim();
const wtRoot = resolve(dirname(repoRoot), `${basename(repoRoot)}-worktrees`);
const [cmd, task, base = "origin/main"] = process.argv.slice(2);

function specFor(id) {
  const file = readdirSync(join(repoRoot, "specs")).find((f) => f.startsWith(`${id}-`) && f.endsWith(".md"));
  if (!file) {
    console.error(`No spec found for ${id} in specs/. Write one first (/new-spec).`);
    process.exit(1);
  }
  return file;
}

if (cmd === "new" && task) {
  const spec = specFor(task);
  const slug = spec.replace(/^TASK-\d+-/, "").replace(/\.md$/, "");
  const dir = join(wtRoot, task.toLowerCase());
  const branch = `feat/${task.toLowerCase()}-${slug}`;
  if (existsSync(dir)) {
    console.error(`${dir} already exists`);
    process.exit(1);
  }
  run("git", ["fetch", "origin", "--quiet"]);
  run("git", ["worktree", "add", "-b", branch, dir, base]);
  // The spec may exist only in this checkout (e.g. fresh from /new-spec). Carry it into the worktree
  // so the ticket branch commits it, instead of failing later in /ship-ticket.
  const specPath = join("specs", spec);
  if (!existsSync(join(dir, specPath))) {
    copyFileSync(join(repoRoot, specPath), join(dir, specPath));
    console.log(`Note: ${specPath} is not on ${base}; copied it into the worktree. Commit it with the ticket.`);
  }
  run("npm", ["ci", "--silent", "--no-audit", "--no-fund"], { cwd: dir });
  console.log(`\nWorktree ready:\n  dir:    ${dir}\n  branch: ${branch}\n  spec:   specs/${spec}`);
  console.log(`Run: (cd ${dir} && claude "/ship-ticket specs/${spec}")`);
} else if (cmd === "list") {
  run("git", ["worktree", "list"]);
} else if (cmd === "remove" && task) {
  run("git", ["worktree", "remove", join(wtRoot, task.toLowerCase())]);
} else {
  console.log("usage: worktree.mjs new <TASK-ID> [base] | list | remove <TASK-ID>");
  process.exit(cmd ? 1 : 0);
}
