# Security review — item purchase CSV, backend track (S2B)

Skill: backend-security-review
Scope: apps/api (modules/application/item/import, modules/application/item/shared, modules/application/item/fg, modules/application/item/rm; test/item/import, test/item/purchase); contract read only: packages/shared/src/item (lock 1abefcf23); migration apps/api/prisma/migrations/20261129200000_item_supplier_one_preferred
Findings: no high and no medium finding. Six low findings: L2 to L6 fixed in 8204ad26e; L1 accepted (low).
Remediation: fix commit 8204ad26e for L2 to L6. L1 is accepted (low) and unchanged.
Re-review: head 8204ad26e (fixes of L2 to L6 on e58a9b933, T10). Fixes: L2 supplier cell rule and cache length; L3 report-only preferred supplier include; L4 full-width formula characters in `escapeCell`; L5 parsed stored supplier access; L6 route tests for POST `/item/rm` and `/item/fg`. Checks in this launch: API gate, `src/test/item`, `src/test/suppliers` with `src/test/inventory/rm`, `check:parity`, API build, and web typecheck pass. `check:security` and `check-parity --strict` were not run, by instruction.

## Commits and method

Commits under review, on top of fork 86f84dcd6:

- c71e0d633 (T7): one preferred row and the trash race.
- c36a52c20 (T8): import preview with the purchase columns.
- 671559c16 (T9): import worker writes the purchase columns.
- e58a9b933 (T10): export and print with the purchase columns.

Production files changed: 11 files, 439 insertions, 63 deletions. Test files changed: 12 files. The contract lock 1abefcf23 adds the migration and the shared schemas.

Read before the walk:

- `.agents/skills/backend-security-review/SKILL.md` (full).
- `.agents/skills/backend-dev-flow/references/rules/security.md` (full; rules S01–S26 and the other checks).
- `.agents/skills/backend-dev-flow/references/rules/owasp.md` (full; the report block is filled below).
- `docs/modules/item/purchase-csv/` README (BR1–BR16, AC1–AC28, AB1–AB7), `api.md`, `data.md`, and `flow.md`. `ui.md` is a frontend document and was not read here.
- `docs/reviews/2026-11-29-item-purchase-be-security.md` (format reference, read only).

## Findings

### L1 — Preview shows supplier code status to actors without the fragrance key (Low)

Result: accepted (low), AB6 risk. No change in 8204ad26e.

Rule: AB6, BR3, BR8. OWASP A01, API3. Confidence: [Certain] for the disclosure; [Likely] that it matters little.

Evidence:

- `apps/api/src/modules/application/item/import/import-purchase.shared.ts:33-36` returns "tidak ditemukan" for an unknown code and "sudah dihapus" for a Trash code. Both come before the access check.
- `apps/api/src/modules/application/item/import/import-purchase.shared.ts:49-52` returns the fragrance message when the code or the item has a fragrance row.
- `apps/api/src/modules/application/item/import/import.route.ts:23` and `:33` gate the preview with the read key only (`item:fg:read`, `item:rm:read`).

Risk: an actor with the read key and no write key sends a file with candidate codes. The responses show which codes exist, which are in Trash, and which are fragrance suppliers. No name, price, or id is returned.

Fix (owner decision): either record the accepted risk in AB6, or return one fixed message for unknown, Trash, and hidden codes. The second option changes the wording of AC6 and AC14.

### L2 — Preview echoes an unbounded SUPPLIER cell (Low)

Result: fixed in 8204ad26e.

Rule: S06, S22, H02, API4. Confidence: [Certain] for the code path; [Likely] for the impact.

Evidence:

- `apps/api/src/modules/application/item/import/import.service.ts:131-134` returns the trimmed raw cell. No length check runs.
- `apps/api/src/modules/application/item/import/import.service.ts:170` stores it on each row. `apps/api/src/modules/application/item/import/import.schema.ts:43` caches it as an unbounded string. `import.service.ts:144` returns it in the preview response.
- `api.md` limits the code to 15 characters in messages only. The `supplier_code` field has no such limit.

Risk: one cell can reach the full file size (5 MiB). The cell then sits in the Redis preview cache, the preview response, and each status read. The size is one to one with the file. The impact does not grow past the file size.

Fix: in `supplierCellOf`, return the trimmed cell only when it passes the code rule (15 characters, letters, digits, `-`). Otherwise return null. Add `.max(15)` to the cache field. Test: a SUPPLIER cell of 200 characters gives a preview `supplier_code` of null or 15 characters or less.

