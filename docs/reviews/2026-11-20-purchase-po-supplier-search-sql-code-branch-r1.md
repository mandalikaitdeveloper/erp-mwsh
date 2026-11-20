# CODE review r1 — purchase-po-supplier-search-sql

Stage: CODE (branch, Fast tier) · Round: 1 of cap 5 · Reviewed commit: `ae0466f9f7b80c1b67c51520f0c7538aa09ac9cf`
Reviewer: Codex CLI `gpt-6-luna`, effort medium, `-s read-only` (roster of the plan; builder: Claude Code, another model family)
Verdict: REVISE → disposition below; the loop ends with the author's rejection (see Disposition)

## Findings

- F1 medium, API4 — `po.service.ts:489`: a broad search still loads every matching supplier id (inside the category scope) into JavaScript as one `int[]`; the plan's expected result says only the PO page of ids crosses into JavaScript. The reviewer asks for a design with no unbounded id list and a T9 assertion of no lookup and no `int[]`.

## Disposition

F1: **accepted and fixed** after the user asked for the fix. The first answer rejected it under plan Fallback B; that rejection is withdrawn. A and A' failed the planner tests because of a hash join with a seq scan of `purchase_orders`. The fix keeps the supplier match in SQL and forces an index probe:

- `matched_suppliers AS MATERIALIZED` (name `ILIKE` plus the category SQL).
- `supplier_po`: `matched_suppliers CROSS JOIN LATERAL (SELECT * FROM purchase_orders WHERE supplier_id = ms.id OFFSET 0)`, so the planner cannot pull it up. `NOT EXISTS` against `text_po` removes duplicates.
- `text_po`: the four text branches of `matched_ids` joined to `purchase_orders` as before. The supplier branch no longer sits in the id union, which keeps the join estimate small.

Measured (`purchase-index-plans.test.ts`, 20,000 POs):

| Variant | Result |
|---|---|
| A: CTE + `IN (SELECT ...)` | 2 fail, Seq Scan `purchase_orders` |
| A': CTE + `= ANY(ARRAY(SELECT ...))` | 2 fail, same |
| A'': lateral probe in the id union | 2 fail, Seq Scan `purchase_orders` (join estimate) |
| A''': lateral fence on both joins | 265 pass, but broad case 262 ms and 120,262 buffer hits (B: 17 ms, 1,173) |
| B: separate lookup | 265 pass; mid 3.6 ms, selective 0.28 ms, broad 17.3 ms |
| Final: lateral probe in `supplier_po`, text branch unchanged | 265 pass, 0 fail; mid 0.33 ms, selective 0.30 ms, broad 18.5 ms (20,088 hits) |

T9 asserts no separate supplier lookup and no `int[]` parameter (the original assertion). Fix commit: see Ledger. Round 2 checks the delta.

Candidate lessons: a subquery `LATERAL` without `OFFSET 0` is pulled up into a plain join; the planner then ignores the index probe.
