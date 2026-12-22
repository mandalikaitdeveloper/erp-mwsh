# L619 — The web typecheck rejects an API parameter that a removal left unused

Date: 2026-12-22 · Area: backend · Source: verify · Status: active
Keywords: TS6133, noUnusedParameters, web, tsc, rpc, unused, removal

## Symptom

The web gate on `0fc0a2b56` failed with TS6133: `'locked' is declared but its value is never read` in `transfer.service.ts`. The API typecheck, the be verify, and three CODE review rounds had passed.

## Cause

`apps/web/tsconfig.json` sets `noUnusedLocals` and `noUnusedParameters`, and the web typecheck reads the API sources through the route types. The API tsconfig does not set them. S12f removed the LEGACY branch of `assertRouteUsable`, so its `locked` parameter became unused and only the web compiler saw it.

## Rule

After API code removes a branch, run the web typecheck before the CODE review.

## Guard

`backend-verify` step `web` runs the web typecheck, and it caught the error. None yet before the CODE review: candidate line for `backend-verify` → scoped runs: include `--only web` when a change removes API code.

## Evidence

Fix `1280a7018`; review record `docs/reviews/2026-12-22-item-s12f-code-branch.md` round 4; plan ledger row `verify O7`.
