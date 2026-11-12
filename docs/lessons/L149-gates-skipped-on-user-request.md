# L149 — Close skipped gates the same day

Date: 2026-11-12 · Area: process · Source: user · Status: active
Keywords: YOLO, urgent, skip, gate, merge, debt, review, evidence, direct push

## Symptom

On 2026-11-12 the user asked for an urgent push three times: "Kita skip semuanya dan langsung push", "Skip dulu testnya". PR #299 and PR #306 merged without the full verify, the security evidence, the CODE review, and the module docs. Commit `b1870273` reached `main` without a PR and without a test.

## Cause

The user may skip the gates (AGENTS.md: explicit user instructions take precedence). The skipped gates then exist only as a list in a chat reply, and the next urgent change stacks on unverified code.

## Rule

When the user ships before the gates, list each skipped gate in the PR and close it on a branch.

## Guard

none yet. Follow-up: a `branch-finish` line that requires a "Not done" list in the PR body and one follow-up branch for it.

## Evidence

Branch `bugfix/stock-month-sop-debt`: tests for `b1870273` (`21a2fd81`), the security evidence files of 2026-11-12, and `docs/modules/inventory/rm-stock/README.md`.
