# L197 — Query error holds the action

Date: 2026-11-19 · Area: frontend · Source: review · Status: active
Keywords: isError, isFetching, retry, policy, submit

## Symptom

The submit dialog showed its action after a failed policy refetch (R2-F1), and again during the retry fetch (R3-F1). The buyer could submit with an old revision.

## Cause

The hold condition checked `isError` only before confirmation, and it excluded `isFetching`, so a retry of an errored query released the action.

## Rule

Hold an action that needs fresh data while its query is in error, including during the retry fetch.

## Guard

`submit-dialog.policy.test.tsx` covers a failed refetch after confirmation and a pending retry. No general check: none yet.

## Evidence

Fixes `2c8f2e678`, `c9c9901bc`; review `docs/reviews/2026-11-19-purchase-flow-simplify-code-full-r1.md` rounds 2–4.
