# L655 — Postman collection edits before the plan approval fail the plan gate

Date: 2026-12-24 · Area: process · Source: verify · Status: active
Keywords: postman, plan-gate, planning-paths, apps/api/docs, collection, design

## Symptom

After the start bundle of `bugfix/po-cancel-allocation-unit`, `bun run check:plan-gate` exited 1. Three DESIGN fix commits
(`8ce02d1`, `f481239`, `141cb6f`) changed the Postman collection. The plan was not approved yet.

## Cause

The orchestrator's design-phase dispatches put the Postman collection in their "May write" scope. The collection is under
`apps/api/docs/`. That folder is not a planning path of flow §5 → Plan gate, so the gate counts it as work.

## Rule

Before the plan approval, describe Postman changes in api.md; edit the collection in a plan task.

## Guard

None yet in a script. A design-phase dispatch limits "May write" to the planning paths of flow §5. The user accepted the
three commits as a recorded exception on 2026-12-25 (plan ledger row `exception`). The history stays: the review records cite
its SHAs.

## Evidence

`bun run check:plan-gate` on `3846455a96`: three `✗` lines for the Postman collection. Plan ledger row `exception` of
`docs/plans/2026-12-24-po-cancel-allocation-unit.md`.
