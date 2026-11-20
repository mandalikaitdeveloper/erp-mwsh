# L198 — Do not edit test files while a suite runs

Date: 2026-11-20 · Area: process · Source: execution · Status: active
Keywords: bun test, baseline, edit, running, suite, contaminated

## Symptom

The baseline `bun run --cwd apps/api test` on feature/drp-fg-grouping ran while three forecast group test files got new tests. The baseline then ran the edited files, not the files of the baseline commit `b31e1ae00`.

## Cause

`bun test` loads each test file only when the serial run reaches it. An edit made during the run changes what the run tests, so the result no longer belongs to one commit.

## Rule

Never edit a test file while a suite runs; wait for the run, or copy the file elsewhere.

## Guard

None yet. Follow-up: add the rule to the baseline step of `feature-execute` and to `backend-testing` in a separate `docs/` branch.

## Evidence

Baseline log of 2026-11-20 (6433 pass, 1 fail in `forecast-group.service.test.ts`). The HEAD version of that file, run alone afterwards, gave 18 pass, 0 fail. Fix commit `cd6de03c9`.
