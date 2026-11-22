# L225 — Design against the input guards of a reused primitive

Date: 2026-11-22 · Area: process · Source: review · Status: active
Keywords: design, primitive, guard, empty, postStockEntries, edge-case, review

## Symptom

The DESIGN review r1 of the stock opname found F1 (medium). The posting design called
`postStockEntries` with one entry per item with a difference. An opname without any difference
then sends an empty list, and the helper throws `RangeError`.

## Cause

The author read the balance logic of the helper but not its input guards. The guard at
`apps/api/src/lib/stock-ledger.ts:240` refuses an empty list. No discovery step asked for the
guards of a reused function.

## Rule

Before a design reuses a lib primitive, read its input guards and design each edge case they refuse.

## Guard

`docs/conventions/discovery.md` §1 item 4: before a design reuses a shared function, read its
input guards and design each refused case.

## Evidence

Review file `docs/reviews/2026-11-22-stock-opname-design-r1.md` (F1). Fix commit `fa5e6f0c1`,
branch `feature/stock-opname-gudang`.
