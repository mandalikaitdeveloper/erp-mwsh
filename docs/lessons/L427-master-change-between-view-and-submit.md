# L427 — Ask about a master change before submit

Date: 2026-12-04 · Area: docs · Source: review · Status: active
Keywords: master data, version, view, submit, snapshot, stale, confirm, BR12, discovery, active version

## Symptom

The DESIGN reviewer found F4 (high): the operator saw the plan of version 1, a new version became active before the submit, and the design stored the plan of version 2 without a notice.

## Cause

Discovery asked when the plan is stored. It did not ask what happens when the master data changes between the view and the submit. The existing version guard of the Incoming covers the lot only, not the standard.

## Rule

When a write stores a value from master data that the user saw, ask what a change before submit does.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/feature-discovery/references/coverage.md`, category C6 (States and transitions). A skill edit needs its own `docs/` branch and review (flow §2.0).

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-design-r1.md` finding F4, and the user answer of 2026-12-04 (refuse and check again). The fix is BR12, AC35, and AB13 in `docs/modules/qc/sampling-standard/README.md`.
