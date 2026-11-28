# L337 — Decimal quantity uses formatQuantity

Date: 2026-11-28 · Area: frontend · Source: browser · Status: active
Keywords: formatNumber, formatQuantity, decimal, RM, quantity, display, rounding

## Symptom

Live QA and a code read found a display defect. RM issuance quantities rendered 1.25 as "1". It happened in the list, the rekap, and the Catat total.

## Cause

The screens used `formatNumber` (`apps/web/src/lib/utils/index.ts:51-54`). That function shows no fraction digits. BR5 allows two decimals for RM. The first fix then rebuilt the formatter locally instead of calling `formatQuantity`.

## Rule

Format a decimal quantity with formatQuantity; formatNumber drops every fraction digit.

## Guard

`apps/web/src/test/item/issuance/ui/issuance-qa-fixes.test.tsx` and `catat-page.test.tsx` (RM 1,25); `formatIssuanceQty` calls `formatQuantity` (DRY fix).

## Evidence

QA report QF3; fix commits c59f25b23, e21897468, and the DRY refactor commit.
