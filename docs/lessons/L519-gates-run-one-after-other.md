# L519 — Run the API and shared gates one after the other

Date: 2026-12-09 · Area: tooling · Source: verify · Status: active
Keywords: gate, check:arch, timeout, parallel, shared gate, api gate, L069, overlap

## Symptom

In BE-fix-r1, the worker ran the API gate and the shared gate at the same time. The arch step of the API gate timed out; a rerun alone exited 0.

## Cause

`check:arch` scans the whole API tree and is slow under CPU load. L069 owns this for the full API test only (`.agents/skills/backend-verify/SKILL.md`). No line covers two gates that overlap.

## Rule

Run the API gate and the shared gate one after the other; check:arch times out when they overlap.

## Guard

None yet. Follow-up: widen the L069 line of `backend-verify` to every suite and gate, then fold this lesson into it.

## Evidence

Plan `docs/plans/2026-12-09-qc-sampling-standard-simplify.md`, ledger row BE-fix-r1 ("api gate run 1 arch timeout under its own parallel shared gate, L069; rerun 0").
