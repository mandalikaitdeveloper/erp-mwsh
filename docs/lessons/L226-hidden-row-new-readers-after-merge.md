# L226 — New readers of a hidden row after a merge

Date: 2026-11-22 · Area: backend · Source: review · Status: active
Keywords: merge, main, hidden row, system Warehouse, IN_TRANSIT, reader, permission list, role save

## Symptom

The branch CODE review r4 of the warehouse transfer found the system Warehouse "Dalam Perjalanan" in three places.
The Role permission list offered `warehouse:read:dalam-perjalanan`, a Role save accepted it, and its stock route answered 422.

## Cause

The branch hides the system Warehouse in every reader it knew (ADR 0009 decision 4). The merge of origin/main
(PR #391) added three new `warehouses` readers. The conflict resolution checked only the conflicting files.

## Rule

After a merge of main, grep new readers of each table whose rows the branch hides; apply the filter.

## Guard

The whole-branch CODE review after each merge of main. Grep: `git diff <old main>..<new main> -- apps/api/src | grep -n "warehouse\.\|FROM warehouses"`.

## Evidence

Review record `docs/reviews/2026-11-22-warehouse-transfer-code-branch-r4.md` (B4-F1, B4-F2); fix commit `c60145d52`.
