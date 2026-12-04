# DESIGN review r1 — item stock (S7a, S7b, S7d)

- Reviewed commit: 7a96c5353
- Reviewer: codex:gpt-6-luna, effort high, Orca worker, detached review worktree `item-stock-review`, `git status` clean before and after each slice
- Author: claude:sonnet (Orca worker), positions SA and ARC (Mikael)
- Slices: A = README.md + product-context.md + modules/README.md; B = api.md, data.md, flow.md; C = ui.md
- Round verdict: REVISE (A, B, C each one medium); all three ACCEPTED

## Slice A — REVISE

- id: A-F1
  severity: medium
  rule: S11
  path: docs/modules/warehouse/item-stock/flow.md:204
  evidence: flow.md names a UUIDv5 of import_id and item_id as the movement key; api.md:89 names the import_id itself as the UUID key of the import; api.md:118 names the derived UUIDv5; data.md:51 types the column `uuid`. The design does not separate the execute key of the import from the per-row movement key, so replay and persistence read two ways.
  fix: Separate the import-level execute key from the per-row movement key, and state the stored UUIDv5 format in the uuid column.
  Disposition: ACCEPTED. Checked flow.md:204, api.md:89 and :118, data.md:51. Fix: state in api.md, flow.md, data.md that (1) the execute of one import is idempotent by `import_id` (the Redis marker and the BullMQ jobId; nothing stored in the movement table), and (2) each movement row stores `idempotency_scope = ITEM_STOCK_IMPORT`, `idempotency_key = UUIDv5(namespace, import_id + ":" + item_id)` as a canonical lower-case UUID in the `uuid` column, and `request_hash`; name the namespace constant.

## Slice B — REVISE

- id: B-F1
  severity: medium
  rule: S11
  path: docs/modules/warehouse/item-stock/data.md:88
  evidence: line 88 sets `@@unique([document_id, idempotency_key])`, but the ItemStockDocumentAttachment model has no `idempotency_key` column, and the ERD (lines 43-51) lists no such field. The old `StockDocumentAttachment` (apps/api/prisma/schema.prisma:1534-1548) stores `idempotency_key` and `request_hash` for that unique key. Two retries of one upload cannot be matched.
  fix: Add `idempotency_key` and `request_hash` to the model and the ERD and describe the hash scope, or drop the unique/idempotency claim.
  Disposition: ACCEPTED. Checked data.md:88 and the ERD. Fix: add both columns to the model, the ERD, the normalization row, and the all-or-none CHECK; define `request_hash` (file name, size, content hash) and the replay answer in api.md, as the old attachment does.

## Slice C — REVISE

- id: C-F1
  severity: medium
  rule: -
  path: docs/modules/warehouse/item-stock/ui.md:49
  evidence: the Screens row says "every step; the preview of the item import needs only read, ASSUMPTION A15", while README.md:532 (A15 accepted) and api.md:37-40 require the write key for every import step including the preview reload; the permission matrix agrees with write.
  fix: Remove the stale parenthetical; state that every import step, the preview reload included, needs the type's write key.
  Disposition: ACCEPTED. Checked ui.md:49. Fix: reword the parenthetical so it no longer reads as a rule of this screen (every step needs `…:write`; contrast with the item import only if it stays clearly a comparison, or drop it).

## Candidate lessons

- A-F1 and B-F1: an idempotency claim needs its stored key column and format in data.md and api.md together (L245 already says "design the key"); no new lesson unless the fix shows a new cause.
