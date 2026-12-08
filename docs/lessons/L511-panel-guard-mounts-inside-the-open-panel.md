# L511 — The panel guard mounts inside the open panel

Date: 2026-12-07 · Area: frontend · Source: QA · Status: active
Keywords: usePanelGuard, useBlocker, side panel, Sheet, mount, allowLeave, Periksa Data, router mock, live QA

## Symptom

The F3 unit side panel (`feature/item-master-data-guards`) passed its UI tests. Live QA then found two faults.
"Periksa Data" set the list search, but the list never reloaded, and "Buang perubahan?" appeared (Q1).
After "Tutup" or "Buang", the guard kept blocking or stayed off for later opens (Q2).

## Cause

`usePanelGuard` lived in a component that stayed mounted while the `Sheet` was closed.
Its `useBlocker` kept the dirty state of a closed form, and `allowRef` never reset.
A close path that skipped `guard.allowLeave()` blocked the debounced URL search.
The UI tests mocked `@tanstack/react-router`, so no blocker ran in any test.

## Rule

Mount `usePanelGuard` in a child that unmounts with the panel; call `allowLeave()` before a navigating close.

## Guard

UI tests of a guarded panel capture `shouldBlockFn` from the `useBlocker` mock and assert it after each close path.

## Evidence

QA findings Q1 and Q2, fixed in `134e92160` and `0e3b04d1f`. Live evidence: `.design-board/qa/item-master-data-guards/shots/diag17.png`.
