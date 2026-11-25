# L300 — Show success only after a confirmed send

Date: 2026-11-25 · Area: frontend · Source: review · Status: active
Keywords: sent, undefined, success-toast, submit, resend, refused, hook, FS12

## Symptom

CODE review r1 (s2-F2): `submit` and `resend` resolved `undefined` when they refused to send (in flight, identity changed), and the shipment sheet called `done()`, so a success toast showed for a save that never went out.

## Cause

The hook used `undefined` both for "nothing sent" and as a valid empty result, and the caller treated any resolved promise as a confirmed save.

## Rule

Return an explicit sent result from a write hook; show success only after the server confirms it.

## Guard

`frontend-api-client/references/client.md` → Mutation outcome states ("Not sent is not saved"); the hook returns `{ sent: true, response } | { sent: false, reason }`; tests `use.command-outcome.test.tsx` → "says explicitly whether a send happened", `tracking-shipment-sheet.test.tsx` → "a refused resend shows no success toast and keeps the sheet open".

## Evidence

`docs/reviews/2026-11-25-mutation-outcome-states-code-branch-r1.md` (s2-F2); fix commit `4c31b36fa`.
