# CODE review r1 — purchase-po-supplier-search-sql

Stage: CODE (branch, Fast tier) · Round: 1 of cap 5 · Reviewed commit: `ae0466f9f7b80c1b67c51520f0c7538aa09ac9cf`
Reviewer: Codex CLI `gpt-6-luna`, effort medium, `-s read-only` (roster of the plan; builder: Claude Code, another model family)
Verdict: REVISE → disposition below; the loop ends with the author's rejection (see Disposition)

## Findings

- F1 medium, API4 — `po.service.ts:489`: a broad search still loads every matching supplier id (inside the category scope) into JavaScript as one `int[]`; the plan's expected result says only the PO page of ids crosses into JavaScript. The reviewer asks for a design with no unbounded id list and a T9 assertion of no lookup and no `int[]`.

## Disposition

F1: **rejected as designed (plan Fallback B)**, with measured evidence. The plan (`docs/plans/2026-11-20-purchase-po-supplier-search-sql.md`, Design) says: "Fallback B, only when A fails the planner assertions: keep the lookup, and add the category SQL to it." A failed them:

| Variant | Result (`purchase-index-plans.test.ts`) |
|---|---|
| A: `matched_suppliers AS MATERIALIZED` + `supplier_id IN (SELECT id FROM matched_suppliers)` | 2 fail: Seq Scan `purchase_orders`, 20,000 rows, in the supplier-name selective case (execution 15.8 ms vs index plan) and in "selective search has no large scans" (no supplier match) |
| A': same CTE + `supplier_id = ANY(ARRAY(SELECT id FROM matched_suppliers))` | the same 2 fail, same Seq Scan |
| B: separate lookup, scoped by category (committed) | 265 pass, 0 fail |

Never weaken a planner assertion (AGENTS.md → Testing policy), so B stays. The T9 assertion changed from "no lookup" to "one lookup, scoped by category": the lookup is now bounded by the viewer's category scope, as before it matched every supplier name.
Residual risk, accepted: a very broad name search inside the scope still sends many supplier ids as one `int[]`. The supplier table is a small master list (100 rows in the fixture); the planner-safe plan matters more. Follow-up for the user: a per-search cap or a supplier-id range probe, only with a measured need.

Candidate lessons: none (the plan anticipated this outcome).
