#!/usr/bin/env bash
#
# Ralph — the Ralph Wiggum loop for romserve.
#
# Each iteration:
#   1. Finds the top of `tk ready`.
#   2. Spawns a fresh Claude Code session on that one ticket.
#   3. Claude does TDD per the ticket's Acceptance Criteria + Definition of Done,
#      commits, and closes the ticket via `tk close`.
#   4. Script verifies progress (queue advanced + working tree clean).
#   5. Loop to the next ready ticket.
#
# Inter-iteration communication is via `tk` state and the git working tree —
# each iteration is a cold start. No context carries over.
#
# Exits:
#   0 — queue empty (all ready tickets done)
#   1 — pre-flight failure (missing tool, dirty tree)
#   2 — agent made no progress on a ticket (halt for review)
#   3 — agent left uncommitted changes (halt for review)
#   4 — hit max-iterations cap
#
# Usage:
#   scripts/ralph.sh             # default: 20 iterations, --dangerously-skip-permissions
#   scripts/ralph.sh 40          # custom cap
#   RALPH_SAFE=1 scripts/ralph.sh  # opt OUT of yolo (will hang on any prompt)
#
# Dependencies: tk, claude, git, moon, bash.

set -euo pipefail

MAX_ITERS="${1:-20}"
SAFE="${RALPH_SAFE:-0}"

for cmd in tk claude git moon; do
  command -v "$cmd" >/dev/null 2>&1 || {
    echo "ralph: $cmd not found in PATH" >&2
    exit 1
  }
done

if ! git diff --quiet || ! git diff --cached --quiet; then
  echo "ralph: working tree is dirty. Commit or stash before starting." >&2
  exit 1
fi

CLAUDE_FLAGS=(-p)
if [[ "$SAFE" != "1" ]]; then
  CLAUDE_FLAGS+=(--dangerously-skip-permissions)
fi

PROMPT_TEMPLATE=$(cat <<'PROMPT'
You are working on exactly ONE open ticket in the romserve monorepo.

Your ticket is TICKET_ID. Start by running `tk show TICKET_ID` to read its
Design notes, Acceptance Criteria, and Definition of Done.

Before writing any code, also read:
  - VISION.md §5 "Architecture" — the three-layer composition (repos → services
    → workflows) and the coordination-primitive framing.
  - The most recently closed catalog ticket's code as a reference pattern. For
    single-table repositories that means packages/catalog/src/repository/RomRepository.ts
    and RomRepository.test.ts — copy the shape.

Then:

1. TDD. Write failing tests FIRST that match the ticket's Acceptance Criteria.
   Run the test suite and confirm the new tests fail for the expected reason.

2. Implement. Make the failing tests pass. Keep scope tight — only touch files
   the ticket's Definition of Done names.

3. Verify. Run every command in the ticket's "Definition of Done" section.
   All must be green. If a DoD check fails, fix the code and re-run until green.

4. Self-review before committing. Check for:
     - Scope creep (files modified outside the ticket's scope)
     - Dead code, commented-out debug lines, unused imports
     - Comments that explain WHAT instead of WHY (delete those)
     - Missing edge cases from the Acceptance Criteria
   Fix anything you find.

5. Commit. Stage only the files the ticket scopes to — do NOT `git add -A`.
   Commit message starts with "[TICKET_ID]" followed by a one-line summary.

6. Close the ticket: `tk close TICKET_ID`.

Hard rules:
  - Do not touch any other open ticket.
  - Do not modify VISION.md, CLAUDE.md, or .tickets/ contents.
  - Do not skip tests, hooks, or the typecheck.
  - If a blocker makes the ticket impossible right now (missing upstream dep
    not yet implemented, requirement ambiguous, infrastructure broken),
    STOP without closing, without committing, and print a one-line reason
    starting with "BLOCKED:". Do not partially close a ticket.
PROMPT
)

# Pick the first non-epic ready ticket. Epics track children and should never
# be closed by ralph — they'll auto-resolve when their children close.
next_ticket() {
  local id
  while IFS= read -r line; do
    id=$(echo "$line" | awk '{print $1}')
    [[ -z "$id" ]] && continue
    if grep -q "^type: epic" ".tickets/$id.md" 2>/dev/null; then
      continue
    fi
    echo "$id"
    return 0
  done < <(tk ready 2>/dev/null)
}

for ((iter = 1; iter <= MAX_ITERS; iter++)); do
  NEXT=$(next_ticket)

  if [[ -z "$NEXT" ]]; then
    echo ""
    echo "=== ralph: queue empty after $((iter - 1)) iteration(s). Done. ==="
    exit 0
  fi

  echo ""
  echo "=== ralph: iteration $iter/$MAX_ITERS — $NEXT ==="

  PROMPT="${PROMPT_TEMPLATE//TICKET_ID/$NEXT}"

  if ! claude "${CLAUDE_FLAGS[@]}" "$PROMPT"; then
    echo "ralph: claude exited non-zero on $NEXT. Halting." >&2
    exit 2
  fi

  AFTER=$(next_ticket)
  if [[ "$AFTER" == "$NEXT" ]]; then
    echo "ralph: $NEXT still at top of queue — agent made no progress. Halting." >&2
    exit 2
  fi

  # `tk close` mutates .tickets/<id>.md after the agent's commit. That's
  # ralph's bookkeeping, not agent work — auto-commit it so the next iteration
  # starts clean.
  if ! git diff --quiet -- .tickets/ || ! git diff --cached --quiet -- .tickets/; then
    git add .tickets/
    git commit -m "[$NEXT] tk close bookkeeping" >/dev/null
  fi

  if ! git diff --quiet || ! git diff --cached --quiet; then
    echo "ralph: agent left uncommitted changes after $NEXT. Halting for review." >&2
    exit 3
  fi
done

echo ""
echo "=== ralph: reached max iterations ($MAX_ITERS) ==="
REMAINING=$(tk ready 2>/dev/null | wc -l | tr -d ' ')
echo "    $REMAINING ticket(s) still ready."
exit 4
