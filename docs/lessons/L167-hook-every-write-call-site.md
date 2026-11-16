# L167 — A plan hooks a side effect onto one module's writes only

Date: 2026-11-16 · Area: process · Source: review · Status: active
Keywords: call site, revocation, refreshToken, plan, ownership, grep, hook

## Symptom

Plan T14 listed only `auth.service.ts` and `user.service.ts` for the end-session enqueue. The be worker found two more refresh revocations (`me.service.ts` changePassword, `rbac/account/account.service.ts` assignRole) and edited them outside its ownership (be security F7). DESIGN review r1 F1 had already found role change and password reset missing from the flow.

## Cause

The design and the plan listed the call sites from memory of the auth module, not from a repo-wide search of the write (`refreshToken.updateMany` with `revoked_at`).

## Rule

Before a plan hooks a side effect onto a write, grep the write repo-wide and list every call site.

## Guard

`apps/api/src/test/oidc/revocation-call-sites.test.ts` scans `apps/api/src` for every write of `revoked_at` on `refreshToken` and fails when a call site has no enqueue (plan N5, review b7-F2, W-F3).

## Evidence

`docs/reviews/2026-11-16-erp-sso-provider-be-security.md` F7; `docs/reviews/2026-11-16-erp-sso-provider-design-r1.md` F1.
