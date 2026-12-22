# L636 — Give each live QA account a profile row

Date: 2026-12-22 · Area: process · Source: browser · Status: active
Keywords: live-qa, seed, resetDatabase, profile, users, api-app-me, 401

## Symptom

Live QA of the QC back-merge: a full page load of an Incoming or PO detail showed "Gagal memuat Incoming." or a spinner. The avatar showed `DEFIN` and the sidebar was short. `GET /api/app/me` answered 401 after a refresh that answered 200.

## Cause

The QA database came from `resetDatabase()`. It creates the test accounts but no `users` profile row. `getProfile` throws `UnauthorizedError("Account not found")` without that row (`me.service.ts:101`). The session bootstrap reads that 401 as a lost session. Navigation inside the app hid the fault, so the first check blamed the branch.

## Rule

Before live QA on a resetDatabase seed, add a users profile row for the login account; GET /api/app/me needs it.

## Guard

None yet. The QA seed harness of this branch (`.design-board/qa/back-merge-qc-incoming-special/seed.test.ts`) now adds the profile row.

## Evidence

QA report `docs/qa/2026-12-22-back-merge-qc-incoming-special-test.md` → Environment notes; screenshots 06-* (fail) and 07-* (pass after the row).
