# L561 — A frontend worker ran only its folders and broke the sidebar tests

Date: 2026-12-16 · Area: frontend · Source: verify · Status: active
Keywords: worker, web, gate, sidebar, layout, folders

## Symptom

The S4-2b T30 self-review found 3 red sidebar tests (`sidebar.permissions.test.ts`) after T27 added the Penyerahan menu.

## Cause

The T27 worker ran only `src/test/qc/penyerahan` and `src/test/rbac`; the layout tests that pin every menu group live outside the feature folders.

## Rule

Make every frontend worker run the full web gate before worker_done; layout and rbac tests live outside feature folders.

## Guard

Every later frontend spec of S4-2 asked for the full web gate before worker_done; plan c workers reported it each time.

## Evidence

Plan b ledger rows "T27 fix" (`9433a8aab`) and T30.
