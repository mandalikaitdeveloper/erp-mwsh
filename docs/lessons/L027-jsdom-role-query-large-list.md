# L027 — Wait on a cheap count before a role query over a long list

Date: 2026-10-22 · Area: frontend · Source: test · Status: active
Keywords: jsdom, findByRole, timeout, vitest, option, slow

## Symptom

`handover-receive-dialog.test.tsx` failed on `main` and on every branch: `Unable to find role="option" and name /Zed/` after a search. The search request was sent and the option was rendered.

## Cause

One `getByRole` by name over the previous page of 100 options took about 1 s in jsdom (accessible-name computation per element). `findByRole` with a 2 s timeout ran only a few retries while the old page was still on screen. It then timed out after the new single option had already arrived.

## Rule

In a jsdom test with a long option list, wait on the option count before a role query by name.

## Guard

The test waits on `queryAllByRole("option")` having length 1, then calls `getByRole` once. none yet as a lint or skill line.

## Evidence

`apps/web/src/test/qc/handover/handover-receive-dialog.test.tsx` "finds and receives with an officer account that is not in the first 100 accounts"; probe: first page 1156 ms, one role query over 100 options 1054 ms.
