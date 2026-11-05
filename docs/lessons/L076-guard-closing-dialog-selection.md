# L076 — Guard closing dialog selections

Date: 2026-11-05 · Area: frontend · Source: review · Status: active
Keywords: dialog, animation, selection, navigation, duplicate, radix

## Symptom

CODE review identified possible repeated navigation while the menu search dialog closed.
Real-primitive tests with live animation styles reproduced two navigation calls for repeated clicks and Enter presses.

## Cause

Closing the dialog changed its open state, but Radix retained its content until the exit animation ended.
The selection callback still accepted actions from that retained content.

## Rule

Reject selection callbacks after a dialog starts closing, even while its exit animation retains the content.

## Guard

`selectDestination` rejects selection when the menu search dialog is closed.
The menu search tests retain the real dialog during its exit animation and assert one navigation and one close callback.

## Evidence

`docs/reviews/2026-11-05-menu-search-code-branch-r1.md`, finding F1.
`apps/web/src/test/layout/menu-search.test.tsx`: "ignores another %s while the selected dialog animates out".
Both cases failed before the guard and passed after it.
