# Item S12f — DESIGN review r2

- Reviewed SHA: `e37ba648b`; previous record: `2026-12-21-item-s12f-design-r1.md`.
- Reviewer: `codex:gpt-6-luna`, effort medium, `cli` row `codex exec -s read-only`, `CODEX_HOME=~/.codex`; four slices in
  parallel in one detached scratch worktree; `git status --short` empty before and after.
- Slices: A-delta (fixes of r1 on the diff `493ec9268..e37ba648b`), B (data.md §9 against the schema, again: r1 B
  stopped unread), C1 (stage order, two readers), C2 (LEGACY readers). Every slice finished its reading.

## Slice ad

Verdict: REVISE  
Summary: [Certain] AC63–AC66 address A1, A2, and B1, but AC64 conflicts with data.md §9: deleted attachments must not be copied, while AC64 says dry run lists one. The delta also leaves ambiguity about testing the condition document’s retained fields.  
Findings:
- id: AD1
  severity: medium
  rule: -
  path: docs/modules/item/release/README.md:359
  evidence: AC64 uses one live attachment and one deleted attachment, then requires the dry run to list the deleted attachment. data.md §9 says a deleted attachment “is not copied; the dry run lists it.” AC64’s expected outcome does not clearly distinguish listing from copying, while it requires the target document to have “one attachment.”
  fix: State explicitly that target has only the live attachment, and dry-run output lists the deleted attachment without copying it.
Coverage: `review-e37ba648b.diff` (all supplied diff); `docs/reviews/2026-12-21-item-s12f-design-r1.md` (A1, A2, B1 findings and dispositions); `docs/modules/item/release/README.md` lines 1–150; `docs/modules/item/release/data.md` lines 225–350.  
Limitations: Could not validate catalog object names or AC numeric fixtures against schema, migrations, or clone data; request restricted review to read-only commands and no Git, and slice files did not include those definitions.
## Slice b2

Verdict: REVISE
Summary: [Certain] Section 9 migration plan does not show that transferred legacy lines will satisfy current ITEM checks. Control totals also leave some loss or duplication undetected.
Findings:
- id: B21
  severity: high
  rule: -
  path: docs/modules/item/release/data.md:261
  evidence: Plan sets converted transfer lines to `stock_domain` ITEM and says `reserved_qty` stays 0. Existing `stock_transfer_items_item_condition_check` rejects non-GOOD ITEM lines unless item type is FG and condition is REJECT or RETURN. `stock_transfer_items_reserved_check` permits zero; reserved quantity itself is not the blocker. No blocker covers a legacy transfer line that violates the item-condition rule.
  fix: Add dry-run blocker for transfer item-condition violations, or define a verified conversion that satisfies the CHECK and preserves document meaning.
- id: B22
  severity: medium
  rule: -
  path: docs/modules/item/release/data.md:273
  evidence: `history_documents:<kind>` and `history_document_lines:<kind>` compare aggregate counts only. Equal counts can hide one dropped row and one duplicated row. No per-row identity or content reconciliation is specified for converted opname/transfer lines or copied condition documents.
  fix: Add source-to-target identity and content reconciliation, including duplicate detection, for each converted row and copied document.
Coverage: `docs/modules/item/release/data.md` §9 and §10; `apps/api/prisma/schema.prisma` models FGStock, RMStock, StockMovement, StockConditionDocument, StockDocumentAttachment, StockTransfer, StockTransferItem; migration CHECK definitions for opname identity/period and transfer identity/reserved.
Limitations: Read-only request constrained command set and 150-line chunks. Could not finish reading every requested model or CHECK body, including `StockOpname`, `StockOpnameItem`, item condition-document and attachment models, receipt model, and transfer item-condition/outlet CHECK bodies.
## Slice c1

Verdict: REVISE  
Summary: [Certain] Flow names required stage order and preserves both reader responses. [Certain] Actual warehouse guard and integration service still read legacy movement table, so removal needs timing and behavior detail.  
Findings:
- id: C11
  severity: medium
  rule: -
  path: docs/modules/item/release/flow.md:169
  evidence: After column says integration key check reads `item_stock_history_movements` and `item_stock_movements`; current service queries `stock_movement` and `item_stock_movement` at `stock-document.service.ts:160–163`. Flow says cutover window stops writers, but does not specify when this reader change ships relative to script.
  fix: State integration reader deploy timing and ensure it can answer from both legacy and item tables until migration completes, or specify an enforced read outage during cutover.
