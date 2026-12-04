# L421 — Run check:workflow after a back-merge

Date: 2026-12-04 · Area: process · Source: verify · Status: active
Keywords: back-merge, staging, AGENTS.md, check:workflow, budget, L266

## Symptom

The CI `workflow` job of back-merge PR #715 failed: "AGENTS.md is 32863 bytes; the Codex project doc budget is 32768". The local verify of the merge commit was green, because it did not run `check:workflow`.

## Cause

`main` and `staging` both grew `AGENTS.md`; each stayed under the budget (L266), but the auto-merged file did not. The back-merge verify list copied the backend and frontend gates only.

## Rule

After a merge that changes AGENTS.md on both sides, run bun run check:workflow before the push.

## Guard

None yet. CI `workflow` job. Candidate line for `branch-finish` §2 at the next fold.

## Evidence

PR #715; CI run 47283688367 job `workflow`.
