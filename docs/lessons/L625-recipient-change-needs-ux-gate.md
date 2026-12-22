# L625 — Recipient change moves the bell gate

Date: 2026-12-21 · Area: frontend · Source: review · Status: active
Keywords: notification, bell, recipient, permission, usePermissions, gate, tracking

## Symptom

DESIGN review r1 F2 (high): the design sent QC notifications to `purchase:tracking:read` holders. The bell shows only
with `purchase:tracking:write` (`notification-bell.tsx:18-22`), so the new recipients could not open them.

## Cause

The design changed the server recipient keys and assumed the bell shows for every recipient.

## Rule

When a design changes notification recipients, change the bell visibility gate and its test too.

## Guard

BR9 and AC21 in `docs/modules/qc/receive-quantity-difference/README.md`; plan task T18 tests the bell for
`purchase:tracking:read`. The skill line is a follow-up for the next fold (`frontend-auth`).

## Evidence

`docs/reviews/2026-12-21-qc-receive-quantity-difference-design-r1.md` F2; fix commit `1d0feb628`.
