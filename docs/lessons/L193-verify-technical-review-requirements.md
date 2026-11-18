# L193 — Verify technical review requirements

Date: 2026-11-18 · Area: review · Source: user · Status: active
Keywords: review, disposition, RPC, AppType, apiFetch, H04, H05

## Symptom

The reviewer cited H04 and H05 to require RPC inference for response DTOs and HTTP status codes.
The orchestrator accepted the finding. The user questioned whether RPC inference was part of the development flow.

## Cause

The orchestrator did not check the cited rules and approved API design before dispatch.
The design required typed route registration. The frontend used `apiFetch` with shared DTOs.

## Rule

Verify each claimed technical requirement against the cited rule and approved design before accepting a review finding.

## Guard

`.agents/skills/orchestrator/references/review-loop.md` adds this check to the disposition step.

## Evidence

`docs/reviews/2026-11-18-purchase-order-tracking-code-be-r2.md` records the corrected disposition at `6e9d01f4f`.
Backend commit `f82da5c14` removes the extra inference change and retains typed route registration.
