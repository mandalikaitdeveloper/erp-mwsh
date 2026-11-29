# L353 — A design that copies an old screen behavior can copy a rule violation

Date: 2026-11-29 · Area: process · Source: review · Status: active
Keywords: design, copy, old behavior, L327, FA10, client compute, price, exchange rate, rule catalog

## Symptom

Item S2 `ui.md` copied the "≈ Rp" hint of the old RM supplier table (`rm-supplier-table.tsx:141,207`): the browser converted a foreign-currency
price to IDR with the exchange rate. The DESIGN review (2 rounds) and the PLAN review approved it. The fe CODE review r1 found it as a high
finding: FA10 forbids computing a price on the client (`.agents/skills/frontend-dev-flow/references/rules.md:29`).

## Cause

L327 tells discovery to list each old behavior from code as a BR or a non-goal. It does not tell the author to check the copied behavior against
the rule catalogs. The old RM code predates FA10, so "it exists today" was read as "it is allowed".

## Rule

Check each copied old screen behavior against the rule catalogs; a violation becomes a non-goal or a fix.

## Guard

Next fold: add this check to the L327 line of `.agents/skills/feature-discovery/SKILL.md` step 2 and to the DESIGN checklist of
`.agents/prompt-review.md` (a workflow-docs change with its own review). Until then this lesson is read at `lessons-learned find`.

## Evidence

`docs/reviews/2026-11-29-item-purchase-code-fe-r1.md` (F1a-2); fix `08d49100e` on `feature/item-fg-purchase-fe`; `ui.md` updated in `0ae721fe3`.
