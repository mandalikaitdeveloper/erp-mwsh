# L372 — Plan one held-lock race test per gated write path

Date: 2026-11-30 · Area: process · Source: review · Status: active
Keywords: race, held-lock, FOR

## Symptom

PLAN review r1 F1 (medium): T8 asked for a held-lock race only for the save. Lock and unlock also take the settings `FOR SHARE` gate in their own transactions, without a race test.

## Cause

The plan treated the gate as one feature and verified one path. Each write path opens its own transaction, so each needs its own race.

## Rule

Plan one held-lock race test for each write path that takes a mode gate, not one per feature.

## Guard

T8 Verification names one race per path; the tests `issuance-mode.service.test.ts` → "save: …", "lock: …", "unlock: a settings UPDATE waits…" exist. Fold target: `feature-plan` Task rules (race per gated path).

## Evidence

`docs/reviews/2026-11-30-item-issuance-mode-plan-r1.md` F1; fix commit 305dd9952.