### L3 — Export loads the full supplier record for each item (Low)

Result: fixed in 8204ad26e.

Rule: S22, API4, D09. Confidence: [Likely].

Evidence:

- `apps/api/src/modules/application/item/shared/item-report.shared.ts:116` and `:125` now use `ITEM_DETAIL_INCLUDE`.
- `apps/api/src/modules/application/item/shared/item.shared.ts:66` defines it. It adds `ITEM_SUPPLIER_INCLUDE`.
- `apps/api/src/modules/application/item/shared/item-supplier.shared.ts:34` loads `supplier: true`, which includes every column (`phone`, `addresses`, and others).
- Before S2B, the export used `ITEM_INCLUDE` with no supplier rows.

Risk: the export holds up to five supplier rows and their full supplier records for each item. The cap is 50,000 items (`REPORT_MAX_ROWS`, unchanged). Memory use grows with the cap. The cap and the 60 s request timeout still bound the request. This is not a denial of service by itself.

Fix: use a report-only include. Read only the preferred row (`where: { is_preferred: true }`). Select `supplier_id`, `unit_price`, `currency`, `min_buy`, `lead_time`, and `supplier` with `id`, `code`, `name`, and `is_fragrance`. Test: the export tests for AC19, AC21, and AB7 stay green. Add no route.

### L4 — Full-width formula characters pass unchanged (Low)

Result: fixed in 8204ad26e.

Rule: S18, AB1, OWASP A05. Confidence: [Guessing] for the spreadsheet behavior.

Evidence:

- `packages/shared/src/item/import/import.schema.ts:24-25` uses the regex `/^\s*[=+\-@]/`.
- `apps/api/src/modules/application/item/shared/item-report.shared.ts:158` uses the regex `/^[=+\-@\t\r\n]/`.
- The module discovery notes (`docs/modules/item/purchase-csv/README.md`, Codebase findings, practice line on CSV injection) list full-width variants as triggers. The code does not handle them.

Risk: a name such as `＝HYPERLINK(...)` (U+FF1D) reaches the CSV unchanged. This review did not verify whether a spreadsheet runs full-width characters as formulas.

Fix: add `＝＋－＠` (U+FF1D, U+FF0B, U+FF0D, U+FF20) to both regexes. Test: a name that starts with each character exports with the marker, and imports back unchanged.

### L5 — The import status is read without a schema check (Low)

Result: fixed in 8204ad26e.

Rule: I2 (the preview cache uses this pattern), H02, defense in depth. Confidence: [Likely].

Evidence:

- `apps/api/src/modules/application/item/import/import-status.shared.ts:36-37` casts the Redis value to `StoredItemImportStatus`. It does not parse it.
- `apps/api/src/modules/application/item/import/queue/item-import.worker.ts:67-68` reads `stored?.supplier_access ?? noSupplierAccess`.

Risk: a missing `supplier_access` fails closed. A malformed value reads as truthy. For example, the string `"false"` would grant fragrance access. The code writes booleans only, so the risk needs write access to Redis. That is a deeper compromise.

Fix: parse `supplier_access` with `z.object({ general: z.boolean(), fragrance: z.boolean() })` in `readItemImportStatus`. On a parse failure, return `noSupplierAccess`.

### L6 — No HTTP route test for AC16 on POST (Low, test gap)

Result: fixed in 8204ad26e (route tests only; the contract already answered 422, so the new tests passed before the fix).

Rule: BR9, AC16, T11. Confidence: [Certain] for the gap; [Likely] for the risk.

Evidence:

- `apps/api/src/test/item/purchase/item-supplier.write.test.ts:486` and `:510` send PUT requests only.
- `apps/api/src/test/item/purchase/item-supplier.write.test.ts:531` and `:547` test the service and bypass the contract refine. They do not test a route.

Risk: a regression on the POST path would pass the tests. The POST and PUT paths share one schema, so the risk is low.

Fix: add one route test. POST `/api/app/item/rm` with two supplier rows and no preferred row answers 422. The error path is `suppliers`, the message is "Pilih satu supplier utama", and no item is stored. Add the FG case for the same reason.

## Checked, no issue

