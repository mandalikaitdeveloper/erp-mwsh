# L054 — A super-admin browser pass proves no limited-permission case

Date: 2026-10-27 · Area: frontend · Source: review · Status: active
Keywords: uit, browser, super-admin, is_system, bypass, precondition, evidence, permission

## Symptom

CODE review r8 F1 (medium, FQ04): SBR-18 needs a user with `inventory:issuance-channel:manage` only. Its status cited
a browser pass, but the recorded browser check ran in the Developer (System) session.

## Cause

The author assumed that a browser check of the menu proves every UIT case about that menu. The Developer session is a
super-admin: `isSuperAdminAtom` bypasses every key, so it cannot show what a limited user sees. It is the frontend twin
of the backend rule that a 403 fixture with `is_system: true` proves nothing.

## Rule

Mark a limited-permission UIT case browser-not-run when only a super-admin session ran; the bypass proves nothing.

## Guard

None yet. Follow-up: add this rule to the UIT template in `module-documentation` and to the browser gate of
`frontend-testing`. That skill edit needs its own reviewed change.

## Evidence

`docs/reviews/2026-10-26-sidebar-regroup-code-branch-r8.md` (F1); UIT row SBR-18 in
`docs/testing/sidebar-regroup-fe-uit.md`.
