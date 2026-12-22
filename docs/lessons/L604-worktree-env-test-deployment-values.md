# L604 — A deployment value in .env leaks into the worktree tests

Date: 2026-12-21 · Area: tooling · Source: verify · Status: active
Keywords: env.test, worktree, PURCHASE_FRAGRANCE_PO_PREFIX, deployment, baseline

## Symptom

The QA baseline of `feature/qc-receipt-batch-per-row` (`bun run --cwd apps/api test`) failed `purchase-order.routes.test.ts` AC37.
A fragrance PO answered a number series where the test expects `null`. The file is not in the branch diff.

## Cause

The worktree `apps/api/.env` was copied from a checkout that sets `PURCHASE_FRAGRANCE_PO_PREFIX`.
Bun loads `.env` and then `.env.test`; the copied `.env.test` did not set that variable, so the deployment value reached the test run.
The test assumes the test deployment has no fragrance prefix (po-number-format BR8).

## Rule

In a worktree .env.test, set each deployment value of .env empty; bun test loads .env under .env.test.

## Guard

None yet. Fold candidate: a line in `.agents/skills/orchestrator/references/worktree-env.md` step 4 that sets `PURCHASE_FRAGRANCE_PO_PREFIX=` empty in `.env.test`.

## Evidence

QA baseline log of 2026-12-21 (10695 pass, 2 fail); the rerun with `PURCHASE_FRAGRANCE_PO_PREFIX=` in `.env.test`: 14 pass, 0 fail. Plan ledger row `qa baseline` of `docs/plans/2026-12-21-qc-receipt-batch-per-row.md`.