- Authorization: 33 routes in three files. `fg.route.ts` has 13 registrations and 13 `requirePerm` calls. `rm.route.ts` has 12 and 12. `import.route.ts` has 8 and 8. No production route file changed. The only changed route test is `apps/api/src/test/item/import/import.routes.test.ts`.
- Import execute keeps its write key: `import.route.ts:28` (`item:fg:write`) and `:38` (`item:rm:write`), with `validate("json", …)`.
- Access source: `supplierAccess(c)` reads `hasPerm` from the token (`item-supplier.shared.ts:27-30`). The execute body holds `import_id` and `mode`. The service never reads a body field for access (`import.controller.ts`, `executeHandler`).
- BR8 in the preview: `import.service.ts:211-219` passes the request's `access` to `purchaseRowError`.
- BR8 in the worker: the access stored at the first execute is the authority. `import.service.ts:288` writes it with `createItemImportStatus`. The worker reads it at `item-import.worker.ts:67-68`. The batch checks it at `bulk.upsert.ts:136-146`. A missing access becomes `noSupplierAccess`, which fails closed.
- Owner check: the status is read with `ownerEmail` (`import-status.shared.ts:36-37`). Another actor's `import_id` returns null, which is a 404 (S05).
- Job payload: `{ import_id, type, mode, actorEmail }`. It carries no access and no secret (J04).
- Idempotency: `createItemImportStatus` uses `SET … EX … NX` (`import-status.shared.ts:57-62`). A repeat execute returns the stored status and queues nothing (AB5).
- Lock order (D14): suppliers, then items, then rows. `bulk.upsert.ts:104` locks the suppliers. `bulk.upsert.ts:107-109` locks the items `FOR UPDATE` in id order. `bulk.purchase.shared.ts:32` uses `FOR SHARE ORDER BY id`. The S2 writer uses `item-supplier.shared.ts:233` (`FOR SHARE`) before the item lock.
- Soft delete race (N9, N13): a supplier Trash update conflicts with `FOR SHARE`, so the import waits. The fragrance kind is read in the same locked statement (`bulk.purchase.shared.ts:32`, `item-supplier.shared.ts:233-241`).
- Race with the side panel (BR15, AB3): the import raises `version` (`bulk.upsert.ts`, `version = i.version + 1`). The S2 edit checks the version under the item lock. Held-lock tests carry the AB3 label in `item-supplier.write.test.ts` and `import.purchase-worker.test.ts`.
- Deferred trigger (N5): `mapPreferredViolation` in `item-supplier.shared.ts` maps SQLSTATE 23514 with the constraint prefix to 422 with the fixed message. No database text leaves. The import writes one preferred row for each item it touches, in the same statement, so the batch does not raise the violation.
- Migration `20261129200000_item_supplier_one_preferred`: it sets a flag and deletes nothing. It is idempotent. It creates a deferred trigger with a fixed message. No user input reaches the function.
- Raw SQL: tagged templates only (`bulk.purchase.shared.ts:28-35`, `:40-46`). Arrays are typed with `::text[]`, `::int[]`, and `::numeric[]`. The currency cast `CAST(t.currency AS "SupplierCurrency")` receives only validated enum values or a stored value. The grep on added lines found no `$queryRawUnsafe`, no `Prisma.raw`, and no `as any`.
- Error text: the constants are in `import-purchase.shared.ts:10-13`. The only user text in a row error is the code in `Supplier code "<code>"` (`import-purchase.shared.ts:34`). That code passes the 15-character rule first (`packages/shared/src/item/import/import.schema.ts:96`). No supplier name or price appears in any row error. The batch failure text is a constant.
- Export formula and LF escaping: `escapeCell` (`item-report.shared.ts:154-158`) and `encodeItemCsvText` (`packages/shared/src/item/import/import.schema.ts:24-26`). AC23 covers a `-` code and AC24 covers a leading LF.
- Hidden supplier cells (AB7): the preferred row is taken only when `canReadSupplier` holds (`item-report.shared.ts:44`). Otherwise every supplier cell is blank.
- Export cap and timeouts: the count runs before the rows (`item-report.shared.ts:112` and `:122`, `REPORT_MAX_ROWS`). The 60 s Hono timeout and the 60 s worker transaction timeout are unchanged.
- Responses: supplier rows are filtered by `readableSupplierKinds` before they are mapped (`item-supplier.shared.ts:73-78`, `mapItemSuppliers` and `mapReadableSuppliers`). The new `supplier_code` field appears only for a readable supplier.
- Logs: no added logger call takes user text in a message string. The worker's `error.message` log is pre-existing.
- Dependencies and environment: no `package.json`, lock file, or env file changed.
- N+1: the preview runs two queries for the whole file (`import.service.ts:176-199`). The worker runs fixed statements per batch. The export runs one read per scope or per 1,000 ids.

