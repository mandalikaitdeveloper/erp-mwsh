# QA: item slice S11 — Integration API on items

Date: 2026-12-17 · Branch: `feature/item-s11-integration` · Plan: [2026-12-17-item-s11-integration](../plans/2026-12-17-item-s11-integration.md)
Modules: [integration items](../modules/integration/items/README.md)
Head commit: `ddcacf05f` (the last code commit; later commits hold docs and review records only) · Team mode: team · QA holder: mikaeladityan.99@gmail.com
Result: PASS (automated black box and white box, live browser QA) · Sign-off: mikaeladityan.99@gmail.com (QA), 2026-12-17

<!-- Head commit: the last code commit that QA tested. The report commit is always a later commit (L384). -->

## Environment

- Tests: API route, service, race, and baseline tests through `app.request()` and `bun test` (test database
  `flamboyan_s11_main_test` for scoped runs; parallel workers on the test Redis 6380 for the full suite) · Web: Vitest jsdom
  (logic and UI projects) · Shared: `bun test`.
- Gates on `0f8f6aae9` (code equal to the tracks merged; the later code commit `2e3a99d8d` changes OpenAPI texts only and its
  test file ran green, 23 pass): `backend-verify` all 11 steps green (bun, prisma, migrate, conventions, arch, typecheck, shared,
  test 13361 pass, parity strict, web, security PASS on 101 files); web gate exit 0 (6694 logic pass), `test:ui` exit 0
  (5739 pass), web `build` exit 0. No migration in this branch.
- Final gates on `ddcacf05f`: `backend-verify` all 11 steps green (API 13362 pass, `check:security` PASS on 105 files); web gate
  exit 0 (6694 logic pass), `test:ui` exit 0, web `build` exit 0.
- Live (user said yes, 2026-12-17): API on port 3120, worker, web on port 3131 of this worktree, development database
  `flamboyan_s11_main` (seeded; QA item `QA-GOR-30` and GOOD 5 at outlets PMS and DPM inserted for the run). Orca browser in
  a split pane, driven by a Haiku subagent; the QA holder checked the key screenshots (S3, S6, S7b). Screenshots:
  `/tmp/item-s11-integration/qa-shots/` (outside the repo).
