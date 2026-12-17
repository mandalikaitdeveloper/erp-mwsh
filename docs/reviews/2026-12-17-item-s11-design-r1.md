# DESIGN review r1 — item s11 integration

Reviewer: codex:gpt-6-luna, effort medium (BRIEF roster, user 2026-12-17), Orca run `run_09835bba8f52`, 2 slices.
Reviewed commit: `78161da43`. Fix commit: `87a823852`.

| Slice | Dispatch | Verdict |
|---|---|---|
| A (README, ui.md) | `ctx_e39ea0484767` | REVISE |
| B (api.md, data.md, flow.md) | `ctx_8e190d550180` | REVISE (partial coverage: shared schemas, catalog and outlet services, BR16 writers, rule catalog not read) |

| Finding | Severity | Disposition | Fix |
|---|---|---|---|
| A-F1 preview 409 vs error row | medium | accepted | BR16 splits preview (200, error row) from post and cancel (409); AC25 new; ui.md row clarified |
| A-F2 AC18/AC19 rollback evidence | medium | accepted | AC18 two refused lines, no header and no movement; AC19 asserts `applied`, balances, one header |
| A-F3 old incremental and malformed cursor | low | accepted | AC5 covers old full, old incremental, malformed, on feed and outlet stock |
| A-F4 Rollout misses category and 422 | low | accepted | Rollout lists item categories, 422 on old status and old cursor |
| B-F1 scope width not proven | high | accepted as evidence gap | data.md cites `IntegrationClient.id @default(uuid())` (36) and the column `VarChar(64)` |
| B-F2 per-line group API incomplete | high | accepted | flow.md Ledger change 2 (insert line, document-link guard) and 3 (two entries of one key; ledger test first); AC26 new |
| B-F3 conflict mapping path | medium | accepted | flow.md names the catch in `postStockDocument` and how it tells the ledger conflict from the header replay |

Candidate lessons: none yet (no author mistake confirmed beyond missing detail; B-F2 point 3 may become one if the ledger test fails).
