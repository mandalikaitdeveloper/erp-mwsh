# DESIGN review r1 — back-merge QC final decision (#995) into staging

Reviewed SHA: f40a476bc · Reviewer: codex:gpt-6-luna, effort medium (Orca worker, detached review worktree) · Author: claude:opus-5-5 · Date: 2026-12-21

## Reply

Verdict: REVISE
Summary: Design leaves migration data mappings incomplete and contains incompatible stock and enum assumptions. Several proposed operations violate main's existing CHECK constraints or lose links to posted ledger movements.

Findings:
- id: F1
  severity: high
  rule: D13
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:174-179
  evidence: Target qc_handovers requires NOT NULL handover_number, source_warehouse_id, destination_warehouse_id, occurred_on, created_by, and created_by_id (main schema QCHandover). DRAFT source rows have null penyerahan_number and destination_warehouse_id by migration 20261215100000 lines 28-42 and CHECK at 144-146. Source DRAFT lines also have qty NULL (schema lines 4186-4190), while target qc_handover_items.qty is NOT NULL (main schema lines 3927-3936). Plan says move every document and line but defines no destination/quantity for DRAFT; precheck requiring a destination would reject valid DRAFT rows.
  fix: Define auditable deterministic DRAFT mapping, including destination and line qty, or explicitly exclude/delete only eligible DRAFT data with user-approved retention semantics; add migration cases for NULL source fields.
- id: F2
  severity: high
  rule: D13, S13
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:176-179
  evidence: Source posted lines have distinct posting_group_id and reverse_posting_group_id per line (migration 20261215100000 lines 95-99); target has one unique receive_posting_group_id and one reverse_posting_group_id per document (main schema lines 3898-3903). Selecting first line's group loses document linkage for other item movements, and source REVERSED line groups likewise cannot all be represented. Main's target CHECK requires nonnull receive group for RECEIVED/REVERSED and received_at/surrendered_by_id (20261216094251 migration lines 171-176); migration must prove every mapped source satisfies it. Target also has unique handover_number, so blindly retaining submitted numbers needs collision precheck.
  fix: Preserve each source movement group via explicit mapping table or compatible per-line columns/document linkage; define reversal linkage; precheck target number collisions and all target CHECK/FK conditions.
- id: F3
  severity: high
  rule: D13
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:56,178
  evidence: Main's stock_place CHECK is stock_place IS NULL OR stock_place = QC_WAREHOUSE OR handed_over_qty = 0 (20261216094251 migration.sql:206-209). BR11's post-migration update sets DESTINATION for a previously handed-over lot, where handed_over_qty is normally positive; update violates CHECK before completing. Updating stock_place alone also conflicts with the proposed rationale that item balance is source of truth.
  fix: Reconcile this CHECK in an explicitly reviewed migration before BR11 update, or derive a compatible backfill that does not mark handed-over lots DESTINATION; preserve intended main invariant.
- id: F4
  severity: high
  rule: S11, D08
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:164-168,181
  evidence: Adapter converts and sums multiple lot entries into one item-stock key, then drops zero sums (lines 164-166). This can erase per-lot movement provenance needed by receipt/reversal, audit links, and lot stock_place updates. The specified context only retains one group per document action (line 166), while item ledger requires idempotency scope plus request_hash in the same transaction for stock posts (item-stock-ledger.ts:56-65; rules S11); a per-lot key alone does not define actor scope, payload hash, or replay result. Existing postReceipt needs stable receipt/reversal quantities and FG mapping per handover item (main handover.shared.ts:143-162).
  fix: Specify adapter output-to-line mapping and retained per-lot group/movement links; define scoped key, canonical request hash, replay/conflict behavior, and transaction boundary for script and all migrated callers.
- id: F5
  severity: high
  rule: D03, D08
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:166-168,181
  evidence: Lock order says warehouse then items but omits document, incoming, and lot locks already held by main receipt flow (main penyerahan.service.ts:502-505) and the QC migration's cross-writer order. It also says opname freeze handled inside item ledger; actual postItemStockEntries requires caller to lockItemStockWarehouse first, and freeze rejection occurs in posting primitive after replay check (item-stock-ledger.ts:8-12, 220-227); assertWarehouseNotFrozen remains necessary for release-step's preflight semantics and planRelease reporting (main release-step.shared.ts:78-96, 111-122). No explicit freeze race or script behavior is designed.
  fix: Give full global lock order including document/incoming/lot/warehouse/item rows and foreign-key locks; state how one-off plan/report and posting coordinate with opname, and prove adapter locks each unique id in stable order.
- id: F6
  severity: high
  rule: S12, D13
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:59,181
  evidence: BR14 calls quantity undecided without defining source of truth or predicate. Main data model has separate accepted, hold, reject, allocated, handed_over, and issue/return quantities; staging direct QC helpers can post GOOD/REJECT and QC item paths include issue, return, settlement, and reversal. A per-lot script that blindly posts GOOD−/HOLD+ can move already decided or issued/rejected quantities, underflow GOOD, mismatch qc_lots counters, and cannot establish idempotency merely from a key unless persisted request/result replay exists. AC6 tests only one simple incoming and misses those states.
  fix: Define exact eligible quantity as formula and authoritative row locks; enumerate excluded partial REJECT, direct, issued, returned, released, and reversed cases; persist one idempotent posting per lot and assert ledger plus lot counters before/after.