Section result: PASS — no high or medium finding. Six low findings are open with fixes.

## Coverage (owasp.md)

- Idempotency: not found. Checked: a repeat execute answers the stored status (SET NX, AB5, `import-status.shared.ts:57-62`). Item writes use `version`. Not applicable for stock or money, because the item master holds no posted document.
- Race conditions: not found. Checked: lock order (`bulk.upsert.ts:104-109`, `item-supplier.shared.ts:233`), version raise (BR15), held-lock tests (AB3 label), deferred trigger (N5).
- N+1: not found (hand review; ERP has no statement-count helper, T09). Preview: two queries for the file. Worker: fixed statements per batch. Export: one read per scope. Memory use: L3.
- A01 Access control / API1 / API5 / API7: found L1 (read-level disclosure, low). Otherwise not found: 33 routes with `requirePerm`, BR8 in the preview and the worker, owner-scoped status, no URL fetch in the diff. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found. No CORS, header, env, or debug change. Body limits are unchanged: the import preview limit (`import.route.ts:24`, 5 MiB plus 64 KiB) and the item write limit of 512 KiB (`fg.route.ts:86-107`, S2 fix).
- A03 Supply chain: not found. No dependency change.
- A04 Cryptography: n/a. The diff holds no secret, token, password, or cookie code.
- A05 Injection: found L4 (full-width formula characters, low). Otherwise not found: tagged SQL only, typed arrays, CSV escapes, no user text in a log or header.
- A06 Insecure design / API6: not found. The abuse walk below covers each endpoint. The server sets `version`, `updated_by`, the preferred mark, the currency, and the access. Invariants hold in the database and in the service. L2 and L3 are low.
- A07 Authentication / API2: not found. No auth code changed. Each route group keeps its credential.
- A08 Data integrity: not found. The execute controller writes an activity log (`import.controller.ts`, `logActivity`). Item create and update keep their logs (S2). Supplier rows have no own edit path on a posted record. Pre-existing gap: no outbox (J02). A job queued after a commit can be lost.
- A09 Logging and alerting: not found. No new log line. No user value sits in a message string. No alerting rule exists; this is reported as is.
- A10 Exceptional conditions: not found. Errors are `AppError` subclasses. The deferred trigger maps to 422 with fixed text. The batch failure text is a constant. L5 and L6 are low.
- API3 Object properties: not found. The execute body holds `import_id` and `mode`. Responses are mapped DTOs. Supplier fields are hidden per supplier kind (`item-supplier.shared.ts:73-78`).
- API4 Resource consumption: found L2 and L3 (low). Otherwise not found: 10,000 rows, 5 MiB file, 500 rows per batch, `take` limits, export cap, and timeouts are unchanged. The gap in S22 (no `statement_timeout`) is pre-existing.
- API9 Inventory: not found. No route added. The item routes are app routes, not integration routes, so the OpenAPI document needs no change.
- API10 Third-party APIs: n/a. The diff holds no outbound call.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/item/{fg,rm}/import/execute` | ok (access from token, not body) | ok (SET NX; repeat answers the status, one job) | ok (403 without `item:*:write`) | ok (owner-scoped status, 404) | ok (contract bounds, AB5) | n/a (item master) | ok for CSV cells; L2 |
| POST `/item/{fg,rm}/import/preview` | ok | n/a (no write) | L1 (read key shows code status) | ok (owner-scoped cache) | ok | n/a | L2, L4 |
| POST `/item/{fg,rm}` | ok (server sets version and updated_by) | ok (second create answers 409 SKU_TAKEN) | ok (403) | n/a (S09) | ok (S2 bounds) | n/a | n/a |
| PUT `/item/{fg,rm}/:id` | ok (version checked under the lock) | ok (stale version answers 409) | ok (403) | ok (wrong type answers 404) | ok (S2 bounds) | n/a | n/a |
| POST `/item/{fg,rm}/report/csv` and `/report/print` | n/a | n/a | ok (supplier cells hidden per kind, AB7) | n/a | n/a | n/a | ok except L4 |

Test labels: the AB1–AB7 and AC15, AC20, AC23, AC24, and AC27 labels appear in the item test files. This review checked the labels by grep, not line by line. The QA track (T11) owns the rule-to-test map.

Section result: PASS — the abuse walk has no "no" answer. L1 and L2 are low findings with fixes.

Status: PASS
