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

`.agents/skills/backend-database/SKILL.md` → Transactions and locks (L389). The item stock Ringkasan, Kartu Stok, Daftar, and tab reads each run in one snapshot. The AC25 race test fails under ReadCommitted.

## Evidence

`docs/reviews/2026-12-01-item-stock-live-design-r1.md` → F1.

Also seen (2026-12-02, S7b T13, found by a race test). The reject reversal pre-check read the document and the REJECT balance in two statements. A winner could commit between them. The race loser then got 400 `STOCK_INSUFFICIENT` instead of 409. A write path needs the read-only snapshot too. The fix is `3a69a454c` (`beginItemStockRead`). The BE security review F1 fixed the replay lookup the same way. Record: ledger rows `be T13` and `self-review BE` of `docs/plans/2026-12-02-item-stock-fg-reject.md`.
