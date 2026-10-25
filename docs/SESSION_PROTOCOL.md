# Session Protocol

How every Claude Code session on Dead Signal starts, resumes, works, delegates, recovers and ends.
The owner's whole workflow is: **`/clear`, then "Start the next phase"**. Everything below exists so that one line is enough, even after a crash, a rate limit, or a subagent that died halfway.

## 0. Principles
1. **State lives on disk, not in context.** `PROGRESS.md`, git history and briefs are the source of truth. Assume your context can vanish at any moment.
2. **Small, verified, committed steps.** Each task ends with a commit and a push, so an interruption can lose at most one task's reasoning. The files themselves stay on disk.
3. **Recover before you build.** A session never starts new work while old work is in an unknown state.
4. **Never guess past a blocker.** Ask the owner, document it, and work on something else.
5. **One phase per session.** Stopping early is fine with a checkpoint. Running into the next phase is not.

---

## 1. Orient (every session, always)
1. Read the SessionStart hook output. It contains the PROGRESS Status, open tasks, active subagents, git status, unpushed commits, worktrees, stashes and a stale-lock warning. If it's absent, run `bash scripts/claude/session-context.sh`.
2. Read **all** of `PROGRESS.md`.
3. Run `git status --porcelain` and `git log --oneline -10` if the hook output looks stale or truncated.
4. Decide which case of §2 applies. Say it in one line to the user, e.g. "Resuming Phase 4 at P4.5; the working tree has partial terrain LOD work."

## 2. Recover: decision table
Work through the rows **top to bottom**. Resolve each matching row before moving on.

| # | Condition | Action |
|---|---|---|
| R1 | `PROGRESS.md` missing or corrupted | Rebuild it from `docs/BUILD_PLAN.md` + `git log` + tags. Commit `chore(progress): rebuild progress file`. |
| R2 | `.git/index.lock` exists | `pgrep -x git`. If nothing is running, the lock is stale: `rm .git/index.lock`. If git is running, wait. |
| R3 | Not a git repo (before Phase 0) | Go straight to Phase 0 (§3). |
| R4 | Waiting on user items listed | Check each one is now done (file exists, command succeeds, tool installed). If done: clear it and unblock the tasks. If not: remind the owner in your **first** message with the exact steps, then continue on unblocked work. |
| R5 | Unpushed commits | `git push` (use `git pull --rebase` first if the remote moved). If the push keeps failing, report it and continue locally. |
| R6 | Unfinished briefs or extra worktrees | Subagent recovery, §5.6. |
| R7 | Dirty working tree | It's the interrupted `[~]` task (or a checkpoint). `git diff` / `git status`, read the task's `resume:` note, compare with the acceptance criteria, then **continue it**. Discard (`git stash push -m "abandoned <task>"`) only if the diff is clearly broken *and* redoing it is cheaper. Never `reset --hard`. |
| R8 | A task is `[~]` but the tree is clean | Either the work was committed (check `git log` for `[PN.k]`, then mark it `[x]`) or it never started (restart it). |
| R9 | `pnpm check` fails (Phase ≥ 0 complete) | Fix it before new work. If the cause is a WIP checkpoint, finish that task first. |
| R10 | CI red on the last push (`gh run list -L 3`) | Investigate (`gh run view --log-failed`) and fix as the first task of the session. |
| R11 | Phase `in_progress`, all clean | Resume at the first task not marked `[x]`. |
| R12 | Phase `complete`, all clean | Start the next phase (§3). |
| R13 | Phase `blocked` | Only a Waiting-on-user item can block a phase. Handle it via R4. If it's still blocked, do any unblocked tasks; if none are left, stop and explain. |

Two ways to resume after an interruption, and both are safe:
- **`claude --continue`** (or `/resume`) reopens the *same* conversation. It's the cheapest option and keeps the reasoning. The `resume` hook re-injects state either way.
- A **fresh session** (`/clear`, then "Start the next phase") uses this protocol to rebuild context from disk.

