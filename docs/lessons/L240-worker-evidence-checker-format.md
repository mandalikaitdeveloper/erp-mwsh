# L240 — Worker evidence in checker format

Date: 2026-11-22 · Area: security · Source: verify · Status: active
Keywords: check:security, evidence, Scope, Status, worker, spec, frontend-security-review

## Symptom

The O7 baseline of the warehouse transfer ran `bun run check:security` and failed with three evidence errors:
`Evidence Scope must name apps/api or apps/web`, `Evidence must contain exact Status: PASS`, and `Evidence is missing frontend-security-review`.

## Cause

The fe worker wrote its own Scope text and a status line such as "F1-F3 CLOSED". The worker spec named the
five lines but did not quote the patterns of `scripts/check-security-quality.ts:252-262`.

## Rule

A worker spec for a security row quotes the three lines check:security reads: Skill, Scope with apps path, Status: PASS.

## Guard

`check:security` itself, at O7. Follow-up: quote the three patterns in `orchestrator/references/worker-spec.md`.

## Evidence

Commit `a76962b3e` on `feature/warehouse-transfer` fixed the evidence file; the rerun printed `security-quality: PASS`.
