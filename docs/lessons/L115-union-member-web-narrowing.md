# L115 — A new shared union member broke a web narrowing

Date: 2026-11-11 · Area: process · Source: execution · Status: active
Keywords: union, enum, kind, narrowing, discriminatedUnion, contract, lock, apps/web, typecheck, H06, H07

## Symptom

The contract worker of the forecast discontinue plan stopped before its commit. `bun run --cwd apps/web typecheck:heap` exited 2 with TS2339 x4 in `apps/web/src/features/purchase/po/candidates/candidates.source.ts:12-14`. The new `{ kind: "DISCONTINUE" }` member of the candidate source union has no `finished`, `name`, or `fg_names`.

## Cause

The plan gave the web label code to the `fe` track (T11), after the contract SHA. It assumed that an additive union member is safe for the web app. But `candidateSourceLabel` treated every non-`GENERAL` source as `PRODEV`. The new member broke that narrowing at compile time. So the contract lock could not pass the web typecheck (H07) without a web edit.

## Rule

Before a plan adds a shared union member, grep apps/web narrowings and fix them in the contract task.

## Guard

`.agents/skills/feature-plan/SKILL.md` → Ownership rules: the line that ends with `(L115)`. The web typecheck in the contract-lock Verification (H07) still catches a miss.

## Evidence

Worker report `/tmp/forecast-discontinue/contract-b.out` (Outcome: failed); plan note N8 in `docs/plans/2026-11-11-forecast-discontinue.md` (commit `4ab914cc`); the contract-lock commit `c689459f` adds the `DISCONTINUE` branch.
