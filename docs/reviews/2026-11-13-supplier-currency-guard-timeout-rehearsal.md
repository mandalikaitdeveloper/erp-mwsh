# Guard migration timeout recovery rehearsal

Scope: disposable clone `flamboyan_supplier_currency_timeout_rehearsal_test` only.
Runtime: Bun 1.3.14, Prisma 7.9.1, local PostgreSQL.
Migration: `20261113090000_supplier_material_currency_guard`.

## Setup

The clone came from this worktree's isolated development database.
The probe restored the original fill trigger and removed only the clone's guard migration record.
A probe link stored USD and price 12.3456 under an IDR supplier.
A second connection held a ROW EXCLUSIVE table lock during deployment.
No shared database or production deployment was used.

## Results

| Step | Exit | Evidence |
|---|---|---|
| Deploy while the table lock is held | 1 | Returned after 5485 ms with `current transaction is aborted` |
| Inspect the failed deployment | 0 | Failed migration record exists; fill trigger remains; link stays USD and 12.3456 |
| Release the table lock and retry deployment | 1 | P3009 refuses the unresolved failed migration |
| Resolve the guard migration with `--rolled-back` | 0 | The failed migration is marked rolled back |
| Deploy again | 0 | The guard migration applies successfully |
| Inspect the recovered deployment | 0 | Fill trigger absent; link stays USD and 12.3456 |

## Diagnosis

The explicit transaction preserves data and schema on the blocked DROP TRIGGER.
Prisma reports the aborted transaction instead of the initial lock-timeout message.
The first probe expected the initial message and stopped at that assertion.
The second probe checked elapsed time, rollback state, and the complete recovery sequence.
No additional lesson: this probe resolved an explicitly uncertain review finding through observed behavior.

## Recovery command

Run from `apps/api` with the same explicitly selected deployment database:

```text
bunx prisma migrate resolve --rolled-back 20261113090000_supplier_material_currency_guard
bunx prisma migrate deploy
bunx prisma migrate status
```

Use this sequence only after confirming the failed guard transaction rolled back.
The module README lists the prerequisite checks before these commands.
