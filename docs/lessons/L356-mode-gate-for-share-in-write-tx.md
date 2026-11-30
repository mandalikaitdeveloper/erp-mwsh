# L356 — Read a mode flag with FOR SHARE inside the write transaction

Date: 2026-11-30 · Area: backend · Source: review · Status: active
Keywords: FOR SHARE, mode gate, settings, TOCTOU, import worker, chunk, all or nothing, forecast_settings

## Symptom

CODE review be r2 (BE2-DGUARD-1) found that `assertRmWritable` read `forecast_settings` before the write transaction, without a lock. DESIGN r1 F1 found that the RM issuance import committed per chunk of 500.

## Cause

A mode check outside the write transaction is a check-then-act race: the admin can switch FG Forecast between the check and the write. A per-chunk commit lets a mode switch split one import.

## Rule

Read a mode flag with FOR SHARE inside the write transaction; run every chunk of a job in that transaction.

## Guard

The race tests `apps/api/src/test/forecast/rm/rm-write-eligibility.race.test.ts` and the held-lock races in `issuance.service.test.ts`, `import.worker.test.ts` fail when `FOR SHARE` is removed (mutation check).

## Evidence

`docs/reviews/2026-11-30-issuance-mode-code-be-r2.md`, `-design-r1.md` F1; fix commits `7975e848b`, `e9cb55d03`.
