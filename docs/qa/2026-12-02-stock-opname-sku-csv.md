# Stock Opname SKU CSV QA

- Branch: `bugfix/stock-opname-csv`
- Implementation: `2a37876f2`, `b8a65e7da`
- Plan: [Stock Opname SKU CSV](../plans/2026-12-02-stock-opname-sku-csv.md)
- Result: PASS. CODE review approved. Local browser QA passed through preview.
- Black box sign-off: approved by the user on 2026-12-02.

## Black box

| ID | AC | Check | Evidence |
|---|---|---|---|
| BB1 | AC1 | Download an FG template and preview a filled SKU row. | Automated route and service checks passed. |
| BB2 | AC2 | Download an RM template and preview a two-decimal count. | Automated RM round trip passed, including a decimal comma. |
| BB3 | AC3 | Omit RM without a barcode from the template. Enter its count on the Stock Opname screen. | Automated template check passed. Orca Browser confirmed the item accepts a manual draft. |
| BB4 | AC4 | Preview legacy four- and five-column files. | Automated parser and service checks passed. |
| BB5 | AC5 | Preview a valid SKU with an unknown SKU. | Automated preview checks passed. Preview writes nothing. |
| BB6 | AC6 | Preview the legacy header with the literal `ï»¿` prefix. | Automated parser regression passed. Local parsing of the production attachment read 451 rows. Three filled counts passed format checks. |

### Local browser QA

Luna tested commit `3c3dcc642` in Orca Browser with an isolated development database.
FG and RM templates used `sku,counted_qty`. Preview returned HTTP 200 for both SKU files.
Both legacy layouts with the literal BOM returned one valid row and zero rejected rows.
An RM without a barcode stayed on the Stock Opname screen and accepted an unsaved manual count.
The database showed zero saved counts after preview. Luna removed the test fixtures.

Local evidence and screenshots are in `.design-board/qa/stock-opname-sku-csv/`.
The browser run used local fixtures. The production attachment was verified separately by the local parser.

## White box

| ID | Rule | Check | Evidence |
|---|---|---|---|
| WB1 | BR-SKU-1, BR-SKU-3 | `count.service.ts:116` selects snapshot items. It exports FG codes and RM barcodes. | FG template and RM omission service tests pass. |
| WB2 | BR-SKU-2 | `count.service.ts:131` checks scope, PJ, and status. It matches a SKU within the document and validates quantity by type. | FG and RM preview tests pass. Unknown, ambiguous, blank, and duplicate cases are covered by automated checks. |
| WB3 | BR-SKU-4, BR-SKU-5 | `count-csv.utils.ts:57` validates the header and selects the supported row layout. | `count-csv.test.ts` covers legacy headers, the literal prefix, BOMs, and formula escaping. |

Luna's scoped suite reported 186 passed tests and 591 assertions. API typecheck passed.
The committed-diff security scan passed. See [backend security evidence](../reviews/2026-12-02-stock-opname-sku-csv-be-security.md).

## Final backend verification

On `cc52e337f`, Bun, Prisma, migration status, conventions, architecture, API typecheck, shared, tests, parity, and security passed.
The gate ran 74 architecture tests, 2,205 shared tests, and 8,810 API tests. All passed.
The web typecheck was skipped because the shared request and response contract did not change.

The scoped API rerun on `521e950b1` passed 187 tests and 598 assertions.
The [CODE review](../reviews/2026-12-02-stock-opname-sku-code-r2.md) approved this revision.

## Frontend verification

On `521e950b1`, web typecheck, 10 architecture tests, 4,208 logic tests, and 3,210 UI tests passed.
The conventions check reported zero errors and one existing F005 warning in Integration Client.
The route tree is unchanged. The added-line checks had no hits. The web build was outside the change scope.
