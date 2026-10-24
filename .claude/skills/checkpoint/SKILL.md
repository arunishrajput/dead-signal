---
name: checkpoint
description: Safely save Dead Signal progress mid-phase: update PROGRESS.md, commit, push. Use when the user says "checkpoint", "save progress", "I need to stop", "pause here", "wrap up for now", or invokes /checkpoint. Also use it yourself when context or usage is running low partway through a phase.
---

# Checkpoint

Goal: a cold-start session (after `/clear`) can resume with **zero** guesswork. Follow `docs/SESSION_PROTOCOL.md` §8.

1. **Reach a safe point.** If the current step can be finished in a few minutes, finish it. Otherwise stop where you are; don't start anything new.
2. **Verify.** Run `pnpm check` (once Phase 0 has created it) and note the result, pass or fail, with the failing test or file names.
3. **Update PROGRESS.md:**
   - Keep the current task `[~]`. Under it, add a `resume:` note naming the exact file and function, what's done, what remains, and any gotchas.
   - Update **Status → Next action** so a cold session knows its first move.
   - Update **Active Subagents** with each brief's current step.
   - Add a Session Log entry marked `checkpoint`.
4. **Commit everything.** If the build is green, use the normal format. If it's red, use `wip(scope): <what> [PN.k]` and add "WIP commit, build red: <reason>" to PROGRESS → Known Issues. WIP commits are allowed **only** through a checkpoint.
5. **Push** (`git push`). If the push fails, say so explicitly. The work is still safe locally.
6. **Tell the user** exactly what to type next time (usually "Start the next phase") and anything they must do first, such as a manual step.
