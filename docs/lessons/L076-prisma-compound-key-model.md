# L076 — Check the model of a compound key

Date: 2026-11-05 · Area: database · Source: review · Status: active
Keywords: rm_id_month_year, compound key, findUnique, callers, blast radius, discovery, prisma

## Symptom

The Prodev design listed nine `rm_id_month_year` calls as `RMWorkOrder` callers. Only
`rm-forecast.read.shared.ts:679` reads `RMWorkOrder`. The DESIGN reviewer then found raw SQL
readers of `rm_work_orders` that the list missed.

## Cause

The author grepped the key name and assumed one model. Prisma names a compound unique key after its
fields, so `RMForecast`, `RMSafetyStock`, `RMRecommendationCorrection`, and `RMNeedOverride` share
`rm_id_month_year`. A grep of the key also misses raw SQL on the table.

## Rule

Before you list callers of a Prisma compound unique key, confirm the model of each call; key names repeat.

## Guard

`docs/conventions/discovery.md` §1 item 4 now says: check the model of each compound key call,
and search the table name for raw SQL readers.

## Evidence

`docs/reviews/2026-11-05-prodev-new-launching-design-r1.md` (F1 and the author disposition).
