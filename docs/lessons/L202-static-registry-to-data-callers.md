# L202 — Grep every registry consumer before moving static keys to data

Date: 2026-11-20 · Area: process · Source: review · Status: active
Keywords: registry, static, data, catalog, isValidPermissionKey, parser, regex, design

## Symptom

The SSO multi-app DESIGN review r1 found two missed callers. The Hak Akses editor still checked delegation, levels, and dependencies with the static registry (`permissions-dialog.tsx:41`, `permission-selection.ts`). The access key parser refused the underscore that client codes allow (`satellite.ts:3`).

## Cause

The design listed the backend callers of the registry (token, role save, permission list) from memory of the earlier SSO change. It did not grep the frontend imports of `@erp/shared/rbac/*`. It also did not compare the key regex with the client code regex that now feeds it.

## Rule

Before moving static registry keys to data, grep every helper import and key parser, and name each in the design.

## Guard

none yet. Follow-up: add this grep to `feature-design` step 1 (findings) in the next lessons fold.

## Evidence

`docs/reviews/2026-11-20-sso-multi-app-design-r1.md` F1, F2; fixed in `docs/modules/sso/` BR6, BR29, AC52, AC53.
