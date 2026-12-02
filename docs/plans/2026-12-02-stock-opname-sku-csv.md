# Stock Opname SKU CSV

## Discovery

### Problem and impact

The Stock Opname CSV asks users to retain identity columns that the document can resolve from a SKU.
The new template should let the count owner identify an item and enter its counted quantity.

### Codebase findings

- The module [BR8](../modules/warehouse/stock-opname/README.md#business-rules) limits each Stock Opname to one item type.
- The Stock Opname identity lookup uses the FG code or RM barcode. An RM barcode can be blank. See `stock-opname.shared.ts:234–246` and `schema.prisma:460–463,953–956`.
- The current importer accepts four or five columns. The five-column format supports RM items without a barcode. See `count-csv.utils.ts:9–10` and `count.service.ts:160–174`.
- Practice: CSV records use the same field count as the header. See [RFC 4180 §2](https://www.rfc-editor.org/rfc/rfc4180#section-2).

### Business rules

| ID | Rule |
|---|---|
| BR-SKU-1 | Use `sku,counted_qty` for new templates. Use the FG code or RM barcode as the SKU. |
| BR-SKU-2 | Resolve each SKU within the Stock Opname snapshot. Use the matched item type to validate the quantity. |
| BR-SKU-3 | Omit RM items without a barcode from the template. Count those items on the Stock Opname screen. |
| BR-SKU-4 | Continue to accept the existing four-column and five-column CSV formats. |
| BR-SKU-5 | Preserve the fix for the literal BOM prefix at the start of the CSV. |

### Acceptance criteria

| ID | Rule | Example |
|---|---|---|
| AC1 | BR-SKU-1, BR-SKU-2 | An FG template lists its codes. A filled template imports a whole number for the matching FG item. |
| AC2 | BR-SKU-1, BR-SKU-2 | An RM template lists its barcodes. A filled template imports up to two decimal places for a matching RM item. |
| AC3 | BR-SKU-3 | An RM without a barcode is absent from the new template. The count owner can enter its quantity on screen. |
| AC4 | BR-SKU-4 | A four-column CSV matches by type and code. A five-column CSV can match an RM without a barcode by item ID. |
| AC5 | BR-SKU-2 | A SKU outside the snapshot is rejected. The preview still returns the other valid rows. |
| AC6 | BR-SKU-5 | The parser accepts a literal BOM prefix before the first header in each supported format. |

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
Include the approved header fix in T1. Strip the exact literal characters `ï»¿` from the first header cell.
Classify rows by the matched header. Read SKU and quantity from cells 1 and 2 for the new layout.
Keep the legacy row fields and matching rules for the other layouts.
Index new-format rows by trimmed SKU and retain ambiguity checks for identities that collide after trimming.
Preserve identifiers as strings. Never infer or restore digits changed by a spreadsheet.
Tell users with an unmatched SKU to check it against the template and preserve it as text in Excel.
The web client uploads the file and uses the current preview DTO. No web change is required.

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
| T1 | be | BE | CSV | `count/count-csv.utils.ts`, `count-csv.test.ts` | `export-csv`, `import-pipeline`, `backend-testing` | S18, T03 | Run `bun run --cwd apps/api test src/test/warehouse/stock-opname/count-csv.test.ts` RED then GREEN. Test all headers with plain UTF-8, UTF-8 BOM, literal `ï»¿`, and UTF-16LE BOM. Cover new-format semicolon records, leading zeros, and formula and apostrophe round trips. | – |
| T2 | be | BE | Service | `count/count.service.ts`, `count.service.test.ts`, `stock-opname.routes.test.ts` | `backend-endpoint`, `backend-testing`, `backend-security-review` | S05, S12, D09 | Verify FG and RM download and re-import (AC1–AC2), barcode omissions (AC3), legacy compatibility (AC4), and scope (AC5). Cover header-only export, trimmed collisions, blank counts, decimal comma, and last valid duplicate. Run `bun run --cwd apps/api test src/test/warehouse/stock-opname` with isolated Postgres and Redis and run the API typecheck. Record security evidence. | T1 |
| T3 | qa | QA | Review and records | Stock Opname API docs and review evidence | `backend-code-review`, `backend-verify`, `module-documentation` | H06, S18 | Run CODE review and the backend final gate. Run the Bun check, API gate, API tests, strict parity, and committed-diff security scan. Mark the API delta implemented after verification. | T2 |

## Execution Context

- Transport: inline
- Orchestrator: none
- Main executor: codex:gpt-6-luna
- Parallel executors: none
- Doc reviewer: claude:sonnet, effort low
- Code reviewer: claude:sonnet, effort low (user approved after two AGY timeouts)
- Review cap: 2
- Team mode: solo
- Positions: SA=solo; ARC=solo; BE=solo; FE=n/a; QA=solo
- GitHub tracking: no
- Finish: stop before push
- Execution mode: 1 (Full execution)
- Start bundle approved: user, 2026-12-02
- QA report: `docs/qa/2026-12-02-stock-opname-sku-csv.md`
- Base commit: `8163fcaeec67297d48400bbe7b1497a657523f6b`
- Environment per track: local PostgreSQL `flamboyan_stock_opname_csv_be` / `flamboyan_stock_opname_csv_test`; local Redis `127.0.0.1:6380`, dev DB 14 / test DB 15 (both Redis indexes were empty before setup)

## BE preflight and baseline

- Context: `docs/modules/warehouse/stock-opname/` and this plan loaded before T1–T2.
- Rules: BR11–BR12; AC1–AC6; abuse cases include unknown or ambiguous SKU, formula injection, and item identity.
- Contract: `StockOpnameItem` uses `id`, `entity_type`, and `entity_id`; preview DTO remains `ResponseStockOpnameCountsPreviewDTO`.
- Permissions: count template and preview use `warehouse:opname:write`; service keeps PJ and Warehouse scope checks.
- Neighbor: `warehouse/transfer`; reuse its route → controller → service pattern and explicit permission guards.
- Lessons: L081 fixture cleanup, L187 BOM encoding, L248 import identity, and L374 source line numbers.
- Environment: copied local configuration, then changed targets to the isolated database and Redis names above. Both databases migrated successfully.
- Baseline tests: `bun run --cwd apps/api test src/test/warehouse/stock-opname` — 176 passed, 0 failed.
- Baseline checks: API conventions 0 errors / 0 warnings; arch tests 74 passed; API typecheck passed with 8 GB heap.

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| Discovery | Ready | Codex | – | User approval | – | 2026-12-02 |
| Review | DESIGN+PLAN | AGY Neon High | dd8bbdeed | AGY 1.5.22 read-only review | 3 | Timed out without a verdict. Both isolation probes passed. |
| Review | DESIGN+PLAN | Claude Sonnet Low | 31b56613e | Read-only review | 0 | Changes requested. Five medium and four low findings. See the [round one record](../reviews/2026-12-02-stock-opname-sku-design-plan-r1.md). |
| Review | DESIGN+PLAN r2 | Claude Sonnet Low | 310373e5f | Read-only delta review | 0 | Approved. Five medium findings closed. Four low findings addressed in the docs. |
| Build | T1 | codex:gpt-6-luna | 8163fcaeec67297d48400bbe7b1497a657523f6b → 2a37876f2 | CSV parser RED/GREEN; focused test and API typecheck | 0 | 10 parser tests pass; literal `ï»¿` normalized only in first header cell. |
| Build | T2 | codex:gpt-6-luna | 2a37876f2 → b8a65e7da | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`; `bun run --cwd apps/api test src/test/warehouse/stock-opname` | 0 | Typecheck passed; 186 tests / 591 expectations passed; security scan first pass recorded in evidence. |
| Gate | security | codex:gpt-6-luna | b8a65e7da → e41f62495 | `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` | 0 | `security-quality: PASS (9 changed files, 1 security scope(s))`; evidence: [BE security](../reviews/2026-12-02-stock-opname-sku-csv-be-security.md). CODE review remains pending with AGY Neon High. |
| QA | T3 | Codex | cc52e337f | Backend verify | 0 | 8,810 API tests, 2,205 shared tests, 74 architecture tests, and parity passed. API contract unchanged. |
| Review | CODE r1 | Claude Sonnet Low | cc52e337f | Read-only CODE review | 0 | [Changes requested](../reviews/2026-12-02-stock-opname-sku-code-r1.md). Two medium and five low findings. |
| Build | Review fixes | codex:gpt-6-luna | d4e0c057c → 521e950b1 | Scoped API and web verification, security evidence | 0 | 187 API and 5 UI tests passed. Typechecks passed. Security passed for two scopes. |
| Review | CODE r2 | Claude Sonnet Low | 521e950b1 | Read-only delta review | 0 | [Approved](../reviews/2026-12-02-stock-opname-sku-code-r2.md). No open high or medium finding. |
