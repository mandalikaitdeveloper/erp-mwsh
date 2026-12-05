# L477 — The preload reset runs once per test run, not per test file

Date: 2026-12-05 · Area: backend · Source: execution · Status: active
Keywords: preload, resetDatabase, beforeAll, test file, serial, leak, published version, cleanupQcRows, 23505, data.md

## Symptom

The database file and the locks file of T9 ran in one `bun test --serial` command: 78 pass, 49 fail. The failed tests got 23505 on `qc_sampling_standards_version_number_key`. Each file alone passed.

## Cause

The `beforeAll` of `apps/api/src/test/preload.ts` runs once per test run. `data.md` said that the reset removes every standard before each test file. The locks file committed a published version, and no scoped delete can remove one (AB1).

## Rule

A test file removes each row it commits; the preload reset runs once per run, not per file.

## Guard

The locks file calls `cleanupQcRows()` after T9.24 and asserts that the version is gone. Each later `be` worker spec of this plan states the rule. Open: the `ARC` correction of the `data.md` line, and a line in `backend-testing` at the fold.

## Evidence

T9 commit `758ea9293`; the `be` ledger rows `task T9` and `verify T9` of `docs/plans/2026-12-04-qc-sampling-standard.md`; lesson L361 (the same hook scope, for a singleton row).
