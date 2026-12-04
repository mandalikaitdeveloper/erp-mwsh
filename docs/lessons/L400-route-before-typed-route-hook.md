# L400 — Create the route before its typed hook

Date: 2026-12-02 · Area: process · Source: execution · Status: active
Keywords: plan, order, route, useSearch, routeTree, typed, hook, TS2322

## Symptom

T16 of `feature/item-stock-opening-import` (terra, dispatch `ctx_24ce9370e313`) ended with partial changes and a type error `TS2322` in `use.import-search.ts`: the route that the hook reads was not registered yet.

## Cause

The plan put `use.import-search.ts` in T16 (api-client) and the route files in T18. The hook types its search from a route id (`useSearch` on the route of the generated route tree). The id does not exist before the route file exists, so the hook cannot type-check in T16. The wrong assumption: the hook belongs to the api-client layer, so it can come first. A typed route hook depends on the route, not on the service layer.

## Rule

Order a plan task that writes a typed route hook after the task that creates that route.

## Guard

None yet. The orchestrator moved the file to T18 after the failure. The `feature-plan` self-review checklist has no line that checks the order of a typed route hook and its route. Adding one is a skill edit and needs its own `docs` branch with a reviewer of another model family (flow §2.0).

## Evidence

Plan ledger of `docs/plans/2026-12-02-item-stock-opening-import.md`: the rows `launch | T16` (terra failed once with partial changes, continuation `ctx_a6aa4bfa17ca` succeeded at `9b2384337`) and `deviation | T16 → T18`. The hook sits in the commit `1ee8770d5` (T18, with the route files).

2026-12-04: the PLAN reviewer of the QC sampling standard found F13. The rule also holds for a typed link and a navigation. The list task opened a version route that a later task created. Record: `docs/reviews/2026-12-04-qc-sampling-standard-plan-r1.md`.

2026-12-04, PLAN review r2: finding F4. The new order only turned the dependency round: the version task opened the list route of a later task. Two routes that link to each other need one first task with both routes as loadable shells (plan task T38).
