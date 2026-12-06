# Review DESIGN r1 — item stock S7f

Reviewed SHA: `195e0dbcc` · Reviewer: codex:gpt-6-luna effort medium (Orca worker `ctx_6669d0887399`, run `run_79e9bd95a49b`) · Author: claude:claude-opus-5-5

Verdict: REVISE (1 high, 1 medium)

## F1 (high) — API base mismatch between ui.md and api.md
path: docs/modules/warehouse/item-stock/ui.md:1258. evidence: ui.md used `GET /api/app/outlet/item-stock` while api.md defines `/api/app/warehouse/item-stock/outlet`.
Disposition: **accepted**. Fixed in `5665469f1`: every ui.md S7f Elements row names the api.md endpoint; the API bases and the web route base are stated once above the tables.

## F2 (medium) — ledger key extension not specified
path: docs/modules/warehouse/item-stock/flow.md (S7f Ledger changes). evidence: `item-stock-ledger.ts:14-18` types `warehouse_id: string`.
Disposition: **accepted**. Fixed in `5665469f1`: flow.md → S7f Ledger changes item 1 names the present code, the optional key fields, `assertOneLocation`, the key string, the `IS NOT DISTINCT FROM` predicate, the insert columns, and the split of `assertLiveTargets` and `assertNotFrozen`.

Candidate lessons: none new (an "(ARC)" placeholder cell left in ui.md after api.md existed; the S7e pattern already resolves cells in the design commit).
