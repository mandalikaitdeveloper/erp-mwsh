# L182 — prisma format realigns unrelated models

Date: 2026-11-17 · Area: database · Source: execution · Status: active
Keywords: prisma, format, schema.prisma, diff, worker-spec, surgical

## Symptom

The act-as T4 phase A worker ran `bunx prisma format`, as its spec asked. The schema diff then also changed the column alignment of `ForecastSetting`, `SupplierMaterial`, and `RMForecast`, three models outside the change.

## Cause

`prisma format` formats the whole `schema.prisma`. Several existing models are not in formatter alignment, so any run rewrites them. The orchestrator wrote "format only this schema file" in the spec and assumed the command was local to the edit.

## Rule

Never ask a worker to run prisma format; it realigns unrelated models. Run prisma validate only.

## Guard

None yet. The worker spec of this plan now asks for `prisma validate` only. A skill line in `backend-database` and the orchestrator worker spec needs its own `docs/` branch and a reviewer.

## Evidence

Orca dispatch `ctx_071e4225e5f0` (2026-11-17), the worker's own report, and the escalation that asked to run `git checkout` on the schema. The user allowed it in the worker terminal; the final diff touches only `Division`, `Account`, and `ActAsGrantDivision`.
