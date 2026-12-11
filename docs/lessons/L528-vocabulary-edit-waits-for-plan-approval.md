# L528 — A vocabulary edit in product-context waits for the plan approval

Date: 2026-12-11 · Area: process · Source: branch-finish §1 (termin-tracking S1) · Status: active
Keywords: plan gate, planning paths, product-context, vocabulary, feature-design, C12, check:plan-gate, ADR 0018

## Symptom

`bun run check:plan-gate` failed at branch finish: `270e800 docs(purchase): design termin-tracking S1: docs/product-context.md
changed before the plan is approved`. The design commit added two vocabulary rows ("Pembayaran (PO)", "Bayar Lunas").

## Cause

`feature-discovery` coverage C12 says "feature-design adds them to docs/product-context.md", but the planning paths of
`scripts/check-plan-gate.ts:21-29` do not include `docs/product-context.md`. The orchestrator followed C12 in the design commit.
A fix after the fact rewrites the branch history and breaks every SHA in the ledger and the review records.

## Rule

Write new vocabulary rows into the module docs during design; copy them to product-context after the plan approval.

## Guard

None yet. Follow-up: a `docs/` branch aligns `feature-discovery` C12 (or `feature-design` step 5) with the planning paths of ADR 0018,
or adds `docs/product-context.md` to them; that change needs a reviewer of another model family (flow §2.0).

## Evidence

`bun run check:plan-gate` output at `553e93e4e`; draft PR of `feature/purchase-termin-tracking`.
