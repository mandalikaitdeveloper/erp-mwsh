# L447 — Seed each AC input separately

Date: 2026-12-05 · Area: review · Source: review · Status: active
Keywords: fixture, Toko, Gudang, AC, seed, test data

## Symptom

CODE review be r1 (B2, D2) found that the scope tests used Toko 0 and Gudang 280 instead of the documented Toko 120 and Gudang 160; a sort that dropped Toko still passed.

## Cause

The worker folded two inputs into one to reach the same total, so the test proved the sum, not each reader.

## Rule

Seed every documented AC input separately; a fixture that folds two inputs hides a reader dropping one.

## Guard

Fix dispatch 2 seeded Toko 120 from a real Outlet Sales file and proved each test with a production mutation (`cc9e09c04`, `cc05cf3a4`). Guard: none yet; add the rule to `backend-testing` at the next fold.

## Evidence

`docs/reviews/2026-12-05-forecast-percentage-settings-code-be-r1.md` (B2, D2).
