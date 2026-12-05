# L438 — A contract lock that adds a read field must add its report keys

Date: 2026-12-05 · Area: contract · Source: execution · Status: active
Keywords: contract, lock, report, csv, column keys, ITEM_STOCK_REPORT_COLUMN_KEYS, additive

## Symptom

The S7e contract lock (`f18ea5a83`) added the optional read fields `return_qty`, `reject_reserved_qty`, and `return_reserved_qty`. The FE task T17 then found that the CSV and Print PDF could not carry them: `ITEM_STOCK_REPORT_COLUMN_KEYS` did not list them. ARC needed a second contract change after the lock (`361cf673c`) and a merge into both tracks.

## Cause

The plan named the read schemas but not the report key list that gates the report request. The key list is a separate exact enum in the same schema file.

## Rule

When a lock adds a column field, add it to every report key list that names the columns.

## Guard

None yet. `feature-plan/references/plan-checks.md` → Shared constants already asks for exact-object assertions (L148); a line for report key lists is a follow-up for a `docs` branch.

## Evidence

Plan `docs/plans/2026-12-05-item-stock-s7e.md` → Execution Context and ledger (T4 fix 2, `361cf673c`).
