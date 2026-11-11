# L114 — Grep callers before a contract tighten

Date: 2026-11-11 · Area: process · Source: execution · Status: active
Keywords: contract, required, optional, fixture, ownership, tighten, feature-plan, N6

## Symptom

T15 (make `currency` required) failed three runs and T16 failed one run, each on a fixture or caller file outside its ownership: `sheet.utils.test.ts`, `rm.service.test.ts`, `supplier-category-lock.test.ts`, `candidates.bulk-approve.test.ts`, the PO form files.

## Cause

The plan listed the files the author expected to change, not the files that use the field. `tsc` finds typed callers only after the tighten; untyped JSON bodies need a grep. L055 covers renamed symbols, not a field that becomes required.

## Rule

Before a task makes a contract field required, grep every caller and fixture; list each file in the task.

## Guard

none yet. Follow-up: extend the `feature-plan` ownership rule of L055 to required fields in the next lessons fold.

## Evidence

Plan ledger rows T15 runs 1-3, T16 runs 1-2, and the orchestrator `sweep` rows (`tsc --noEmit` plus a JSON-body grep) that ended the loop.
