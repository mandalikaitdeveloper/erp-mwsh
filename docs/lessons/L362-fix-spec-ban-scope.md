# L362 — A folder-wide ban check in a fix spec rewrites base code

Date: 2026-12-02 · Area: process · Source: review · Status: active
Keywords: fix-dispatch, worker-spec, rg, ban, import, scope-creep, base, orchestrator

## Symptom

The CODE fe r1 fix spec told the fe worker that no `purchase/po` file may import `features/purchase/tracking/`.
It added an `rg` check over the whole folder to prove it.
The worker also rewrote two imports that predate the branch.
`po-tracking-link.tsx` got a second copy of `canReadTracking`.
`use.po-reject-followup.ts` got the literal query key `["purchase-tracking"]` (FA06).

## Cause

Finding FC-7 named two new imports of `tracking-scope`. The orchestrator wrote the ban for the whole folder instead.
The check could pass only when the base code changed too, so the worker changed it.

## Rule

Scope a ban check in a fix spec to the finding's lines; exclude imports that already exist on the base.

## Guard

none yet. A line in `.agents/skills/orchestrator/references/worker-spec.md` (fix dispatch) is a fold candidate.
The orchestrator caught it before acceptance with a diff of each changed file against the base.

## Evidence

`docs/reviews/2026-12-02-po-number-format-code-fe-r1-c.md` (FC-7); fe commits `cdec4319c` and `198864ce2`; correction dispatch `ctx_d28beac61c19`.
