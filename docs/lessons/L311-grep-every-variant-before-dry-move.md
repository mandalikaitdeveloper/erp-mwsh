# L311 — Grep every variant before DRY

Date: 2026-11-25 · Area: process · Source: review · Status: active
Keywords: dry, duplicate, helper, variant, hasMaxDecimals, hasTwoDecimals, inventory, discovery

## Symptom

PLAN review r1 F1 (medium): the T9 inventory listed six schemas with a local `hasMaxDecimals` and missed three copies named `hasTwoDecimals` (`qc/incoming`, `warehouse/stock-opname`, `purchase/po`).

## Cause

Discovery searched for the name of the first helper it found. The same body, `Number(value.toFixed(n)) === value`, existed under a second name and inline.

## Rule

Before a DRY move, grep every variant name and body pattern of the helper, not only its first name.

## Guard

`docs/conventions/discovery.md` §4 (L311 line). The T9 Verification searches the body pattern `toFixed\(` as well as the names.

## Evidence

`docs/reviews/2026-11-25-rounding-primitives-guard-plan-r1.md` F1; plan T9 row; commit `3660fccab`.
