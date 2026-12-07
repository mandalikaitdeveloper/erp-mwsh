# L502 — Check each rule condition per screen

Date: 2026-12-07 · Area: process · Source: review · Status: active
Keywords: discovery, inventory, exists, error-state, retry, BR, compliant, audit

## Symptom

Discovery marked Forecast FG, Others, RM, and Recipe as "in-table error state exists". BR3 requires "Coba Lagi", and those screens showed plain text without a retry. The orchestrator found it after the track build (finding O2).

## Cause

The audit checked only that an `isError` branch existed, not every condition of BR3. Before the change the route error page gave the retry, so the gap appeared only after the loader stopped waiting.

## Rule

Before marking an existing screen state compliant, check every condition of the rule on that screen.

## Guard

none yet. The plan ledger row of O2 records it; QA white box checks BR3 per screen.

## Evidence

Fix commit `653fd02da`; test `apps/web/src/test/forecast/forecast-list-load-error.test.tsx`; plan ledger row `Fix | O2`.