- Accounts: integration API keys from `createIntegrationClientWithKey` per scope; ERP test tokens per permission set (`encryptAccess`).

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | FG item and RM item; feed without cursor | FG row with SKU code, item category, size, no `slug`; RM absent | As expected | PASS | `api:integration/catalog.routes.test.ts` → `AC1: a row shows the SKU as code, …` |
| BB2 | AC2 | main | FG item to Trash after T; `updated_since=T` | Row with `deleted_at` | As expected | PASS | `catalog.routes.test.ts` → `AC2: …` |
| BB3 | AC3 | filter | `codes` exact, `search` case-insensitive | Matching rows only | As expected | PASS | `catalog.routes.test.ts` → `AC3: …` |
| BB4 | AC4 | paging | three items, `take=2`, follow cursor | Third item once, then null | As expected | PASS | `catalog.routes.test.ts` → `AC4: …` |
| BB5 | AC5 | negative | old full cursor, old incremental cursor, `abc` on feed and outlet stock | 422 "Cursor tidak valid" | As expected | PASS | `catalog.routes.test.ts` → `AC5: …`; `outlet-stock.routes.test.ts` → `cursor (BR3, AC5)` |
| BB6 | AC6 | filter | `/page?category_slug=parfum` | Only that category; no `slug` | As expected | PASS | `catalog-fg-page.routes.test.ts` → `AC6: …` |
| BB7 | AC7 | negative | `/page?status=FAVOURITE` | 422; NEW_LAUNCHING accepted | As expected | PASS | `catalog-fg-page.routes.test.ts` → `AC7: …` |
| BB8 | AC8 | empty | category without items | Listed; sorted by name | As expected | PASS | `catalog-fg-page.routes.test.ts` → `AC8: …` |
| BB9 | AC9 | main | GOOD 5, RETURN 2 | `qty` 7; no `fg_slug` | As expected | PASS | `outlet-stock.routes.test.ts` → `AC9, AC10: …` |
| BB10 | AC10 | boundary | qty 0 row and qty 3 row | Only the qty 3 row | As expected | PASS | same test |
| BB11 | AC11 | empty | `fg_codes` of a live item without balance | qty 0, `updated_at` null | As expected | PASS | `outlet-stock.routes.test.ts` → `AC11: …` |
| BB12 | AC12 | negative | `fg_codes=ZZZ,RM-10` (and a trashed item) | 422 naming codes in input order | As expected | PASS | `outlet-stock.routes.test.ts` → `AC12: …` |
| BB13 | AC13 | main | GOOD 10:00, RETURN 11:00 | `last_updated_at` 11:00 | As expected | PASS | `outlet-stock.routes.test.ts` → `AC13: …` |
| BB14 | AC14 | negative | sale line for an FG item in Trash | 422 `lines.0.fg_code`, no header | As expected | PASS | `stock-document.routes.test.ts` → `AC14, AC15: …` |
| BB15 | AC15 | negative | line for an RM SKU | 422 `lines.0.fg_code` | As expected | PASS | same test |
| BB16 | AC16 | main | GOOD 5, sale −2 | 200 applied, GOOD 3, one OUT movement, actor `integration:<code>`, reason `sale` | As expected | PASS | `stock-document.service.test.ts` → `AC16: …` |
| BB17 | AC17 | main | RETURN 0, refund +1 | RETURN 1, GOOD unchanged | As expected | PASS | `stock-document.service.test.ts` → `AC17: …` |
| BB18 | AC18 | negative | sale over balance on lines 0 and 2 | 400 `STOCK_INSUFFICIENT`, details for lines 0 and 2 with `path`, `fg_code`, `available_qty`, `requested_qty` only; nothing stored | As expected | PASS | `stock-document.routes.test.ts` → `AC18: …`; `stock-document.service.test.ts` → `AC18: …` |
| BB19 | AC19 | order | receipt, then the refused document again | 200 `applied` (not replayed); balances 4/4/0; one header | As expected | PASS | `stock-document.service.test.ts` → `AC19: …`; `stock-document.routes.test.ts` → `AC19, AC21: …` |
| BB20 | AC20 | negative | `movement_id` used before S11 (old ledger) | 422 | As expected | PASS | `stock-document.service.test.ts` → `AC20: …` |
| BB21 | AC21 | idempotency | same body twice; another body | `replayed` with the same ids; 409 `IDEMPOTENCY_CONFLICT` | As expected | PASS | `stock-document.service.test.ts` → `AC21: …` (two cases) |
| BB22 | AC22 | permission | adjust, condition move, reversal at a managed outlet; same at a free outlet | 409 `STOCK_LOCATION_INTEGRATION_MANAGED`; free outlet succeeds; 409 also before a shortage check | As expected | PASS | `warehouse/stock/outlet/outlet.managed-guard.test.ts` → `AC22: …` |
| BB23 | AC23 | main | item transfer Warehouse → managed outlet | Posts | As expected | PASS | `outlet.managed-transfer.test.ts` → `AC23: …` |
| BB24 | AC24 | contract | baselines after the change | Differences only ID1–ID11 | As expected (`slug`, `fg_slug` removed; new 400 shape) | PASS | `catalog.baseline.test.ts`, `outlet-stock.baseline.test.ts`, `stock-document.baseline.test.ts`, `unchanged.baseline.test.ts` |
| BB25 | AC25 | permission, race | preview with a managed outlet row; assignment after a clean preview; cancel at a managed outlet | 200 with error row; worker job FAILED, nothing posts; cancel 409 | As expected | PASS | `outlet-sales.managed-guard.test.ts` → `AC25: the preview`, `the worker post`, `the cancel` |
| BB26 | AC26 | boundary | one document, two lines of one SKU (−1, −2) | 200; GOOD 2; movements 5→4 and 4→2, own posting groups | As expected | PASS | `stock-document.service.test.ts` → `AC26: …`; ledger test in `lib/item-stock-ledger.test.ts` |

### Live browser QA

