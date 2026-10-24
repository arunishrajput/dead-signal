---
name: next-phase
description: Start or resume the current Dead Signal build phase. Use when the user says "Start the next phase", "next phase", "continue", "resume", "carry on", "pick up where you left off", or invokes /next-phase.
---

# Next Phase

Run the session protocol in `docs/SESSION_PROTOCOL.md` exactly, from §1 (Orient) to §6 (Close the phase). Do not improvise a different workflow.

Checklist:

1. **Orient.** Use the SessionStart hook output. If it's missing, run `bash scripts/claude/session-context.sh`. Then read `PROGRESS.md` in full.
2. **Recover first.** Apply the decision table in SESSION_PROTOCOL §2 *before* starting anything new: dirty tree, `[~]` tasks, active subagents, unpushed commits, red build, waiting-on-user items.
3. **Load only what this phase needs.** Read the active phase's section of `docs/BUILD_PLAN.md`, plus the docs and sections it lists under **Read first**. Don't read every doc.
4. **Task loop (§4).** For each task: mark it `[~]`, implement, verify against the Definition of Done, mark it `[x]`, make **one commit** containing the code and PROGRESS.md, then `git push`.
5. **Delegate when it pays (§5).** Write a brief, use the `task-worker` agent, and record it in PROGRESS → Active Subagents.
6. **Close the phase (§6).** Full verification, docs, session log, tag `phase-NN-done`, push with tags.
7. **End the session.** Use the message template in §12. Never start the following phase in the same session.
