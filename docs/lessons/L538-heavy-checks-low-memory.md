# L538 — Heavy checks on a machine that swaps time out

Date: 2026-12-16 · Area: tooling · Source: execution · Status: active
Keywords: vitest, test:ui, timeout, memory, swap, maxWorkers, tsc, flaky

## Symptom

The complete `test:ui` run had 23 failed tests in 8 files: 17 timeouts, and elements that were not found. The change did not touch 5 of the files. Earlier, `check-conventions` and the web `tsc` ran together and made no progress for more than 10 minutes.

## Cause

The machine used more than 10 GB of swap. Vitest starts its default number of workers, and each jsdom worker then waits for memory longer than the test timeout. The same 8 files alone with `--maxWorkers=2`: 560 of 560 pass.

## Rule

When the machine swaps, run one heavy check at a time, cap Vitest at --maxWorkers=2, and rerun timed-out files alone.

## Guard

None in code. `apps/web/vitest.config.ts` caps the workers at 2 on CI only. Read `sysctl -n vm.swapusage` before a complete run on macOS.

## Evidence

Plan `docs/plans/2026-12-16-qc-lot-quantity.md`, ledger row of the deferred checks.
