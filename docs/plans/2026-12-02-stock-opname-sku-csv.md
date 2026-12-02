# Stock Opname SKU CSV

## Discovery

### Problem and impact

The Stock Opname CSV asks users to retain identity columns that the document can resolve from a SKU.
The new template should let the count owner identify an item and enter its counted quantity.

### Codebase findings

- BR8 limits each Stock Opname to one item type. The count service reads items from the document snapshot.
- The Stock Opname identity lookup uses the FG code or RM barcode. An RM barcode can be blank.
- The current importer accepts four or five columns. The five-column format supports RM items without a barcode.
- Practice: CSV records use the same field count as the header. See [RFC 4180 §2](https://www.rfc-editor.org/rfc/rfc4180#section-2).

### Business rules

| ID | Rule |
|---|---|
| BR1 | Use `sku,counted_qty` for new templates. Use the FG code or RM barcode as the SKU. |
| BR2 | Resolve each SKU within the Stock Opname snapshot. Use the matched item type to validate the quantity. |
| BR3 | Omit RM items without a barcode from the template. Count those items on the Stock Opname screen. |
| BR4 | Continue to accept the existing four-column and five-column CSV formats. |
| BR5 | Preserve the fix for the literal BOM prefix at the start of the CSV. |

### Acceptance criteria

| ID | Rule | Example |
|---|---|---|
| AC1 | BR1, BR2 | An FG template lists its codes. A filled template imports a whole number for the matching FG item. |
| AC2 | BR1, BR2 | An RM template lists its barcodes. A filled template imports up to two decimal places for a matching RM item. |
| AC3 | BR3 | An RM without a barcode is absent from the new template. The count owner can enter its quantity on screen. |
| AC4 | BR4 | A four-column CSV matches by type and code. A five-column CSV can match an RM without a barcode by item ID. |
| AC5 | BR2 | A SKU outside the snapshot is rejected. The preview still returns the other valid rows. |
| AC6 | BR5 | The parser accepts a literal BOM prefix before the first header in each supported format. |

### Abuse cases

- Reject a SKU from another Stock Opname when it cannot match an item in the current snapshot.
- Preserve formula escaping in exported SKUs and remove the escape during import.
- Keep existing authorization, count status checks, preview limits, and write boundaries.

### Coverage

Clear for the CSV download and preview. The change uses existing identities and stays within Stock Opname.

### Clarifications

The user approved the SKU alias and manual count entry for RM without a barcode.
The user approved an inline run with Codex Luna and AGY Neon High review.
GitHub tracking is off. Stop before push.

### Ready

Ready: 2026-12-02, user.

## Change brief

Branch `bugfix/stock-opname-csv`. Tier Standard. Scope Stock Opname.
Implement the [Count CSV delta](../modules/warehouse/stock-opname/api.md#sku-template-planned).
Use the existing item identity lookup for template generation and preview.
Resolve the item type from the matched snapshot item before applying its quantity rule.
Keep the existing HTTP response shape and save request.
Carry forward the approved parser fix from the [BOM plan](2026-12-02-stock-opname-csv-bom.md).

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Solo | Discovery | Ready recorded | ARC |
| ARC | Solo | Design and plan | AGY approves the combined review | BE |
| BE | Solo | T1–T2 | Scoped tests, typecheck, and security review pass | QA |
| QA | Solo | T3 | Code review and final verification recorded | User |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | be | BE | CSV | `count/count-csv.utils.ts`, `count-csv.test.ts` | `export-csv`, `import-pipeline`, `backend-testing` | S18, T03 | Test the two-column header, legacy headers, BOM variants, and formula escaping. Run RED first. | – |
| T2 | be | BE | Service | `count/count.service.ts`, `count.service.test.ts`, `stock-opname.routes.test.ts` | `backend-endpoint`, `backend-testing`, `backend-security-review` | S05, S12, D09 | Verify download and re-import for FG and RM with isolated Postgres and Redis. Test AC1–AC5, then run the scoped Stock Opname suite and API typecheck. Record security evidence. | T1 |
| T3 | qa | QA | Review and records | Stock Opname API docs and review evidence | `backend-code-review`, `backend-verify`, `module-documentation` | H06, S18 | Record CODE review and verification. Mark the API delta implemented after verification. | T2 |

## Execution Context

- Transport: inline
- Orchestrator: none
- Main executor: codex:gpt-6-luna
- Doc reviewer: agy:gemini-4-neon-high, effort high
- Code reviewer: agy:gemini-4-neon-high, effort high
- Review cap: 2
- Team mode: solo
- Positions: SA=solo; ARC=solo; BE=solo; FE=n/a; QA=solo
- GitHub tracking: no
- Finish: stop before push
- Execution mode: PENDING
- Start bundle approved: PENDING
- Base commit: PENDING
- Environment per track: PENDING

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| Discovery | Ready | Codex | – | User approval | – | 2026-12-02 |
| Review | DESIGN+PLAN | AGY Neon High | dd8bbdeed | AGY 1.5.22 read-only review | 3 | Timed out without a verdict. Both isolation probes passed. |