| ID | Rule | Steps | Expected | Actual | Result |
|---|---|---|---|---|---|
| LB1 | BR16, ui.md | Client `qa_pos` with Outlet stok PMS; adjust +1 at PMS | Refused: "Stok outlet ini dikelola client integrasi. Ubah stok lewat dokumen stok client."; stock stays 5 | As expected | PASS |
| LB2 | BR16 | Adjust +1 at DPM (no client) | Saved, stock 6 | As expected | PASS |
| LB3 | BR16 | Condition move GOOD → RETURN at PMS | Refused with the same message | As expected | PASS |
| LB4 | BR16, AC25 | Sales import preview: PMS 1, DPM 1 | PMS row error "Outlet dikelola client integrasi"; DPM valid; "Jalankan Import" disabled | As expected | PASS |
| LB5 | BR20 | Client docs panel | FG keyed by `code`; no `fg_slug`; stock rules say GOOD + RETURN | r2: the "Aturan stok outlet" block still said GOOD only and month rules (Q7); r3 after `00a979823`: as expected | PASS (after fix) |
| LB6 | BR16 | Ubah Client → Outlet stok hint | Names client documents and ERP item transfers | r3 after `ddcacf05f`: as expected (Q8) | PASS (after fix) |

Run 1 of the live QA stopped on setup errors of the QA spec (client code with a hyphen; no outlet balance row to adjust), not on
product defects; run 2 used `qa_pos` and seeded balances. Dev-only note: the TanStack Devtools button covers the Simpan button of the
adjust panel in development mode (not in a build; not an S11 change).

Rate limit (429) cases stay QA black box only (L190); the integration rate limiter did not change in S11.

## White box

| ID | BR | Code | Test | Result |
|---|---|---|---|---|
| WB1 | BR1 | `modules/integration/catalog/fg/fg.service.ts:14-57` (FG select, `FG_ONLY`, `list`) | AC1, AC2 | PASS |
| WB2 | BR2 | `lib/integration-catalog.ts:35-49` (`codeColumnOf`, `catalogFilterWhere` on `sku`) | AC3 | PASS |
| WB3 | BR3 | `lib/integration-catalog.ts:51-100` (key `sku` vs `slug`, `encodeCursor`); FG cursor schema in `packages/shared/src/integration/catalog/catalog.schema.ts` | AC4, AC5 | PASS |
| WB4 | BR4 | `fg.service.ts:59-84` (`pageWhere`, `PAGE_ORDER`, `page`) | AC6 | PASS |
| WB5 | BR5 | `packages/shared/src/integration/catalog/fg/fg.schema.ts` (`ITEM_STATUS`) | AC7 | PASS |
| WB6 | BR6 | `fg.service.ts:86-` (`filterOptions` on `item_categories`) | AC8 | PASS |
| WB7 | BR7 | `modules/integration/outlet-stock/outlet-stock.service.ts:17` (`SELLABLE` GOOD and RETURN), `:32-55` | AC9 | PASS |
| WB8 | BR8 | `outlet-stock.service.ts:20-55` (`resolveFgItemIds`, `itemsQuery`) | AC10–AC12 | PASS |
| WB9 | BR9 | `outlet-stock.service.ts:57-` (`last_updated_at` over GOOD and RETURN of live FG items) | AC13 | PASS |
| WB10 | BR10 | `modules/integration/stock-document/stock-document.service.ts:133-154` (`resolveFgItemIds`, `lockFgItems` re-check after the lock) | AC14, AC15 | PASS |
| WB11 | BR11 | `stock-document.service.ts:170-246` (`applyStockDocument`: RETURN for refund, entry `posting_group_id`); `lib/item-stock-ledger.ts:780` | AC16, AC17, AC26 | PASS |
| WB12 | BR12 | `stock-document.service.ts:120-131` (`clientShortage`), `:240` (catch) | AC18, AC19 | PASS |
| WB13 | BR13 | `stock-document.service.ts:60-87` (time window, sign per kind), `:108-118` (outlet of the client); body limit and scope in the route | existing BR13 cases in `stock-document.routes.test.ts` and `stock-document.service.test.ts` (kept, item fixtures) | PASS |
| WB14 | BR14 | `stock-document.service.ts:156-168` (`assertMovementIdsUnused` on both ledgers); ledger key lock and the `IDEMPOTENCY_CONFLICT` mapping in `postStockDocument` | AC20; `stock-document.race.test.ts` (one id on two documents) | PASS |
| WB15 | BR15 | `stock-document.service.ts:89-106` (`findReplay`), `:248-` | AC21; race: 10 identical requests | PASS |
| WB16 | BR16 | `lib/item-stock-ledger.ts:240-252` (`integration_client_id` after the share lock); `outlet/outlet.service.ts:72-76, 252, 393, 522`; `outlet-sales-post.shared.ts:74`; `outlet-sales.service.ts:441`; `lib/integration-managed-location.ts:5` | AC22, AC23, AC25; held-lock tests | PASS |
| WB17 | BR17 | Operating rule; `docs/integration/README.md` → Dokumen stok → Aturan (last bullet) | – (Rollout) | PASS |
| WB18 | BR18 | No reader of `finish_goods` or `fg_stocks` left in `modules/integration/catalog/fg`, `outlet-stock`, `stock-document` except the BR14 lookup and the header replay | AC1, AC9, AC16 (old rows ignored in `outlet-stock.routes.test.ts`) | PASS |
| WB19 | BR19 | `src/test/integration/*.baseline.test.ts`, `baseline/*.shape.json` (T7 `138d4d3cc`) | AC24 | PASS |
| WB20 | BR20 | `lib/integration-openapi.ts`, `docs/integration/openapi.v1.json`, `docs/integration/README.md`, web `features/integration-client/integration-docs.*` | `openapi.test.ts` (23 pass); web `integration-docs.test.ts`, `integration-docs.panel.test.tsx` | PASS |
| WB21 | BR21 | `docs/modules/integration/purchase-order/README.md:3` ("Removed" banner from S4-1) | – (docs) | PASS |

