# L693 — Destructure a Pick parameter before a spread

Date: 2026-12-30 · Area: frontend · Source: review · Status: active
Keywords: typescript, Pick, spread, structural typing, fallback, select, duplicate key

## Symptom

Live QA showed joined labels in the Unit trigger of the Estimasi Pembelian page ("FP ImportFP LocalFP Import…"), and React warned about duplicate keys such as `RM_GROUP::FFO`.

## Cause

`fallbackUnitOptions(period: Pick<PurchaseEstimateSearch, "month" | "year">)` built each option as `{ kind, key, ...period }`. The page passed the whole search object, which also holds `kind` and `key`. TypeScript accepts the wider object, and the spread overwrote the key of every fixed option with the searched key.

## Rule

Destructure the fields of a Pick-typed parameter; never spread it, because a caller can pass a wider object.

## Guard

The UI test `purchase-estimate-filters.test.tsx` renders the fallback options and then the API options and asserts one trigger label and no duplicate-key warning. Code review: a spread of a `Pick<...>` parameter is a finding.

## Evidence

Commit `9a56110bb0`; review `docs/reviews/2026-12-30-ppic-purchase-estimate-code-live-qa-fix-r1.md`.
