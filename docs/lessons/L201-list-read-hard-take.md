# L201 — A new list read needs a hard take, not an argued bound

Date: 2026-11-20 · Area: backend · Source: review · Status: active
Keywords: take, S22, D10, API4, list, cap, bounded, quadratic

## Symptom

The be security self-review of sso-multi-app called the new permission list "bounded" (F4) and kept it without a cap. CODE review be r1 found no `take` on either query (S22, API4). The first fix grouped rows by copying the bucket per row, and CODE review r2 found quadratic CPU at the cap.

## Cause

The self-review argued a bound from a business limit (200 active keys per app). That limit caps neither the client count nor the retired keys that a Jabatan still holds. The fix then added caps without a cost check of the code that walks the capped rows.

## Rule

Give every new list read a hard take and fixed order; an argued bound is no cap (S22, D10).

## Guard

`apps/api/src/test/rbac/permission.route.test.ts` asserts the caps and the order. Follow-up: add "every new list read has a hard `take`" to the `backend-security-review` checklist in the next lessons fold.

## Evidence

`docs/reviews/2026-11-20-sso-multi-app-code-be-r1.md` slice C F1 (fix ebdef4b02); `docs/reviews/2026-11-20-sso-multi-app-code-be-r2.md` F1 (fix 0b9d3fca6).
