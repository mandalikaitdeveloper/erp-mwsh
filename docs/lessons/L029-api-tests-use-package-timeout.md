# L029 — Run targeted API tests with the package timeout

Date: 2026-10-23 · Area: backend · Source: incident · Status: active
Keywords: bun test, timeout, hook, remote, test database, flaky, 5000ms

## Symptom

During T2 of the Recommendation approval plan, `bun test --serial <files>` in `apps/api` failed with an unnamed hook at 5000 ms and one unrelated scope test. The same files passed 44/44 with `--timeout 30000`.

## Cause

`bun test` defaults to a 5-second timeout per test and hook. The package `test` script passes `--timeout 60000`. The test database on `apps/api/.env.test` is remote, so its cleanup hooks take more than 5 seconds.

## Rule

Run targeted API tests with the package timeout: `bun test --serial --timeout 60000 <files>`.

## Guard

`apps/api/package.json` → `test` script holds `--timeout 60000`. No check for ad hoc runs.

## Evidence

`docs/plans/2026-10-23-recommendation-approval.md` ledger row T2.
