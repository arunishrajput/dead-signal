#!/usr/bin/env bash
# Prints a compact project-state summary for Claude Code.
# Runs from the SessionStart hook (startup | resume | clear | compact) and can be run by hand.
# Must never fail or hang: it works before `git init` and always exits 0.

set -u
ROOT="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
cd "$ROOT" 2>/dev/null || exit 0

section() { awk -v h="$1" '$0 ~ "^## "h {f=1; next} /^## / {if (f) exit} f' PROGRESS.md 2>/dev/null; }

echo "=== DEAD SIGNAL · session context · $(date '+%Y-%m-%d %H:%M') ==="

if [ -f PROGRESS.md ]; then
  echo "--- PROGRESS.md › Status ---"
  section "Status" | sed '/^[[:space:]]*$/d'

  echo "--- PROGRESS.md › open tasks in current phase ---"
  open_tasks=$(section "Current Phase" | grep -E '^[[:space:]]*- \[( |~|!)\]' | head -25)
  if [ -n "$open_tasks" ]; then echo "$open_tasks"; else echo "(none listed)"; fi

  echo "--- PROGRESS.md › Active Subagents ---"
  agents=$(section "Active Subagents" | grep '^|' | grep -vE '^\|[[:space:]]*(Brief|-{3,}|—)[[:space:]]*\|')
  if [ -n "$agents" ]; then echo "$agents"; else echo "(none)"; fi
else
  echo "!! PROGRESS.md is missing. Recreate it from docs/BUILD_PLAN.md before doing anything else."
fi

open_briefs=$(grep -lE '^status:[[:space:]]*(pending|in_progress|blocked)' .claude/briefs/*.md 2>/dev/null | grep -v '_TEMPLATE')
if [ -n "$open_briefs" ]; then
  echo "--- Unfinished subagent briefs (main tree copy) ---"
  echo "$open_briefs"
fi

if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "--- git ---"
  git status -sb 2>/dev/null | head -30
  echo "recent commits:"
  git log --oneline -5 2>/dev/null || echo "(no commits yet)"
  last_tag=$(git describe --tags --abbrev=0 2>/dev/null)
  [ -n "$last_tag" ] && echo "last tag: $last_tag"
  if git rev-parse --abbrev-ref --symbolic-full-name '@{u}' >/dev/null 2>&1; then
    ahead=$(git rev-list --count '@{u}..HEAD' 2>/dev/null)
    [ "${ahead:-0}" -gt 0 ] && echo "!! $ahead commit(s) not pushed. Push them before starting new work."
  fi
  worktrees=$(git worktree list 2>/dev/null | tail -n +2)
  if [ -n "$worktrees" ]; then
    echo "--- extra worktrees (likely parallel subagents) ---"
    echo "$worktrees"
  fi
  stashes=$(git stash list 2>/dev/null | head -5)
  [ -n "$stashes" ] && { echo "--- stashes ---"; echo "$stashes"; }
  if [ -f .git/index.lock ]; then
    echo "!! .git/index.lock exists. If no git process is running (pgrep -x git), it is stale: remove it."
  fi
else
  echo "--- git: not a repository yet (Phase 0 task P0.2 initializes it) ---"
fi

echo "=== Protocol: docs/SESSION_PROTOCOL.md · Trigger: \"Start the next phase\" ==="
exit 0
