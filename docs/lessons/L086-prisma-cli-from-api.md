# L086 — Run Prisma from apps/api

Date: 2026-11-06 · Area: tooling · Source: execution · Status: active
Keywords: prisma, bunx, COMMAND_MOVED, migration status, apps/api, worker, cwd

## Symptom

`bunx prisma migrate status --config apps/api/prisma.config.ts` from the worktree root answered
"[CLI.COMMAND_MOVED] `migrate status` has been replaced". The same command from `apps/api` works.

## Cause

The repo root resolves a newer Prisma CLI than the pinned `prisma` 7.9.1 of `apps/api/package.json`.

## Rule

Run every Prisma CLI command from apps/api; from the repo root bunx resolves another Prisma version.

## Guard

`.agents/skills/orchestrator/references/transports.md` §2 Workers: launch a Prisma worker with its working directory in `apps/api` and `--add-dir <worktree root>`. The T1 phase B worker without that flag could not read the plan or `data.md`.

## Evidence

Plan `docs/plans/2026-11-05-prodev-new-launching.md`, T1 phase B launch (2026-11-06).