- id: F7
  severity: medium
  rule: D07, G12
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:157-158,185-186
  evidence: A1 keeps S4-2c Prisma enum values while plan says main's QC enums win and main's wire contract wins. Staging packages/shared/src/enums.ts:169-171 includes PENYERAHAN_POSTED/REVERSED and ISSUE_RELEASED/ISSUE_RELEASE_REVERSED; main's shared enum has no such values. Main schema's QCAuditEventType also has no ISSUE_RELEASED values, but staging migration 20261215120000 adds them and plan only rebuilds away PENYERAHAN_* (lines 180, 185). Result leaves Prisma/shared parity unspecified and migration target enum ambiguous while dormant qc_issue_releases schema remains.
  fix: State exact final Prisma and shared enum sets, treatment of existing audit rows and dormant release table, and migration sequence for every removed enum value; reconcile parity before approval.
- id: F8
  severity: medium
  rule: D13
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:173-180
  evidence: Plan says rename 12 main migration folders and leave SQL unchanged, but 20261215100000 staging migration has live non-Penyerahan columns and audit enum additions, and 20261215120000 adds release/disposal schema and CHECKs. Design doesn't list all 12 migration names/order or enumerate cross-migration dependencies and conflicts, nor explain how renamed migrations coexist with staging migration IDs and historical applied migration state. Existing source 20261215100000 specifically has non-Penyerahan schema work at lines 15-23 and 108-120, while 20261215120000 adds release_qty CHECK and disposal changes at lines 18-20, 72-92.
  fix: Add exact 12-name old-to-new mapping and dependency order; separate retained staging effects from removed flow; verify every target CHECK/FK/enum transition and applied-history premise before implementation.
- id: F9
  severity: medium
  rule: -
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:13,74,83
  evidence: Success signal says all #995 BR and staging QC item rules pass, while BR5 removes S4-2c exits and AC6 checks only receipt HOLD plus release 404. It does not specify tests for issue posting/returns/settlement/reversal or direct-lot decision and stock behavior after those S4-2c changes; BR5 also calls main final-decision path a QC flow while its behavior is not fully enumerated.
  fix: Add testable acceptance rows for each retained/removed caller and every changed ledger bucket transition; define expected behavior and status/error for each S4-2c route, including direct lots.
- id: F10
  severity: medium
  rule: -
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:20-21,146-160
  evidence: Codebase findings name broad conflict groups but omit path:line for most claims and the design's affected-caller list omits concrete behavior for issue, incoming decision posting, return/settlement, and release-step. Main incoming-decision-posting.shared.ts:24-40 changes HOLD/GOOD/REJECT buckets and distinguishes direct destination posting; main release-step.shared.ts:111-150 moves destination GOOD to QC HOLD. Adapter coverage only describes main Penyerahan calls.
  fix: Add path:line findings and caller-by-caller adapter/behavior matrix for receipt, decision, issue/return/settlement/reversal, release-step, opname, trash, forecast, and tracking.

Coverage: Read AGENTS.md, product context, backend-dev-flow rules, backend-database skill; plan Discovery and Design; current and main item-stock/direct-stock code; main handover, incoming-decision-posting, release-step, handover service; required migration SQL including quality, stock-place required, receipt checks, staging Penyerahan and reject-flow changes; Prisma models and enum values; read-only git state.
Limitations: Did not run tests or migrations. Did not inspect every one of 12 main migration SQL files or every 135 conflict path; conclusions cover requested high-risk migration and caller areas.

## Dispositions

- F1 accepted. DRAFT rows cannot meet the NOT NULL target columns (`20261215100000` `qc_penyerahan_draft_check`). User 2026-12-21: do not move DRAFT; the migration reports the count (BR10).
- F2 accepted. User 2026-12-21: one target document per source line, so each line keeps its own receive and reverse group; number collision precheck added (Design → Migrations 2).
- F3 accepted. Staging already writes `handed_over_qty` (`penyerahan.service.ts:280`, `:348`); BR11 now keeps main's backfill unchanged; AC8 rewritten.
- F4 accepted in part. Lot provenance stays on the #995 document items and lot counters, as on main (the old ledger keyed RM/FG had no lot). The adapter now returns group and movement ids per key and passes the caller's idempotency context unchanged; the script defines scope, key, and request hash.
- F5 accepted. Full lock order written; release-step keeps its freeze preflight through `lib/stock-lock.ts`.
- F6 accepted. BR14 now has an exact predicate, excludes lots with downstream values, updates lot counters and the ledger in one transaction, and is idempotent through the ledger context; AC10 added.
- F7 accepted. Final Prisma and shared enum sets written; `ISSUE_RELEASED*` stay with A1.
- F8 accepted. Old-to-new name map and the dependency check written.
- F9 accepted. Success signal fixed; AC11 (S4-2c routes 404, #995 issue tests on items) and AC12 (release step, freeze) added.
- F10 accepted. Caller matrix with path:line added.

## Candidate lessons

- A data migration design must check every NOT NULL and CHECK of the target against the nullable states of the source (F1). Write after the fix is confirmed.
