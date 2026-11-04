# L073 — Permission-split master lists reach every picker

Date: 2026-11-04 · Area: frontend · Source: user · Status: active
Keywords: supplier, fragrance, picker, permission, 403, rbac, master

## Symptom

An account with `supplier:fragrance:read` but not `supplier:read` opened the RM edit form. The supplier picker and the RM list supplier filter stayed empty. `GET /suppliers` answered 403 and the screen showed no error.

## Cause

Commit `9b80706e` split the supplier master into a general list (`supplier:read`) and a fragrance list (`supplier:fragrance:read`) and guarded the backend. The frontend pickers in `inventory/rm` kept reading the general list only. `usePurchaseOrderSupplierOptions` in `purchase/po` chose the right list, but no check covered the other readers of the master.

## Rule

When a master list splits per permission key, update every frontend picker and filter that reads it.

## Guard

`frontend-api-client/SKILL.md` §8 contract change checklist: a new permission split on a list endpoint lists every `queryKey` reader and gates each with `skipToken` by the key. Hook `use.rm-supplier-options.ts` with its test `use.rm-supplier-options.test.tsx` (fragrance-only, both keys, no key). FG builder `supplier-form-section.tsx` still reads the general list only: open follow-up.

## Evidence

PR #202, commit `de8b4e20`; `docs/reviews/2026-11-04-rm-fragrance-supplier-picker-fe-security.md`.
