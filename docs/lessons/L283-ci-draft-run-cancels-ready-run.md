# L283 — A late draft run cancelled the ready CI run

Date: 2026-11-24 · Area: tooling · Source: verify · Status: active
Keywords: CI, concurrency, draft, ready_for_review, edited, cancel, sop-gate

## Symptom

On PR #429, `gh pr edit` (body) and then `gh pr ready` ran back to back. Run 45431106584 (`ready_for_review`) was cancelled, and the later run 45431122083 skipped every job, so the ready PR had no real CI run.

## Cause

The `edited` event was sent while the PR was still a draft, but its run started after the `ready_for_review` run [Likely: the late run skipped the jobs gated on `draft == false`]. Both runs shared one concurrency group with `cancel-in-progress`, so the skipped draft run cancelled the ready run.

## Rule

Keep draft and ready PR runs in separate CI concurrency groups; a late draft run must not cancel them.

## Guard

`.github/workflows/sop-gate.yml` → `concurrency.group` ends with `draft` or `ready`, with a comment that cites PR #429. A skipped draft run can no longer cancel a ready run.

## Evidence

Runs 45431106584 (cancelled) and 45431122083 (skipped), 2026-11-24; the workflow change on branch `bugfix/data-retention`.
