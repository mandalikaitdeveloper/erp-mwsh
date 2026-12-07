# L509 — Grep the test mocks of a hook module whose exports change

Date: 2026-12-07 · Area: process · Source: execution · Status: active
Keywords: vi.mock, mock, hook, export, plan-checks, ownership, use.fg

## Symptom

The fe worker of F2 stopped at T11: three tests in `apps/web/src/test/item/ui/` mock `@/features/item/fg/use.fg` and broke when T10 added the export `useFgBuilderRecipe`. The plan did not list them.

## Cause

The plan-checks greps (L055) cover renamed labels and removed symbols, not new exports of a mocked module.

## Rule

Before a plan adds an export to a hook module, grep every test that mocks that module.

## Guard

This lesson; a plan-checks line is a fold candidate.

## Evidence

worker question `msg_879c6e0a9748`; plan ledger row "fe ownership extension"
