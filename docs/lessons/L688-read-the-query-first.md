# L688 — Read the query first

Date: 2026-12-29 · Area: docs · Source: execution · Status: active
Keywords: ringkasan, masuk, stock summary, replacement, report, tab map, query, posting group, opname, BA, go-live, discovery

## Symptom

The go-live plan said that the column "Masuk" of Ringkasan gives the output of a month, as the tab `PRODUCTION OUTPUT` does. The plan was Ready, and a draft PR was open. The discovery of the reports then showed that the column also holds stock adjustments, opname gains, and returned goods.

## Cause

The name of the column and the text of the screen were read, but not its query. No total was compared with the sheet.

## Rule

Before a plan names a screen as the replacement of a report, read its query and compare one real total.

## Guard

none yet. A line in `feature-discovery` step 2 is a follow-up.

## Evidence

`apps/api/src/modules/application/warehouse/stock/stock-read.shared.ts:403-429`. The tab map of `docs/modules/production/go-live/README.md`, before and after 2026-12-29.
