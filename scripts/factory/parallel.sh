#!/usr/bin/env bash
# Ship several tickets at once, each in its own git worktree with its own headless Claude Code run.
#   scripts/factory/parallel.sh TASK-002 TASK-003
# Each run gets the full factory (CLAUDE.md, agents, hooks) from its worktree, so they cannot
# step on each other or on main. Transcripts land in .factory/runs/<task>.jsonl.
set -euo pipefail
repo="$(git rev-parse --show-toplevel)"
wt_root="$(dirname "$repo")/$(basename "$repo")-worktrees"
mkdir -p "$repo/.factory/runs"
pids=()

for task in "$@"; do
  id="$(echo "$task" | tr '[:upper:]' '[:lower:]')"
  [ -d "$wt_root/$id" ] || node "$repo/scripts/factory/worktree.mjs" new "$task"
  spec="$(cd "$wt_root/$id" && ls specs/"$task"-*.md)"
  echo "[$task] starting in $wt_root/$id"
  (
    cd "$wt_root/$id"
    claude -p "/ship-ticket $spec" \
      --output-format stream-json --verbose \
      --permission-mode acceptEdits \
      > "$repo/.factory/runs/$id.jsonl" 2>&1
    echo "[$task] finished with exit $?"
  ) &
  pids+=($!)
done

status=0
for pid in "${pids[@]}"; do wait "$pid" || status=1; done
echo "All runs done. Inspect: npm run factory:trace, .factory/runs/*.jsonl, and each PR."
exit $status
