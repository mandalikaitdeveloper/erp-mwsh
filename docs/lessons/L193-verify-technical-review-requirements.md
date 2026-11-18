# L193 — Verify technical review requirements

Date: 2026-11-19 · Area: review · Source: user · Status: active
Keywords: review, disposition, RPC, AppType, apiFetch, H04, H05

## Symptom

The reviewer cited H04 and H05 to require RPC inference for response DTOs and HTTP status codes.
The orchestrator accepted the finding. The user questioned whether RPC inference was part of the development flow.

## Cause

The orchestrator treated the reviewer’s rule citation as proof of what H04 and H05 required.
The design required typed route registration. The frontend used `apiFetch` with shared DTOs.

## Rule

Check claimed technical requirements against the cited rules and approved design before accepting review findings.

## Guard

`.agents/skills/orchestrator/references/review-loop.md` adds this check to the disposition step.

## Evidence

`docs/reviews/2026-11-18-purchase-order-tracking-code-be-r2.md` records the corrected disposition at `6e9d01f4f`.
Backend commit `f82da5c142cdb1d26604da9a329508aeacc76317` removes the extra inference change.
Its parent history includes the typed route registration and the assertions for all eight methods.
