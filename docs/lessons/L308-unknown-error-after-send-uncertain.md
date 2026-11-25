# L308 — Unknown errors after a send are uncertain

Date: 2026-11-25 · Area: frontend · Source: review · Status: active
Keywords: classifier, TypeError, uncertain, lost-answer, FS12, mutation-outcome, failure

## Symptom

Orchestrator acceptance check O1 at the T13 checkpoint: `classifyMutationOutcome` returned `failure` for any error that was not an `ApiClientError`, so a `TypeError` thrown while mapping a committed 2xx unlocked the form and dropped the key.

## Cause

The classifier was written from the transport errors the plan listed. It treated every other error as a proven failure, the unsafe default for an idempotent write.

## Rule

Classify any error after a write's send as uncertain unless the server confirmed the rejection.

## Guard

FS12 in `.agents/skills/frontend-dev-flow/references/rules.md` ("The classifier is fail-safe"); `apps/web/src/lib/mutation-outcome.ts:8`; tests `apps/web/src/test/lib/mutation-outcome.test.ts` and `use.command-outcome.test.tsx` → "keeps the attempt uncertain when result mapping throws after the send".

## Evidence

Plan ledger row `verify T13 acceptance` (O1); fix commit `dc44b0437`; security evidence `docs/reviews/2026-11-25-mutation-outcome-states-fe-security.md` finding 2.