## Security review

- `docs/reviews/2026-12-17-item-s11-be-catalog-security.md`: Status PASS.
- `docs/reviews/2026-12-17-item-s11-be-stock-security.md`: Status PASS (finding 1 internal ids in `STOCK_INSUFFICIENT` fixed
  `cc4d24094`; finding 2 lock bound accepted).
- `docs/reviews/2026-12-17-item-s11-fe-security.md`: Status PASS.
- `check:security` on the integrated branch: PASS (101 changed files, 2 security scopes).
- OWASP API3 (excessive data exposure): checked on the new 400 answer (BB18). API1 (object level): the outlet-per-client check
  stays one message (old BR4, S05).

## Findings

| ID | Severity | Where | Status |
|---|---|---|---|
| Q1 | medium | be-stock security finding 1 (internal ids in shortage details) | fixed `cc4d24094` |
| Q2 | medium | CODE be-stock S1-F1 (lib import cycle) | fixed `7ae13bb56` |
| Q3 | medium | CODE be-stock S2-F1 (400 before 409 at a managed outlet) | fixed `4c0310c12` |
| Q4 | medium | CODE be-catalog C6-F1 (retry rule for `STOCK_INSUFFICIENT`) | fixed in T20 `877f0caf4` |
| Q5 | medium | CODE fe F4-F2 (sample key assertion) | fixed `25ce7cea6` |
| Q6 | medium | CODE branch W3-F1, W3-F2 (OpenAPI stock texts) | fixed `2e3a99d8d` |
| Q7 | medium | Live QA LB5: web docs block "Aturan stok outlet" kept the old stock meaning (BR7, BR20) | fixed `00a979823`; lesson L569 |
| Q8 | low | Outlet picker hint said "hanya" client documents change the stock; ERP item transfers also do (BR16) | fixed `ddcacf05f` |

No open high or medium finding.

## Open items (not findings)

- Integration clients (POS, Ecommerce) must apply the Rollout of the module README before the release to `main` (breaking changes ID1–ID11).

## Sign-off

QA sign-off: mikaeladityan.99@gmail.com (QA), 2026-12-17, on head `ddcacf05f`. Every AC has a BB case, every BR a WB row, every
finding a status; CODE branch review r4 APPROVED. Next: branch-finish (push and draft PR into `staging`), end stop to the user.
