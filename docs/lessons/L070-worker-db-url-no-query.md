# L070 — Worker DATABASE_URL without a query string

Date: 2026-11-03 · Area: tooling · Source: execution · Status: active
Keywords: zsh, glob, DATABASE_URL, allowedTools, worker, prisma, migrate

## Symptom

The contract worker of `forecast-buffer` stopped at T1 phase B. `env DATABASE_URL=postgresql://…/flamboyan_fbuf_contract?schema=public bunx prisma migrate deploy` failed with `zsh: no matches found` (exit 1). The quoted form needed a prompt that headless mode cannot answer. Earlier, Claude CLI 2.1.316 also warned that the `transports.md` rules `Bash(env DATABASE_URL=* bunx prisma …)` put a wildcard before the subcommand.

## Cause

zsh treats `?` in an unquoted word as a glob and fails when nothing matches. The allow rule must match the exact command string, so the worker can neither quote the URL nor drop the `?`. The URL came from `.env.test`, which carries `?schema=public`; Postgres uses `public` by default, so the query string is not needed.

## Rule

Give a headless worker database URLs without a query string; zsh globs the ? and the exact allow rule fails.

## Guard

`orchestrator/references/transports.md` §2 Workers: the allow list names one exact rule per track URL, and the URLs carry no query string.

## Evidence

`/tmp/forecast-buffer/contract-b.out` (checkpoint report); plan `docs/plans/2026-11-03-forecast-buffer.md` ledger, contract launch rows.
