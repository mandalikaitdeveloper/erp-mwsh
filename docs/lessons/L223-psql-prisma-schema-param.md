# L223 — Strip schema param for psql

Date: 2026-11-22 · Area: tooling · Source: execution · Status: active
Keywords: psql, DATABASE_URL, schema, invalid URI query parameter, prisma, development data

## Symptom

During feature discovery, `psql "$DB"` with the `DATABASE_URL` of `apps/api/.env` failed with
`psql: error: invalid URI query parameter: "schema"`. The development data query needed a retry.

## Cause

The Prisma URL ends with `?schema=public`. Prisma reads that parameter; libpq accepts only its own
URI parameters and refuses the whole URL. The agent assumed the Prisma URL was a plain libpq URL.

## Rule

Remove the Prisma schema query parameter from DATABASE_URL before you pass the URL to psql.

## Guard

`docs/conventions/discovery.md` §1 item 6: read the development data with `psql` after you remove the
`schema` parameter.

## Evidence

Session 2026-11-22, branch `feature/stock-opname-gudang`, discovery of
`docs/modules/warehouse/stock-opname/`. The retry with
`sed 's/[?&]schema=[^&]*//'` on the URL returned the Warehouse rows.
