# L350 — Keep hidden permission keys on the server, not in the client payload

Date: 2026-11-30 · Area: backend · Source: review · Status: active
Keywords: RBAC, hidden scope, role editor, full-set PUT, lost update, copy role, permission keys

## Symptom

DESIGN r2 F21: the role editor hid the RM Issuance scope and merged the loaded keys into the full-set PUT; a grant made by another admin after the editor loaded was lost on save.

## Cause

`role.service.ts` replaces the whole permission set with the submitted keys; a client cannot know about a concurrent change.

## Rule

When a mode hides a permission scope, the server keeps that scope's stored keys under the role lock.

## Guard

`apps/api/src/test/rbac/role.service.test.ts` (AC38, race test) and `apps/web/src/test/rbac/use.permission-editor.test.tsx` (hidden scope, copy, mode flip).

## Evidence

`docs/reviews/2026-11-30-issuance-mode-design-r2.md` F21; commits `e987a5101`, `7b17efa53`.