- id: C12
  severity: medium
  rule: -
  path: docs/modules/item/release/flow.md:168
  evidence: After column says warehouse guard reads first `item_stock_history_movements` row; current guard still checks `stockMovement` at `warehouse.service.ts:109–113`. Release order says migration deploy precedes script, but does not say when the guard switches or how it preserves old history evidence during transition.
  fix: Specify guard deploy timing and retain legacy lookup until history copy completes, or define an enforced write/read lock covering role changes until script completion.
Coverage: `flow.md` §6 lines 137–174; `stock-document.service.ts` lines 136–175; `warehouse.service.ts` lines 96–125; `data.md` §9 FK columns for history movements, condition documents, correction self-FK, receipt link, lines 238–294.  
Limitations: Read-only requested commands only. Did not inspect other sections, schema, migrations, or tests.
## Slice c2

Verdict: REVISE
Summary: [Certain] Readers after S12f table undercounts remaining product readers of frozen tables and `stock_domain` LEGACY. Listed readers miss stock opname count/decision and transfer service paths that still branch on LEGACY.
Findings:
- id: C21
  severity: high
  rule: BR34
  path: docs/modules/item/release/flow.md:164
  evidence: Table says opname reads only ITEM path after S12f, but `count.service.ts:89` says LEGACY plan stays readable as history; `decision.service.ts:80` says LEGACY opname stays readable as history. Both are product readers of LEGACY records absent from table.
  fix: Add remaining LEGACY stock-opname readers, or specify and verify removal/conversion of their read paths.
- id: C22
  severity: high
  rule: BR34
  path: docs/modules/item/release/flow.md:164
  evidence: Table names `transfer.shared.ts` only; `transfer.service.ts:678` branches on `transfer.stock_domain === "LEGACY"` and `:848` says LEGACY document has no send path. `transfer-next-steps.shared.ts:86` also queries `stock_domain: "LEGACY"`. These product paths are absent.
  fix: Enumerate these LEGACY transfer readers and their post-S12f behavior, or remove the branches and verify no LEGACY document remains.
Coverage: `rg` LEGACY across API modules, web features, shared source; frozen-table name/delegate `rg` across API modules; full `frozen-legacy-tables.arch.test.ts` lines 1–116; `flow.md` Readers after S12f lines 164–174. 
Limitations: Could not inspect 20-line context for every `rg` hit within requested command constraints and output truncation; inspected representative product hits.
## Dispositions

- AD1 (medium): accepted. AC64 now says the item document has exactly one attachment, the live one; the deleted one
  is not copied and the dry run lists it by id. It also names the copied fields.
- B21 (high): accepted. New blocker `HISTORY_TRANSFER_CONDITION` in data.md §9: an RM line of a LEGACY transfer with a
  condition other than GOOD (CHECK `stock_transfer_items_item_condition_check`). LEGACY lines never hold RETURN (CHECK
  `stock_transfer_items_legacy_no_return_check`). `mandalika` has 0 transfers; the blocker guards the other deployments.
- B22 (medium): accepted. data.md §9 adds per-row identity and content hashes for history movements, snapshots,
  converted document lines, and copied condition documents with attachments, as the S12a `stock_key_hash`.
- C11, C12 (medium): accepted as a clarification. flow.md §6 "Timing of the switch": the readers switch with the
  deploy, and no reader runs before the script commits, because the runbook stops the web app, API, and worker before
  the deploy (§4 step 1) and starts them after the script (§4 step 6). ASSUMPTION A8 covers a database where
  `item:migrate` already ran. A dual-read fallback is rejected: it would keep a frozen-table reader (BR34).
- C21, C22 (high): accepted. flow.md §6 now lists every product reader from `rg`: 8 API files (adds `count.service.ts`,
  `decision.service.ts`, `transfer.service.ts`, `transfer-next-steps.shared.ts`), 4 web files, and 3 `@erp/shared`
  files. The `StockDomain` enum keeps LEGACY until the drop job (Prisma enum parity, BR38).

## Candidate lessons

- Smaller slices with an explicit command list let `gpt-6-luna` at effort medium finish its reading (4 of 4 slices in
  r2 against 1 of 4 in r1).
