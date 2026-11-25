# L297 — Count a refresh by its own fetches

Date: 2026-11-25 · Area: frontend · Source: review · Status: active
Keywords: tanstack, refetchQueries, paused, refresh, fresh, cancel, replacement, saved-but-stale

## Symptom

Plan review r1 F5 and CODE reviews r4 (a-F5), r5 (a-F1, b-F3), r6 (a-F1, a-F2): a "Muat Ulang" while offline cleared the saved-but-stale notice, and a refresh counted a fetch that another caller started or replaced as its own success.

## Cause

`queryClient.refetchQueries(..., { throwOnError: true })` resolves for a `paused` query (`query-core` 5.104.0 `queryClient.ts:523-525`), and `query.fetch()` follows a replacement fetch after a silent cancel (`query.ts:779-782`). The code judged freshness from query state, not from the fetch it started.

## Rule

Count a refresh as fresh only when each fetch it started settled; refetchQueries resolves for paused queries.

## Guard

`apps/web/src/lib/query-refresh.ts` (`refetchQueryTargetsFresh`) and `apps/web/src/test/lib/query-refresh.test.ts` (11 tests: paused, missing, disabled, static, replaced through `refetchQueries`, two concurrent calls). Residual cases R6-M1 and R6-M2 are accepted risks with backlog B9 of the plan.

## Evidence

`docs/reviews/2026-11-25-mutation-outcome-states-code-branch-r4.md`, `-r5.md`, `-r6.md`; fix commits `c9010d69e`, `34ee13767`.
