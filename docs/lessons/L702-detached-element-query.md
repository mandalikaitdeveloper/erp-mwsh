# L702 — A query inside a removed element still passes

Date: 2026-12-31 · Area: frontend · Source: execution · Status: active
Keywords: within, detached, screen, testing-library, vitest, unmount, panel, dialog, mutation

## Symptom

The test "a failed read of the PO keeps the open panel and its input" passed. It also passed with a defect that removed the
panel on a failed read.

## Cause

The test kept `within(dialog)` from before the failed read. The removed dialog element keeps its children in memory, so the query
found the checkbox outside the page.

## Rule

To prove that an element stays, query it again from screen; within() on a removed element still answers.

## Guard

None yet. A deliberate defect showed the gap; run one for each test that is written after its code.

## Evidence

Plan `docs/plans/2026-12-31-draft-move-panel.md`, task T18; `po-detail-page-panels.test.tsx`.
