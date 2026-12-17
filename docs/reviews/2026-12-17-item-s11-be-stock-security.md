# Backend security review — item S11 Integration API on items (be-stock track)

Scope: apps/api/src/lib/item-stock-ledger.ts, apps/api/src/lib/stock-ledger.ts, apps/api/src/modules/integration/outlet-stock/, apps/api/src/modules/integration/stock-document/, apps/api/src/modules/application/warehouse/stock/outlet/, apps/api/src/modules/application/warehouse/stock/outlet-sales/, apps/api/src/test/ (diff `f5c1e86c6..HEAD`, tasks T10–T13)
Skill: backend-security-review
Findings: 2, both 🟡. No 🔴 and no high or medium finding. (1) S03, H04: `stock-document.service.ts` lets the ledger error `STOCK_INSUFFICIENT` reach the integration client with the full ledger `details`. Each detail holds `item_id` and `outlet_id` (internal UUIDs that the Integration API never shows: it names outlets and FG items by code) and `reserved_qty` and `available_qty` (the Dipesan figures of ERP transfers). The contract needs only `path` `["lines", n, "qty"]` (api.md → Contract rule). The client can already read `on_hand_qty` through `GET /outlets/:code/stock`. (2) S22: `lockFgItems` locks every distinct line item `FOR UPDATE` in one statement. One document has at most 200 lines (body limit), so the bound is 200 rows; it is an argued bound, as the old path locked one row per line too.
Remediation: proposed, not applied (this launch fixes nothing). (1) In `applyStockDocument`, catch `AppError` with `code === "STOCK_INSUFFICIENT"` around `postItemStockEntries` and rethrow `BadRequestError` `STOCK_INSUFFICIENT` whose `details` keep only `path`, `stock_condition`, and `on_hand_qty`; adjust the baseline `stock-document-400.shape.json` and the AC18 route test to the smaller detail. (2) No change: record as accepted with the 200-line bound. Disposition left to the orchestrator (flow §7).
Re-review: added-line grep over `f5c1e86c6..HEAD` for `$queryRawUnsafe`, `$executeRawUnsafe`, `Prisma.raw(`, `c.req.json(`, `z.coerce`, `as any`, `console.` in `apps/api/src` outside `src/test`: no hit. Hand-read of every changed production file. `bun run check:security` runs in the orchestrator (O7). Track checks at `481752979`: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` 2 `error TS`, both in `modules/integration/catalog/fg/fg.service.ts:28,37` (be-catalog, T8); `bun run --cwd apps/api check:conventions` 0 error; `bun run --cwd apps/api check:arch` 126 pass; `bun run --cwd apps/api test src/test/lib/item-stock-ledger.test.ts src/test/warehouse/stock/outlet src/test/warehouse/stock/outlet-sales src/test/warehouse/transfer src/test/integration/outlet-stock.routes.test.ts src/test/integration/outlet-stock.baseline.test.ts src/test/integration/stock-document src/test/integration/stock-document.baseline.test.ts src/test/warehouse/stock/isolation.test.ts` 1111 pass, 0 fail. `openapi.test.ts` not run (N6).
Re-review: continuation (decision of the orchestrator on both findings). Finding 1 accepted (medium, S05, API3) and fixed: `stock-document.service.ts` `clientShortage` maps the ledger `STOCK_INSUFFICIENT` details of this path to one object per refused line with `path`, `fg_code` (the line SKU), `available_qty`, and `requested_qty` (the absolute line qty). Status 400 and code stay. The ledger and the ERP callers are unchanged. The AC18 route test ran RED before the edit (exact detail objects, and no `item_id`, `outlet_id`, `reserved_qty`, `on_hand_qty`, or `stock_condition` in the body) and is GREEN after; `baseline/stock-document-400.shape.json` holds the new detail shape. Finding 2 accepted without a change: the 200-line limit of a document (BR13) bounds the lock to 200 item rows. Checks at the fix commit: `bun run --cwd apps/api test src/test/integration/stock-document src/test/integration/stock-document.baseline.test.ts` 58 pass, 0 fail; typecheck 2 `error TS`, both in `modules/integration/catalog/fg/fg.service.ts:28,37` (be-catalog).
Re-review: continuation (CODE review be-stock r1, accepted S1-F1 and S2-F1, rejected S6-F1). S1-F1 (A03): `integrationManagedLocationError` moved to the module-free `lib/integration-managed-location.ts` (imports only `errors.js`); `item-stock-ledger.ts` no longer defines it, `stock-ledger.ts` no longer re-exports it, and the callers (`stock.service.ts`, `reject.service.ts`, `outlet.service.ts`, `outlet-sales.service.ts`) import it from the new file. Error text and code are unchanged. `check:arch` 126 pass. S2-F1 (BR16): `createCondition` and `reverseCondition` now run an advice read of the active `integration_stock_locations` row before their early `assertItemStockCovers`, so a managed outlet with a short balance answers 409 `STOCK_LOCATION_INTEGRATION_MANAGED`, not 400; the locked check after `lockItemStockOutlets` stays. `adjust` has no early coverage check and already answered 409 (a test now pins it). Tests `S2-F1` in `outlet.managed-guard.test.ts` ran RED for the move and the reversal before the edit and are GREEN after. S6-F1 rejected: `stock-document.race.test.ts` (two parallel sales above one balance) already covers it. Checks: `bun run --cwd apps/api test src/test/lib/item-stock-ledger.test.ts src/test/warehouse/stock/outlet src/test/warehouse/stock/outlet-sales src/test/integration/stock-document src/test/inventory/fg/stock` 565 pass, 0 fail; `check:arch` 126 pass; `check:conventions` 0 error; typecheck 2 `error TS`, both in `modules/integration/catalog/fg/fg.service.ts:28,37` (be-catalog).
Status: PASS

## Routes reviewed: 5

No route was added or changed in this track. The paths below keep the registration, the key or scope, and the validation of the base commit. The service behind each one changed.

| Route | Key or scope | Change in this track |
|---|---|---|
| GET `/api/integration/v1/outlets/:code/stock` | `integration:outlet-stock:read` | reads `item_stock_balances` and `items`; no write |
| POST `/api/integration/v1/stock-documents` | `integration:stock:write` | posts to the item ledger; same body limit, rate limit, idempotency header |
| POST `/api/app/warehouse/stock/outlet/adjust` | `outlet:item-stock:write` | refuses a managed outlet (BR16) |
| POST `/api/app/warehouse/stock/outlet/condition`, `.../condition/:slug/reverse` | `outlet:item-stock:return` | refuse a managed outlet (BR16) |
| POST `/api/app/warehouse/stock/outlet/sales-import/preview`, `.../execute`, `.../:slug/cancel` | `outlet:item-stock:sales-import` | preview marks a managed outlet as an error row; the worker post and the cancel refuse it |

## Checklist

| Area | Result |
|---|---|
| Business rules (§0) | BR7–BR16, BR18 and AC5 (outlet stock), AC9–AC23, AC25, AC26 have tests: `outlet-stock.routes.test.ts`, `stock-document/*.test.ts`, `outlet.managed-guard.test.ts`, `outlet.managed-transfer.test.ts`, `outlet-sales.managed-guard.test.ts`, `item-stock-ledger.test.ts` (S11 block). BR13 cases (sign per kind, window, limits, scope, outlet 422) stay and pass with item fixtures |
| Authorization (S01, S05) | No registration changed. The client outlet check reads the owner after the outlet share lock (L381) and answers one 422 message for an unknown, trashed, or foreign outlet (S05). The ERP guard reads `integration_client_id` after the same lock |
| SQL (D04, D05, D09) | Raw SQL is tagged `Prisma.sql` or tagged templates only; ids go through `Prisma.join`. The outlet stock list has `take` ≤ 500 and a fixed order by SKU (D10, S22); `fg_codes` ≤ 100 codes. No `await` in a loop over rows: one `postItemStockEntries` call per document, one lookup per ledger for the movement ids, one query for the managed outlets of a preview |
| Input (H02, H03, S06) | Unchanged schemas. The FG cursor refuses the old payloads (AC5) |
| Data exposure (H04, E04) | Finding 1 (details of `STOCK_INSUFFICIENT`). Mapped DTOs elsewhere; the outlet stock row holds `fg_code`, `fg_name`, `qty`, `updated_at` only |
| Configuration (S04, S07, S08) | No new variable, no dependency; `check:audit` n/a |
| Jobs (J04, J06) | The sales import worker keeps its payload parse. A managed outlet ends the job FAILED with the reason `STOCK_LOCATION_INTEGRATION_MANAGED` and per-row messages; no raw error reaches the status (E04) |
| Organization scope (S09) | No new boundary |
| Integrity (S10–S19, D12–D14) | Server sets actor `integration:<client code>`, reason, posting groups, and the movement time (database clock). Idempotency (S11): scope `integration:<client id>`, key = lowercase `movement_id`, hash = document hash, unique `(scope, key)`; replay by header; a reused id answers 422 whether it sits in the old or the item ledger (pre-check) or races (ledger key lock, then 422). Lock order: advisory lock, outlet FOR SHARE, items FOR UPDATE, idempotency keys, balances. Held-lock tests: client save waits for a post (N5, ledger test, adjust, worker post). Negative stock refused whole (BR12) with a rollback of the header |

## Coverage (owasp.md)

- Idempotency: found, ok. Replay, conflict, parallel identical (10 calls), mixed-case ids, and a refused document that later applies as a new attempt have tests.
- Race conditions: not found. Held-lock tests prove the outlet share lock against a client save for the adjust, the worker post, the stock document, and the ledger. Parallel sales that together exceed a balance: one applies, one gets 400.
- N+1: not found. Checked the stock document, the outlet stock read, the preview, and the cancel.
- A01 Access control / API1 / API5: not found for the diff; finding 1 is data exposure of internal ids, not access.
- A05 Injection: not found. Tagged SQL only.
- A06 Insecure design / API6: not found. Abuse cases AB1 (RM SKU, 422), AB3 (ERP adjust at a POS outlet, 409), AB4 (negative drive, 400), AB5 (foreign outlet, same 422), AB6 (old-ledger id reuse, 422) have tests.
- A08 Data integrity: not found. A document writes its header and movements in one transaction; any refusal rolls both back.
- A09 Logging: not found. The activity log row per applied document is unchanged; no secret in a log line.
- API4 Resource consumption: finding 2 (argued bound).
- API3 Object properties: finding 1.
- A02, A03, A04, A07, A10, API2, API8, API9, API10: n/a or not found; no config, dependency, secret, auth, or third-party change.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /stock-documents | ok (server sets actor, groups, time) | ok (replay, 409 on another body) | ok (403 without scope) | ok (one 422 for a foreign outlet) | ok (400 below 0, `STOCK_QTY_OUT_OF_RANGE` above the limit) | n/a | n/a |
| GET /outlets/:code/stock | n/a | n/a | ok (403 without scope) | n/a | n/a | n/a | n/a |
| outlet adjust, condition, reverse | n/a | ok (replay before the guard returns the first result) | ok (existing keys) | ok (409 at a managed outlet) | n/a | n/a | n/a |
| sales import preview, execute, cancel | n/a | ok | ok (existing keys) | ok (managed outlet refused at the worker and the cancel) | n/a | ok (cancel refuses CANCELLED and a stale version) | ok (unchanged CSV rules) |
