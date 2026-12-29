# L680 — Run verify-greps in the local full gate

Date: 2026-12-29 · Area: process · Source: execution · Status: active
Keywords: verify-greps, FD05, fetchQuery, sop-gate, local gate, frontend-verify

## Symptom

The first CI run of PR #1195 failed `sop-gate (@erp/shared)` in 35 s. `verify-greps` found 9 FD05 hits: PU2 query tests used
`client.fetchQuery` and `client.fetchInfiniteQuery`. The local full gate had passed.

## Cause

The orchestrator's local gate script ran the package gates but not `verify-greps.ts`. That script checks only added lines
against the PR base, so the package gates never see it.

## Rule

Run the frontend verify-greps against the PR base in every local full gate before the push.

## Guard

None yet. Fold candidate: `.agents/skills/branch-finish/` (fresh verify list) and the orchestrator gate script.

## Evidence

CI run 52439918044 (cancelled on the first red job, L371). Fix: the FD05 commit of PR #1195.
