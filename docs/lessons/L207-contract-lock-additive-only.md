# L207 — Contract lock stays additive

Date: 2026-11-22 · Area: process · Source: execution · Status: active
Keywords: contract lock, nullable, prisma types, typecheck, N6, apps/api/src

## Symptom

Contract phase A made `qc_incomings` and `qc_lots` destinations nullable; `tsc --noEmit` on apps/api then reported 38 errors in `apps/api/src/modules/application/qc/`, and later 2 TS18047 in API tests from the nullable shared response field.

## Cause

The plan put a NOT NULL to nullable change into the contract lock, which writes nothing under `apps/api/src/` (flow §6.2). Prisma types change with the column, so every reader breaks at the lock.

## Rule

Keep the contract-lock migration additive; a NOT NULL to nullable change belongs to the be track with its readers.

## Guard

Plan note N6 of `docs/plans/2026-11-21-purchase-receipt-flow.md` (the nullable step moved to the first be task, with the readers). Owner skill line: none yet (next lessons fold into `feature-plan` contract rules).

## Evidence

Plan commits `b06361df7`, `62f6965c2`; contract SHA `46bb8a832`; be migration `71d91f6b8`.
