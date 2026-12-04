# L463 — Fetch the PR base before the contract lock

Date: 2026-12-04 · Area: process · Source: execution · Status: active
Keywords: contract-lock, staging, base, merge, ADR, stale, plan

## Symptom

After the start bundle, the contract worker started on the plan base `4199180f1`. By then `origin/staging` was 190 commits ahead. Those commits changed five contract files and added ADR 0026, which conflicts with AC27.

## Cause

The orchestrator did not compare the plan base with the PR base before the first launch. The plan review ran for hours while two PRs merged.

## Rule

Before the contract lock, fetch the PR base; when it moved, merge it and check new ADRs against the design.

## Guard

none yet. Follow-up: add the check to `orchestrator` O3 and `feature-plan` step 9.

## Evidence

Merge commit `13f5a516d`; `docs/architecture/0026-paged-list-take-500.md`; the plan ledger row `merge`.