## 3. Start a phase
1. Read the phase section of `docs/BUILD_PLAN.md`: Goal, Depends on, **Read first**, Tasks, Exit demo, Docs to update.
2. Read the **Read first** docs and sections, and the existing source files you'll touch. Nothing more.
3. Check dependencies are met: prior phase tags exist and the expected modules are present. If something from an earlier phase is missing or broken, add a `P<N>.0 fix: …` task at the top.
4. Copy the tasks into PROGRESS → Current Phase, keeping their IDs. You may **split** a task (P4.5a, P4.5b) or **add** tasks; note why. Don't silently drop tasks: mark them `[-]` with a reason.
5. Plan delegation (§5) for tasks that are large or parallelizable. Note the plan in PROGRESS.
6. Set Status: phase `in_progress`, Current task = first task, Next action. Update Phase Overview.
7. Commit `chore(progress): start phase N, <name>` and push.

## 4. Task loop (the checkpoint heartbeat)
For each task, in order unless dependencies allow otherwise:
1. **Mark** it `[~]` in PROGRESS and set Current task. No commit is needed for this edit alone.
2. **Implement** it, following CONVENTIONS and the ARCHITECTURE rules. Keep the change focused on the task.
3. **Verify** against the Definition of Done in `CLAUDE.md`:
   - `pnpm check` (in Phase 0, whatever exists yet).
   - Runtime check for anything visible or behavioural: start `pnpm dev` in the background, then use **Playwright MCP** to navigate to `http://localhost:5173/?debug&<flags>`, take a screenshot, read the console, and run `window.__DS__` queries. Test `?renderer=webgl` as well when rendering changed.
   - For performance-sensitive work, read `__DS__.perf()` and compare it with PRD §6 budgets.
4. **Record**: mark `[x]` with a one-line result (e.g. `[x] P4.5 terrain LOD: 3 levels, skirts, no seams at tier High; 0.6 ms/chunk build`). Update Next action.
5. **Commit** the code and PROGRESS.md together: `type(scope): subject [PN.k]`. The commit body holds the key decisions and the verification commands you ran.
6. **Push**: `git push`.
7. Every ~3 tasks, or after any long task, check your context use. If it's getting heavy, do §8.

When verification fails and you can't fix it within the task's scope: mark the task `[!]` or add a follow-up task, record it under Known Issues, and commit what's correct. Never mark a task `[x]` that doesn't meet its acceptance criteria.

## 5. Subagents
### 5.1 When to delegate
- A task touches many files or needs long exploration or research (a TSL API investigation, asset sourcing, a big content pass).
- Work that is **separable**: a clear file ownership boundary and a contract defined up front.
- Independent work that can run in **parallel** (e.g. ambience content vs a footstep material system).
- Don't delegate small edits, cross-cutting refactors, or anything that changes shared contracts. The orchestrator does those.

### 5.2 Brief (always before spawning)
1. Copy `.claude/briefs/_TEMPLATE.md` to `.claude/briefs/PNN-Tk-slug.md` (e.g. `P05-T3-trees.md`).
2. Fill in: goal, Read first, **Files owned** (exhaustive, no overlap with other active briefs), contracts as exact TS signatures, small steps, acceptance criteria, verification commands, out of scope.
3. The orchestrator first makes any **shared** prerequisite changes itself (types, events, store fields, dependencies) and commits them, so workers never need to touch shared files.
4. Commit the brief: `chore(brief): P5.3 trees [P5.3]`. Push before parallel spawns too, for safety; worktrees branch from local HEAD per `.claude/settings.json`.
5. Add a row to PROGRESS → Active Subagents (brief, task, mode, branch, status) and commit it with the brief.

### 5.3 Sequential mode (default)
- Spawn with `subagent_type: "task-worker"`, **no isolation**, prompt: `Brief: .claude/briefs/P05-T3-trees.md. Read it first and follow it exactly. If steps are already checked, verify them and resume from the first unchecked step.`
- The worker commits per step in the main tree. The orchestrator waits; it doesn't edit files during the run.
- Afterwards: review the diff (`git log --stat`, read the key files), run `pnpm check` and the runtime check, then update PROGRESS (task `[x]`, subagent row status `done`), commit, push.

