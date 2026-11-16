# L168 — A revocation misses rows that a concurrent writer creates

Date: 2026-11-16 · Area: database · Source: review · Status: active
Keywords: revocation, race, advisory lock, refresh, logout, login, READ COMMITTED, D14

## Symptom

CODE review be r1 found a race (b6-F1, high). Logout revoked a refresh family while a concurrent refresh created a new token. The new token stayed live. The same race existed in three more places. They were the SSO session insert (b5-F1), login against suspend (r2a-F1), and a code replay (W-F1).

## Cause

Under READ COMMITTED an `updateMany` does not see rows that another transaction inserts and commits after the statement starts. The design (BR13) assumed that a revocation sees every row of the account.

## Rule

When a rule relies on a revocation, serialise every path that creates those rows under one lock (D14).

## Guard

`apps/api/src/lib/account-session-lock.ts` (one advisory lock per account, documented lock order) and the held-lock race tests `apps/api/src/test/oidc/session-lock.race.test.ts` and `apps/api/src/test/auth/auth.login-lock.test.ts`; module README SOP decision D14.

## Evidence

`docs/reviews/2026-11-16-erp-sso-provider-code-be-r1.md` (b6-F1, b5-F1), `-code-be-r2.md` (r2a-F1, W-F1).
