# L361 — Restore a settings singleton in every test file that writes it

Date: 2026-11-30 · Area: backend · Source: review · Status: active
Keywords: forecast_settings, singleton, preload, serial run, test isolation, restore, afterAll

## Symptom

CODE review be r1 (BE-ISSTES-1, BE-READTE-1, BE-USAGET-1): test files forced `fg_forecast_active` to a fixed value in `afterEach` or never restored it.

## Cause

The preload resets the `forecast_settings` singleton once per run (`apps/api/src/test/preload.ts:39-49`); in a serial multi-file run a leftover mode leaks into later files.

## Rule

A test file that writes a singleton row saves it first and restores it after its tests.

## Guard

`apps/api/src/test/forecast/rm/forecast-setting.snapshot.ts` saves and restores the row; the files of this branch use it.

## Evidence

`docs/reviews/2026-11-30-issuance-mode-code-be-r1.md`; commit `defd18482`.
