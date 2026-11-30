# L362 — A bun mock.module leaks into later test files of the same run

Date: 2026-11-30 · Area: backend · Source: verify · Status: active
Keywords: bun test, mock.module, leak, serial run, test isolation, BullMQ queue test

## Symptom

T8: the new real-BullMQ queue test failed in the scoped run because a `mock.module` from two older import test files was still active.

## Cause

`mock.module` in bun replaces the module for the rest of the process; a serial scoped run loads several files in one process.

## Rule

Do not use mock.module in apps/api tests; it leaks into later files of the run.

## Guard

The two module mocks were removed; the import tests use real data (`apps/api/src/test/inventory/issuance/rm/import/`).

## Evidence

Plan ledger row be-build T8 (`e9cb55d03`).
