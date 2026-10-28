# L061 — Fit every new lock into one global order

Date: 2026-10-28 · Area: database · Source: review · Status: active
Keywords: lock, deadlock, D14, writer, order, advisory, review

## Symptom

The wo-single-approval design review found a deadlock or an unserialized writer in rounds 27–31.
Each fix added one lock for the case the reviewer named. The next round found another writer with
the opposite order. Examples: period finalize locks in `rm_id` order. Draft create and replace lock
supplier, then RM, then warehouse. Draft replace locks the PO supplier first. The supplier import
workers wrote categories without any lock.

## Cause

Each fix added a lock for one reported pair of writers. The author did not list every writer of
the locked table. So the new lock reversed the order of a writer that the fix did not read.

## Rule

Before you add a lock, grep every writer of that table and fit all of them into one order.

## Guard

Fold target: `.agents/skills/backend-database/SKILL.md` → transactions and locks.
- Grep the writers of the table: `INSERT INTO`, `UPDATE`, `.update(`, `.upsert(`, `.delete(`.
  Include workers.
- Write one global order in the `SOP decisions` row D14 of the module README.
- For writers in several tables or modules, use one advisory lock as the first statement
  (`src/lib/rbac/locks.ts` pattern).

## Evidence

`docs/reviews/2026-10-28-wo-single-approval-design-r27.md` through `-r31.md`. The final design
uses the advisory lock `SUPPLIER_CATEGORY` (README BR18) and one global order (README D14).
