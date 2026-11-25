# L305 — Unlock a resend only by post-replay codes

Date: 2026-11-25 · Area: frontend · Source: review · Status: active
Keywords: idempotency, resend, replay, post-replay, 429, VALIDATION_ERROR, FS12, uncertain

## Symptom

Plan reviews r1 (F1) and r2 (F1) of `mutation-outcome-states` found it. A resend answered 429 by the global limiter, or 422 `VALIDATION_ERROR`, unlocked the form. A changed payload then went out with a new key, although the first attempt may have committed.

## Cause

BR7 assumed that any confirmed rejection of a resend proves that nothing applied. Only a rejection raised after the server's replay check proves it. The limiter, the route validator, and the scope checks run before that check. `VALIDATION_ERROR` comes from both sides.

## Rule

Unlock a resent write only for codes raised exclusively after the server's replay check, listed per command.

## Guard

FS12 in `.agents/skills/frontend-dev-flow/references/rules.md` states the rule. `frontend-api-client/references/client.md` → Mutation outcome states explains it. Test: `apps/web/src/test/hooks/use.command-outcome.test.tsx` → "R4-M1: acknowledge releases only the shown key …". Test: `use.tracking.test.tsx` → "a 429 resend keeps a changed payload blocked …".

## Evidence

Found by `docs/reviews/2026-11-25-mutation-outcome-states-plan-r1.md` (F1) and `-plan-r2.md` (F1). The per-command proof is in the plan ledger (T10): `tracking.service.ts:439-441,632,693,700-701`. `storeAndArrive` raises before its replay (`:876,880`).
