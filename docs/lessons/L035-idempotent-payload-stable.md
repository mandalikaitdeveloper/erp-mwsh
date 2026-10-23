# L035 — Keep idempotent payloads stable

Date: 2026-10-23 · Area: frontend · Source: review · Status: active
Keywords: idempotency_key, retry, new-Date, payload, FS10, render

## Symptom

CODE r2 B-F1: the Add To PO body carried `exchange_rate_date: new Date()` computed at render. The hook renews `idempotency_key` when the payload changes. A retry after a lost response therefore got a new key, and the server added the qty twice.

## Cause

A key-per-payload rule assumes the payload is a pure function of user input. A timestamp taken at render or click time breaks that, so two identical user actions look like two different requests.

## Rule

Build an idempotent request body only from user input and fixed values, never from new Date() per render.

## Guard

Test "a retry after a lost response keeps the payload and key" in `rm-supplier-compare-dialog.test.tsx` (fake timers). Follow-up (docs branch): add "no render-time values in an idempotent body" to the FS10 item of `frontend-security-review`.

## Evidence

`docs/reviews/2026-10-23-po-negotiated-rate-code-branch-r2.md` B-F1; fix commit `6e4cc939`.
