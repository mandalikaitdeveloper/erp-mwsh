# L487 — Fetch the PR base before the contract lock

Date: 2026-12-04 · Area: process · Source: execution · Status: active
Keywords: contract-lock, staging, base, merge, ADR, stale, plan

## Symptom

After the start bundle, the contract worker started on the plan base `4199180f1`. By then `origin/staging` was 190 commits ahead. Those commits changed five contract files and added ADR 0026, which conflicts with AC27.

Second incident, 2026-12-05: the contract lock ran on the local ref `a997d53ae`. The remote `staging` was 216 commits ahead. The migration folder then sorted before a new migration of the PR base.

## Cause

The orchestrator did not compare the plan base with the PR base before the first launch. The plan review ran for hours while two PRs merged.

Second incident: the session compared with the local ref and ran no fetch. `git fetch origin` fails over SSH in an agent session, and nothing stopped the lock.

## Rule

Before the contract lock, fetch the PR base; when it moved, merge it and check new ADRs against the design.

## Guard

Partly: `bun scripts/base-branch.ts --fetch --require` exits 1 on a failed fetch (L434). Run it before the lock; on exit 1, fetch over HTTPS. Follow-up: add the check to `orchestrator` O3 and `feature-plan` step 9.

## Evidence

Merge commit `13f5a516d`; `docs/architecture/0026-paged-list-take-500.md`; the plan ledger row `merge`. Second incident: merge commit `f94750901`, rename commit `a0b848780`, and the ledger rows `remote check` and `task` T6 (migration order).
