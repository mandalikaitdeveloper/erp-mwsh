# L669 — Restore a production dump clone as the Prisma user

Date: 2026-12-28 · Area: backend · Source: verify · Status: active
Keywords: pg_restore, createdb, owner, sequence, rehearsal, migrate deploy, clone, 25P02

## Symptom

The PU4 and PU5 rehearsals failed in `migrate deploy` at migration `20261230000100` with "current transaction is aborted". The log showed the first error: "sequence must have same owner as table".

## Cause

The clone was created and restored by the OS database user. The migration ran as the Prisma user. That user did not own the restored sequences, so the ALTER of a table with a sequence failed.

## Rule

Create and restore a rehearsal clone as the Prisma database user, not as the OS user.

## Guard

The rehearsal script runs `createdb -O <prisma user>` and `pg_restore -d "$URL"` with the Prisma URL. The purchase plans name this step in their rehearsal task.

## Evidence

PU5 ledger rows T40 and T41 (`docs/plans/2026-12-28-purchase-payment.md`); PU4 T7 rehearsal `5ed5a90e34`.
