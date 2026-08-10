---
name: ralph-monitor
description: Start the Ralph Wiggum loop (scripts/ralph.sh) in a detached tmux session and monitor it by polling every 30 seconds until the session ends or something goes wrong.
---

# ralph-monitor

Launches `scripts/ralph.sh` in a detached tmux session named `ralph` and
monitors it from the main Claude Code conversation. The user can attach live
with `tmux attach -t ralph` (detach with `Ctrl-b d`) at any time.

## How to run it

### 1. Pre-flight

Before starting, verify:

- Git working tree is clean (`git diff --quiet && git diff --cached --quiet`).
  Ralph itself checks this, but bail early with a clear message if dirty.
- No stale `ralph` tmux session exists: `tmux has-session -t ralph 2>/dev/null`.
  If one does, ask the user before killing it — it may be a prior run they want
  to inspect.
- `scripts/ralph.sh` exists and is executable.

Capture the starting state so you can summarize progress at the end:

```bash
tk ready 2>/dev/null | wc -l | tr -d ' '  # ready count before
tk closed 2>/dev/null | head -n1           # last closed ticket before
```

### 2. Launch detached

```bash
rm -f /tmp/ralph.log /tmp/ralph.exit
tmux new-session -d -s ralph \
  "bash -lc 'cd $(pwd) && scripts/ralph.sh 2>&1 | tee /tmp/ralph.log; echo RALPH_EXIT=\$? > /tmp/ralph.exit'"
```

Confirm it started: `tmux has-session -t ralph`.

### 3. Poll loop

Poll every **30 seconds** with a single Bash call per iteration. Do NOT spawn a
subagent — this is foreground monitoring from the main conversation.

Each poll:

```bash
sleep 30
if ! tmux has-session -t ralph 2>/dev/null; then
  echo "SESSION_GONE"
fi
tmux capture-pane -t ralph -p -S -40 2>/dev/null | tail -n 20
```

Between polls, emit **one short line** summarizing state — e.g.
`poll 3: iteration 2/20 — cli-sgyf` or `poll 5: still on cli-0euv, 3 tests passing`.
Pull the current ticket from the most recent `=== ralph: iteration N/M — CLI-ID ===`
banner in the captured output.

Do not narrate every poll in detail. Silent progress is fine; call out only:

- Ticket transitions (a new `=== ralph: iteration ===` banner appeared)
- Any `BLOCKED:` line in output
- Any `ralph: ...` error line (halting messages)
- Session disappearance

### 4. Termination conditions

Exit the poll loop when any of:

- `tmux has-session -t ralph` returns non-zero (session ended — normal path)
- Captured output contains `ralph: ... Halting` (explicit halt)
- Captured output contains `BLOCKED:` (agent bailed on a ticket)
- User interrupts

Do NOT kill the session yourself unless the user asks. If ralph is still
running and the user wants to stop it: `tmux send-keys -t ralph C-c` then
`tmux kill-session -t ralph`.

### 5. Final report

Once the session is gone, read `/tmp/ralph.exit`:

```bash
cat /tmp/ralph.exit 2>/dev/null || echo "RALPH_EXIT=?"
```

Map the exit code per `scripts/ralph.sh`:

| Code | Meaning                                                     |
| ---- | ----------------------------------------------------------- |
| 0    | Queue empty — all ready tickets closed                      |
| 1    | Pre-flight failure (missing tool or dirty tree at start)    |
| 2    | Agent halted: non-zero exit or made no progress on a ticket |
| 3    | Agent left uncommitted changes after closing a ticket       |
| 4    | Hit max-iterations cap                                      |

Then summarize in 2–4 lines:

- How many iterations ran, how many tickets closed this run
  (diff `tk closed` before/after, or count commits since start)
- Which ticket it stopped on (if non-zero exit)
- What the user should do next (e.g. `tmux attach -t ralph` is no longer
  possible — the session is gone; point them at `/tmp/ralph.log` instead)

## Arguments

Accept an optional integer arg to pass through as ralph's max-iter cap
(default 20). Example: `scripts/ralph.sh 40`.

## Guardrails

- Never modify `scripts/ralph.sh`, `.tickets/`, or tracked files during
  monitoring. You are an observer.
- Never `tk close` a ticket yourself. Ralph (or its child Claude process)
  owns that.
- If you notice the working tree is dirty mid-run but ralph is still alive,
  do nothing — ralph's own post-iteration check will catch it and exit 3.
- If polling itself errors (tmux gone, log missing), report once and wait a
  poll cycle before retrying; don't hammer.
