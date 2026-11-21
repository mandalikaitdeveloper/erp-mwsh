# L206 — Quote the business rule in a worker spec, do not restate it

Date: 2026-11-21 · Area: process · Source: review · Status: active
Keywords: spec, worker, BR, quote, restate, orchestrator, condition, limit

## Symptom

Two findings of the sso-multi-app CODE branch review came from the orchestrator's own worker specs. The T1 spec said "write `sso:<code>:access` when `sso_access_permission` is null". It left out the BR6 condition "when an admin turns SSO on" (branch r1, slice 1 F1). The Q36 fix spec said "at most 50 listed, then a count". BR25 asks for the held retired keys (branch r2 F1).

## Cause

The orchestrator summarized each rule in its own words to shorten the spec. The summary dropped a condition once and added a limit once. The worker built the spec, not the rule, and its tests proved the spec.

## Rule

Quote the BR text verbatim in every worker spec; never restate it with your own conditions or limits.

## Guard

none yet. Follow-up for the next lessons fold: in `orchestrator/references/worker-spec.md` → `Change:`, paste each BR row that a task touches.

## Evidence

`docs/reviews/2026-11-20-sso-multi-app-code-branch-r1.md` slice 1 F1 (fix 06c28efc4); `docs/reviews/2026-11-20-sso-multi-app-code-branch-r2.md` F1 (fix 2e78d1ca5).
