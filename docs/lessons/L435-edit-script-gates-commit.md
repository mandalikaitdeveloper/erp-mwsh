# L435 — Edit script failure did not stop the commit

Date: 2026-12-04 · Area: shell · Source: execution · Status: active
Keywords: set -e, heredoc, python, assert, commit, partial, zsh, amend

## Symptom

One Bash call started with `set -e`, ran a Python heredoc edit, then `git add` and `git commit`. The Python assert failed with `AssertionError`. The shell still ran the commit, so the commit held only part of the change.

## Cause

The Bash tool runs the command in zsh. There, `set -e` did not stop the call after the failed heredoc command. The commit was not tied to the exit code of the edit step.

## Rule

Chain git commit to an edit script with &&; never trust set -e to stop a failed heredoc.

## Guard

None yet. The rule of L008 (Python edit with an exact-match assert) now needs this chain to be effective. Write `python3 - <<'EOF' || exit 1` or join the steps with `&&`.

## Evidence

Branch `feature/item-stock-s7c2`, 2026-12-04: the first discovery commit missed the Ready section and the PRD row. The local commit was amended before any push (`docs(item-stock): discovery S7c2 re-check after S7c1, BR64 row order, Ready`).

Repeat on 2026-12-05. The staging merge commit ran after `lessons.ts merge-check` with `;`, so its exit 1 did not stop the commit. The two flagged lessons (L115, L135) had new rule text on staging, not a loss, so the merge stayed correct.
