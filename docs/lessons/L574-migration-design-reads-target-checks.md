# L574 — A data-move design reads every CHECK of the target rows

Date: 2026-12-17 · Area: backend · Source: build · Status: active
Keywords: migration, script, check, owner, identity, lead_time, item_id, adr-0029, s12

## Symptom

The S12 design said the script fills `item_id` and keeps the old key until S12d. Workers found three target rules the
design had missed: CHECK `*_owner_check` (`num_nonnulls(<old key>, item_id) = 1`) on 22 tables, CHECK
`*_identity_check` that allows `item_id` only on `stock_domain` ITEM, and CHECK `item_suppliers_lead_time_check`
(4 development rows with lead time 0 rolled the first rehearsal back). The DESIGN review approved the design.

## Cause

The design read the unique keys and the FKs of the target tables, not their CHECK constraints. `schema.prisma` does not
show CHECKs, and ADR 0029 item 3 states the owner rule only in prose.

## Rule

Before a design moves rows into existing tables, list every CHECK and trigger of each target table from the migrations
(`grep -n "CHECK" apps/api/prisma/migrations/*/migration.sql` per table) and map each one to a blocker or a write rule.

## Guard

The S12a dry run lists one blocker per target rule (`docs/modules/item/release/data.md` §4) and the rehearsal on a
development clone runs the real apply (plan T10). No script check yet.

## Evidence

Plan `docs/plans/2026-12-17-item-s12a-migration-script.md` ledger (T6, T10, T12 reports); README Clarifications Q21, Q22.
