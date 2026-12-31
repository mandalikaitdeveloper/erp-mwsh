# L709 — A fixed-year mock breaks on 1 January

Date: 2027-01-01 · Area: frontend · Source: verify · Status: active
Keywords: setSystemTime, useFakeTimers, year, getFullYear, date, mock, vitest, flaky

## Symptom

On 2027-01-01, `bun run --cwd apps/web test:ui` failed 9 tests of `percentage-grid.test.tsx` on every branch.
The message was "Unable to find an element with the display value: 0". The same suite passed on 2026-12-31.

## Cause

The grid opens the current year (`percentage-grid.tsx:25`, `new Date().getFullYear()`). The test mock answers only the year
2026, so the grid showed an empty year from 2027.

## Rule

Pin the clock in a test whose screen opens the current year; fake only Date.

## Guard

`.agents/skills/frontend-testing/references/patterns.md` → Component: the clock line cites L709. The test now sets
2026-06-15 with `vi.useFakeTimers({ toFake: ["Date"] })`.

## Evidence

Plan `docs/plans/2027-01-01-qc-decision-key-flake.md`, task T2; `percentage-grid.test.tsx`: 9 failed before, 19 passed after.
