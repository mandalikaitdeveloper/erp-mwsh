# L504 — Give one column one bound in every contract that writes or reads it

Date: 2026-12-08 · Area: backend · Source: user · Status: active
Keywords: bound, max, percentage, decimal, zod, parse, contract, column

## Symptom

The FG Grouping screen showed "Detail grup gagal dimuat." for some groups, and saves failed. The client parse threw `too_big … maximum 200` on `safety_percentage`.

## Cause

Forecast Others writes `finish_good_forecast_params.safety_percentage` up to 999.99. The group, FG option, and history contracts read the same column with `max(200)`. Each contract had its own literal bound.

## Rule

When two contracts write or read the same column, give them one shared bound constant.

## Guard

`FORECAST_MEMBER_PERCENTAGE_MAX` in `packages/shared/src/forecast/settings/group.schema.ts`, used by the group, FG option, and history schemas and the web inputs. Route test "reads and updates a group whose member safety is above 200". The Others schema still has its own literal; no lint checks bounds per column.

## Evidence

Commits `9dbf4ff9f`, `ed20ef8e6`; plan `docs/plans/2026-12-08-forecast-group-alerts.md`.
