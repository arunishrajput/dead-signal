# ADR-0005: Claude-only workflow: trunk, per-task commits, phase tags, briefs
- **Status:** Accepted
- **Date:** 2026-10-24 · **Phase:** planning

## Context
Claude Code is the only developer. Work happens in sessions (one phase each). The owner starts each with `/clear` and "Start the next phase". Sessions can end abruptly (rate limits, crashes, context limits), including while subagents are running. Nothing important may live only in a context window.

## Decision
- **Trunk-based:** a single `main` branch on a private GitHub repo (`arunishrajput/dead-signal`). Temporary worktree branches exist only for parallel subagents and are merged and removed promptly.
- **Per-task commits:** each task is committed together with its PROGRESS.md update, and pushed immediately. Commit subjects carry the task ID `[PN.k]`.
- **Phase tags:** `phase-NN-done` (annotated) at each phase close. These are the rollback points.
- **Live state:** `PROGRESS.md` (status, current tasks, subagents, session log). It's re-injected by a SessionStart hook on startup, resume, clear and compact.
- **Subagent briefs:** `.claude/briefs/*.md` with owned files, steps and a resume log, committed before spawning. Workers commit per step, so interrupted work is recoverable (SESSION_PROTOCOL §5.6).
- **Checkpoints:** the `/checkpoint` skill for planned stops. WIP commits are allowed only through it.

## Consequences
- ✅ At most one task's *reasoning* is lost on interruption; the code is on disk or in git.
- ✅ The owner's interface is one sentence. Any session can resume from disk.
- ✅ A clean, bisectable history with task-level granularity.
- ⚠️ Many small commits on `main`, which is acceptable for a solo AI-driven repo. CI runs per push.
- ⚠️ A broken task could land on `main`; the DoD verification before each commit plus CI mitigates it.

## Alternatives considered
- **Branch per phase + PR merge:** cleaner review boundaries, but adds resume ambiguity (which branch?) and merge overhead with no human reviewer in the loop.
- **Commit only at phase end:** an interruption would risk losing hours of work. Rejected.