### 5.4 Parallel mode (≤ 3 at once)
- Only for briefs with **disjoint** Files owned and no dependency changes.
- Spawn each with `isolation: "worktree"` in a single message. Each worker commits on its own worktree branch.
- Record each branch in the brief frontmatter (`branch:`) and in the PROGRESS row as soon as it's known.
- On completion, for each branch: `git merge --no-ff <branch>`, resolve conflicts (there should be none if ownership was disjoint), run `pnpm check`, then `git worktree remove <path>` and `git branch -d <branch>`. Commit the PROGRESS update and push.

### 5.5 Reviewing subagent output
Treat it like a PR from a capable but context-poor colleague. Check it against the brief's acceptance criteria and the ARCHITECTURE rules. For big or risky diffs you may run an `agent-skills:code-reviewer` subagent. Fix small issues yourself; send large ones back to a new worker with a revised brief.

### 5.6 Subagent recovery (after an interruption)
For each brief with `status` pending, in_progress or blocked, or each extra worktree:
1. **Find its real progress.**
   - Sequential: the brief's checked steps and Resume Log in the main tree, plus `git log --oneline --grep "[PN.k/"`.
   - Parallel: `git worktree list`, then `git -C <worktree> log --oneline main..HEAD`, `git -C <worktree> status`, and the brief **as it exists on that branch**: `git show <branch>:.claude/briefs/<file>`.
2. **Salvage committed work.** Parallel: if the branch's commits pass `pnpm check` in the worktree, merge them into main. If the worktree has uncommitted changes, commit them there as `wip(...)`, assess them, then merge or discard.
3. **Re-dispatch only what remains.** Update the brief in main (copy the checked steps and Resume Log over from the branch), commit, and spawn a **new** task-worker (usually sequential now) with the same prompt. It resumes from the first unchecked step.
4. If the brief is obsolete, set `status: abandoned` with a reason and fold the remainder into normal tasks.
5. Clean up dead worktrees and branches once they're merged. Update the PROGRESS rows. Commit and push.

## 6. Close a phase
1. Every task is `[x]` or `[-]` with a reason. The Exit demo works.
2. Full verification: `pnpm check`, `pnpm test:e2e`, `pnpm build`, a runtime pass with Playwright MCP over the exit demo on both renderers (screenshots and console), and perf numbers for perf-relevant phases: from P4 on, `pnpm test:perf` (the perf route, Dev only, with nothing else running) at every close that touched rendering, streaming or per-frame systems.
3. Update every doc listed under **Docs to update**, plus anything else whose contracts changed (ARCHITECTURE sections, CLAUDE.md commands, MANUAL_SETUP). Write ADRs for significant decisions.
4. PROGRESS: Phase Overview row → `complete` + tag. Status → next phase `not_started`, with a Next action pointing to its first task. Clear Current Phase down to a summary line (the detail lives in the git history). Clear Decisions This Phase after moving durable ones into ADRs. Add a **Session Log** entry (what shipped, verification results, perf numbers, follow-ups, where the next session starts).
5. Commit `chore(progress): complete phase N, <name>`, then `git tag -a phase-NN-done -m "Phase N: <name>"` (two-digit NN), then `git push --follow-tags`.
6. Confirm CI is green (`gh run watch` or `gh run list -L 1`). If it's red, fix it now.
7. Send the end-of-session message (§12). **Stop.** Don't begin the next phase.

## 7. Blocked tasks and manual steps
1. If a task needs the owner (create an account, download files that need a login, approve a purchase, install something needing sudo, make a creative decision), write a section in `docs/MANUAL_SETUP.md` using that file's template: numbered, click-by-click steps, what to expect, and how Claude will verify it.
2. Add it to PROGRESS → Status → Waiting on user, and mark the task `[!]`.
3. Commit and push, then continue with tasks that don't depend on it.
4. Put the request at the **top** of your next message to the user, then the summary.
5. Next session, R4 checks it.
6. Decisions that only need a quick answer: use the AskUserQuestion tool during the session, with a recommended option first.

