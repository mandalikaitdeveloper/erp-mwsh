# L389 — Run a multi-statement ledger read in one snapshot

Date: 2026-12-01 · Area: database · Source: review · Status: active
Keywords: snapshot, repeatable-read, isolation, ledger, report, ringkasan, consistency

## Symptom

The DESIGN reviewer (codex, round 1) found that the Ringkasan design read the opening, the movements, and the closing in three statements. A posting that commits between them is missing from the opening but present in the movements and the closing. Saldo Awal + Masuk − Keluar then differs from Saldo Akhir.

## Cause

PostgreSQL runs each statement of a READ COMMITTED transaction on its own snapshot. The design treated three statements as one consistent read of the ledger.

## Rule

Run a read of several statements over rows that writers change in one REPEATABLE READ transaction.

## Guard

None yet. The plan of `feature/live-stock` adds this rule to `backend-database` in its records task, and its Ringkasan test posts between the statements.

## Evidence

`docs/reviews/2026-12-01-item-stock-live-design-r1.md` → F1.
