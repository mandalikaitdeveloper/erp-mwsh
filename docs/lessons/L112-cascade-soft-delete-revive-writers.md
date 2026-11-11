# L112 — Grep every writer that revives the parent

Date: 2026-11-11 · Area: backend · Source: security · Status: active
Keywords: soft delete, cascade, restore, deleted_at, revive, import, upsert, paired, trash

## Symptom

The be security review of the FG trash change found F1: `fg/import/bulk/bulk.upsert.ts:104,167` set `deleted_at = NULL` on a trashed FG. The FG came back, but its paired RM stayed in trash.

## Cause

The plan treated the restore endpoint as the only way back from trash. The FG import is a second writer that revives a trashed FG, and discovery did not grep for it.

## Rule

When a soft delete cascades to a child, grep every writer that clears the parent deleted_at, not only restore.

## Guard

None yet in a skill. Follow-up issue #255 fixes the import. Fold the rule into `backend-database` (delete strategy) at the next lessons fold.

## Evidence

`docs/reviews/2026-11-11-fg-trash-paired-rm-be-security.md` (F1); plan `docs/plans/2026-11-11-fg-trash-paired-rm.md`, ledger row `disposition-be`.