## 8. Checkpoint and context budget
- Use `/checkpoint` (skill) when the owner wants to stop, or when your context or usage is getting heavy partway through a phase.
- Before auto-compaction can bite: keep PROGRESS current after **every** task. The SessionStart hook re-injects state after compaction.
- A checkpoint commit with a red build uses `wip(scope): … [PN.k]` and is logged under Known Issues. The next session's R7 and R9 finish it.
- If a phase clearly won't fit one session, finish a coherent subset, checkpoint, and write `Phase N continues: next task PN.k` in Status. Resuming in a new session is normal and safe.

## 9. Git rules
- Trunk: `main`. Only worktree branches exist besides it, and only temporarily.
- Commit format: `type(scope): imperative subject [PN.k]`. Types: feat, fix, refactor, perf, test, docs, chore, build, ci, wip. Scope is the module (`player`, `terrain`, `audio`, `ai`, `progress`, …). Subagent steps use `[PN.k/sM]`.
- One task, one commit (subagents commit once per step). Stage files explicitly; review `git diff --cached` before committing.
- Tags: `phase-NN-done` (annotated). Release: `v1.0.0`.
- Forbidden: force-push, `reset --hard`, rebasing or amending pushed commits, `git clean -f`, committing secrets, `.env*`, `assets-src/`, `node_modules/`, or big binaries outside `public/assets/` (see ASSETS.md budgets).
- Commit attribution or session trailers follow Claude Code's harness settings. Don't add or remove them by hand.

## 10. Scope changes and owner requests
- Owner asks for something mid-phase: do it if it's small. Add it as a task (`PN.x`) and commit like any task. If it's large, add it to BUILD_PLAN as a task in the right phase, or as a new phase, and confirm with the owner.
- Architecture-changing decisions: write an ADR, update ARCHITECTURE.md and, if needed, CLAUDE.md rules.
- A phase's assumptions turn out wrong (e.g. a library can't do X): stop the affected task, write a short spike result to PROGRESS, propose options to the owner with a recommendation, and record the outcome as an ADR.

## 11. Failure playbook
| Situation | Do this |
|---|---|
| `pnpm install` fails | Read the error. Check the Node version against `.nvmrc`, delete `node_modules` only (keep the lockfile), and retry `pnpm install --frozen-lockfile`. Don't upgrade versions casually. If a dependency must change, write an ADR or a note. |
| Push rejected (non-fast-forward) | `git pull --rebase`, resolve, re-run checks, push. Never force. |
| Merge conflict from a worktree | Resolve by keeping both sides' intent. If ownership overlapped, record a lesson in the brief and in Known Issues. |
| E2E flaky | Re-run once. If it's still flaky, fix the test (wait on `__DS__.ready` or explicit state, not timeouts). Never just delete the test. |
| WebGPU unavailable in the test browser | Use the `?renderer=webgl` project in Playwright. Verify WebGPU on headed Chrome locally via Playwright MCP. Note which renderer was verified. |
| Dev server port busy | Kill only your own previous dev-server background task. Otherwise use `--port 5174`. |
| A library API differs from the docs or your memory | Check the installed version's types (`node_modules/<pkg>/…d.ts`) and changelog. Write down what you found in PROGRESS or code comments. |
| A subagent returns failing work | Don't merge it. Re-brief with what went wrong, or do it yourself. |
| Rate limit or session dies | Nothing to do now. The next session follows §1–§2. (The owner may enable `autoContinueAtUsageLimit`; see MANUAL_SETUP.) |

## 12. End-of-session message template
```
✅ Phase N, <name>: COMPLETE (tag phase-NN-done, pushed, CI green)
What shipped: <3–6 bullets>
Verified: pnpm check ✔ · e2e ✔ · build ✔ · runtime WebGPU ✔ / WebGL ✔ · perf <numbers>
Known issues / follow-ups: <bullets or "none">
⚠️ Needs you: <manual steps with a link to the MANUAL_SETUP section, or "nothing">
👉 Next: run /clear, then say "Start the next phase" (Phase N+1, <name>)
```
For a checkpoint or partial session, replace the first line with `⏸ Phase N, <name>: paused at PN.k (<reason>)` and say exactly where the work will resume.
