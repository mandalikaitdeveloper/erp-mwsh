# Plan: integration purchase order

Date: 2026-11-05 · Branch: `feature/integration-purchase-order` (flow §2.0) · Tier: Full
Modules: [integration/purchase-order](../modules/integration/purchase-order/README.md) (design approved 2026-11-05, DESIGN review r4 approved at `a13b3a76`)
Status: approved by the user 2026-11-05 (PLAN review r3 approved at `780428d4`)

## Change brief

- Add two read-only Integration API v1 endpoints for the QC app: `GET /purchase-orders` and
  `GET /purchase-orders/{po_number}` ([api.md](../modules/integration/purchase-order/api.md)).
  The fields follow contract v1 in `iqc-mandalika` (`docs/integration/erp-purchase-order-api.md` §4.3; scope split in its §9, commit `1298812`).
- Add three scopes, one per PO category, and filter both endpoints by the categories the client
  holds; a PO outside them gets 404 ([README.md#business-rules](../modules/integration/purchase-order/README.md#business-rules) BR2–BR5).
- Show the scopes as one "Purchase order (baca)" group with sub check boxes in the client dialog
  (BR11, [ui.md](../modules/integration/purchase-order/ui.md)).
- Extend the docs panel parser for a detail `GET`, and its scope badge for "any of three"
  ([README.md#codebase-findings](../modules/integration/purchase-order/README.md#codebase-findings)).
- No Prisma change. Inspected models: `PurchaseOrder` (`apps/api/prisma/schema.prisma:1153`),
  `PurchaseOrderItem` (`:1274`), `IntegrationClient.scopes` (`:1868`). No user permission key.
- Non-goals: QC to ERP stock notifications, incremental mode, a `categories` list field, QC code
  ([README.md#scope](../modules/integration/purchase-order/README.md#scope)).

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | shared contract | `packages/shared/src/integration/scope.ts`, `scope.test.ts`, `packages/shared/src/integration/purchase-order/purchase-order.schema.ts`, `purchase-order.schema.test.ts`, `apps/web/src/features/integration-client/integration-client.labels.ts` (scope labels only, N1) | `backend-endpoint`, `backend-auth`, `backend-testing`, `frontend-ui` | H01, H03, H04, H06, H07, D10, BR6, BR10, BR12 | `cd packages/shared && bun test src/integration` (new tests fail first: three scopes and the category map (N2); strict query with `take` 1–100 and full-mode cursor; param `po_number` 1–20; strict response rejects a money or actor key); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (flow §6.2 step 4). The commit SHA is the contract SHA | – |
| T2 | be | auth | `apps/api/src/middleware/integration-scope.ts`, `apps/api/src/test/integration/integration-scope.test.ts` | `backend-auth`, `backend-testing` | S20, BR2 | `bun run --cwd apps/api test src/test/integration/integration-scope.test.ts` (fails first: any-of-scopes passes with one, 403 `INTEGRATION_FORBIDDEN_SCOPE` with none) | T1 |
| T3 | be | service | `apps/api/src/modules/integration/purchase-order/purchase-order.{schema,service}.ts`, `apps/api/src/test/integration/purchase-order.service.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | A02, A04, A05, D04, D09, H04, S05, T01, T09, BR1, BR3, BR4, BR5, BR7, BR8, BR9 | `bun run --cwd apps/api test src/test/integration/purchase-order.service.test.ts` (fails first: category filter; AC3 supplier `source` move, and an import-only client lists the moved POs with `category` `IMPORT`; AC4 quantities equal the ERP PO detail after receipt, reversal, count correction, amendment, remainder cancel, legacy `missing_qty`; `rm.code` fallback; keyset pages with no duplicate or gap when a PO closes between pages; detail returns `RECEIVED` and `CANCELLED` POs; detail 404 for unknown and out-of-scope numbers; `RECEIVED` back to `PARTIALLY_RECEIVED` returns to the list); `! grep -rn "qc_" apps/api/src/modules/integration/purchase-order/` and `! grep -rn "application/qc" apps/api/src/modules/integration/purchase-order/` (BR1); ledger row records the N+1 review (N3) | T1 |
| T4 | be | endpoint | `apps/api/src/modules/integration/purchase-order/purchase-order.{route,controller}.ts`, `apps/api/src/modules/integration/integration.routes.ts`, `apps/api/src/test/integration/purchase-order.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, H03, H05, S05, S15, S20, T02, T11, BR2, BR4, BR5, BR6 | `bun run --cwd apps/api test src/test/integration/purchase-order.routes.test.ts` (fails first: AB1–AB6, AC1, AC2; 401 without key; 403 suspended; detail 200 for a `RECEIVED` and a `CANCELLED` number; the real response parses with the strict shared schema) | T2, T3 |
| T5 | be | endpoint docs | `apps/api/src/lib/integration-openapi.ts`, `docs/integration/openapi.v1.json`, `apps/api/src/test/integration/openapi.test.ts`, `apps/api/scripts/integration-smoke.ts` | `backend-endpoint`, `backend-testing` | S24, H06 | `bun run --cwd apps/api test src/test/integration/openapi.test.ts` (fails first: path list and the two PO operations, N4); `bun run --cwd apps/api integration:openapi`; `bun run --cwd apps/web test:logic src/test/integration-client`; smoke against the local dev API (N6): a key with every scope → exit 0, PO list and detail `[OK]` (or `[SKIP]` when no PO is open); a key with no PO scope → `[FAIL]` lookup with HTTP 403 and exit 1; a key whose only PO category has no open PO → `[SKIP]`, or the ledger records why this case did not run | T4, T7 |
| T6 | fe | form | `apps/web/src/features/integration-client/integration-client-form.schema.ts`, `components/integration-client-form-dialog.tsx`, `apps/web/src/test/integration-client/integration-client.form.test.ts`, `integration-client-form-dialog.test.tsx` | `frontend-forms`, `frontend-ui`, `frontend-testing` | FD01, FF01, FF02, FF03, FF05, FT05, FT08, FA08, BR11 | `bun run --cwd apps/web test:logic src/test/integration-client/integration-client.form.test.ts` (fails first: AC5, AC7, AC8, AC9); `bun run --cwd apps/web test:ui src/test/integration-client/integration-client-form-dialog.test.tsx`; `bun run --cwd apps/web typecheck`; visual: dialog "Ubah Client" with the PO group | T1 |
| T7 | fe | ui | `apps/web/src/features/integration-client/integration-docs.openapi.ts`, `integration-docs.content.ts`, `apps/web/src/test/integration-client/integration-docs.test.ts` | `frontend-ui`, `frontend-testing` | FT01, FT03, FA04 | `bun run --cwd apps/web test:logic src/test/integration-client/integration-docs.test.ts` (fails first: a detail `GET` whose 200 `data` is one object parses from a fixture document; `PARAM_HINTS.po_number` and the purposes of `listPurchaseOrders` and `getPurchaseOrder` exist, N4); the same suite stays green against the committed document | T1 |
| T9 | fe | ui | `apps/web/src/features/integration-client/components/integration-docs.tsx`, `apps/web/src/test/integration-client/integration-docs.panel.test.tsx` | `frontend-ui`, `frontend-testing` | FT01, FT08, FA08 | `bun run --cwd apps/web test:ui src/test/integration-client/integration-docs.panel.test.tsx` (fails first, against the generated document: both PO endpoints render (AC6); with no PO scope both show "Client ini belum punya izin"; with one PO scope neither does); visual: client detail docs panel | T5, T7 |
| T8 | docs | docs | `docs/modules/integration/purchase-order/`, `docs/modules/README.md`, `docs/integration/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/testing/integration-purchase-order-fe-uit.md` | `module-documentation` | – | status `implemented`; links resolve; Indonesian "Purchase order" section in the consumer guide; `bun run --cwd apps/api postman:validate`; UIT covers AC5–AC9; runs before the last CODE review | T5, T6, T9 |

Notes (only decisions a skill template cannot show):
- N1: `INTEGRATION_SCOPE_LABELS` is a `Record` over every scope (`integration-client.labels.ts:5`),
  and flow §6.2 step 4 needs both typechecks green at the lock. The contract lock adds the three
  labels. The contract track owns `integration-client.labels.ts`; T6 does not edit it.
- N2: `scope.ts` holds the PO category ↔ scope map. The service (categories from the client's
  scopes) and the dialog (the group) read this one map.
- N3: list = one `findMany` with the status, `po_number`, `supplierCategoryWhere`, and slug keyset
  filters, `take + 1`, then one coverage query for every line of the page (`supplierCoverageCtes`,
  then `deriveSupplierCoverage` per line), then `nextPage`. Never `loadSupplierCoverage` (it joins
  `qc_*`). Import the helpers from `purchase/internal/`; change nothing there.
- N4: the web imports the committed `docs/integration/openapi.v1.json` at module load
  (`integration-docs.openapi.ts:3`), and its logic tests need copy for every documented parameter
  and operation (`integration-docs.test.ts:116-128`). T7 lands the parser change and that copy
  before T5 commits the new file. T5 uses tag `purchase-order` and operation IDs
  `listPurchaseOrders` and `getPurchaseOrder`; T9 maps that tag to the three scopes.
- N5: one `NotFoundError` message for an unknown and an out-of-scope `po_number` (S05).
- N7: code review fixes (fe r1 F2, F3) touch `packages/shared/src/integration/client/client.schema.test.ts` and
  `integration-client.labels.ts`; the inline session owns both tracks, and the wire contract does not change.
- N6: smoke script (`integration-smoke.ts:38-45` assumes a page and sends `take=500`): take each
  path's `take` from its OpenAPI maximum; get `{po_number}` from the first PO of the list; `[SKIP]`
  only when that list answers 200 and is empty, `[FAIL]` and exit 1 for any other lookup result;
  check a detail `GET` as one object against its schema, without a cursor walk.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `claude:claude-opus-5-5` (this session) | `feature/integration-purchase-order` | `packages/shared/src/integration/scope.ts`, `packages/shared/src/integration/scope.test.ts`, `packages/shared/src/integration/purchase-order/`, `apps/web/src/features/integration-client/integration-client.labels.ts` (N1; no route, flow §6.2) | `apps/api/`, other `apps/web/` paths, other `packages/shared/src/` paths |
| be | `claude:claude-opus-5-5` (this session) | same branch | `apps/api/src/modules/integration/purchase-order/`, `apps/api/src/modules/integration/integration.routes.ts`, `apps/api/src/middleware/integration-scope.ts`, `apps/api/src/lib/integration-openapi.ts`, `docs/integration/openapi.v1.json`, `apps/api/scripts/integration-smoke.ts`, `apps/api/src/test/integration/` | `apps/web/`, `packages/`, `apps/api/src/modules/application/` (read-only reuse, N3), `apps/api/prisma/` |
| fe | `claude:claude-opus-5-5` (this session) | same branch | `apps/web/src/features/integration-client/`, `apps/web/src/test/integration-client/` | `apps/api/`, `packages/`, `docs/integration/openapi.v1.json`, `integration-client.labels.ts` (contract, N1) |
| docs | plan owner (this session) | same branch, after T5–T7 and T9 | `docs/modules/integration/purchase-order/`, `docs/modules/README.md`, `docs/integration/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/testing/integration-purchase-order-fe-uit.md`, this plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `1 = Full execution` (user, 2026-11-05)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6.1-sol`, effort `high`
- Main executor (contract + be): `claude:claude-opus-5-5` (this session)
- Parallel executors (fe, be-<module>, or `none`): `none` (fe also runs in this session)
- Code reviewer: `codex:gpt-6.1-sol`, effort `medium`
- Review cap: 5 per stage (Full, flow §7)
- Finish: stop before push
- GitHub tracking: `no`
- Team mode: `solo` (`docs/team.md`)
- Contract SHA: `e44f7193` (T1)
- Fork SHA (track worktrees start here): `n/a` (inline, no track worktrees)
- Base commit: `30541e92`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): one inline checkout — dev `flamboyan_ipo` with `REDIS_DB=12`, test `flamboyan_ipo_test` with `REDIS_DB=13`, API port 3000, Vite port 3001 (2026-11-05)

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| design-review | – | `codex:gpt-6.1-sol` | `78ecbc7c` → `a13b3a76` | DESIGN r1–r4, `codex exec -s read-only` | 0 | `docs/reviews/2026-11-05-integration-purchase-order-design-r1.md` … `-r4.md`; r4 APPROVED |
| plan-review | – | `codex:gpt-6.1-sol` | `3c3bb7c2` → `780428d4` | PLAN r1–r3, `codex exec -s read-only` | 0 | `docs/reviews/2026-11-05-integration-purchase-order-plan-r1.md` … `-r3.md`; r3 APPROVED |
| baseline | – | `claude:claude-opus-5-5` | `1beae760` | `check:bun`; shared gate; api gate; web gate; `check:parity`; api `test src/test/integration/`; web `test:ui src/test/integration-client` | 0 | 1019 shared pass; web 2167 pass; parity 0/0; api integration 100 pass; web ui 9 pass (`/tmp/integration-purchase-order/baseline/`) |
| T1 | contract | `claude:claude-opus-5-5` | `1beae760` → `e44f7193` | `cd packages/shared && bun test src/integration` (RED: module missing, 2 fail; GREEN 58 pass); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | 0 | shared gate 1032 pass (first run failed `tsc` on a test fixture type, fixed with `z.input`); parity 0/0; api and web typecheck 3/3 tasks; no lesson — one-step fixture type fix |
| T6 | fe | `claude:claude-opus-5-5` | `e44f7193` → `a50a1564` | `test:logic integration-client.form.test.ts` (RED 6 fail → GREEN 14 pass); `test:ui integration-client-form-dialog.test.tsx` 9 pass (mutation of the group toggle failed AC5 and AC7, then restored); `bun run --cwd apps/web typecheck`; `test:logic` and `test:ui` of `src/test/integration-client` | 0 | logic 42 pass, ui 12 pass; T1 had made the dialog show 6 flat boxes, which T6 replaced; visual: pending the browser question at the gate; no lesson |
| T2 | be | `claude:claude-opus-5-5` | `a50a1564` → `23e16874` | `bun run --cwd apps/api test src/test/integration/integration-scope.test.ts` (RED: export missing → GREEN 4 pass) | 0 | no lesson |
| T3 | be | `claude:claude-opus-5-5` | `23e16874` → `08f5e807` | `bun run --cwd apps/api test src/test/integration/purchase-order.service.test.ts` (RED: module missing → GREEN 13 pass); BR1 greps; `bun run --cwd apps/api typecheck` | 0 | AC3, AC4 against `poService.detail`, keyset, 404 parity; N+1 review: one `$queryRaw` per page (test N3) plus one `findMany`; two test fixes (line order by created_at then id; barcode restore) — lesson L081 |
| T4 | be | `claude:claude-opus-5-5` | `08f5e807` → `1fff8784` | `bun run --cwd apps/api test src/test/integration/purchase-order.routes.test.ts` (RED 8 fail → GREEN 10 pass); `test src/test/integration/` 127 pass; api conventions 0/0; `check:arch` 23 pass; api `tsc` | 0 | first gate run: `tsc` error in a test header array (fixed); second run: arch N1 and SEC-QC-03 timed out under parallel load — repeat of L069 (folded), rerun alone green; no new lesson |
| T7 | fe | `claude:claude-opus-5-5` | `1fff8784` → `3b3b41cd` | `test:logic integration-docs.test.ts` (RED: detail parse and PO copy, 2 fail → GREEN); `test:logic src/test/integration-client` 45 pass; `bun run --cwd apps/web typecheck` | 0 | the existing exact-list test now filters out the purchase-order tag; T9 asserts the PO endpoints on the generated document (N4); 404 copy now covers PO numbers; no lesson |
| T5 | be | `claude:claude-opus-5-5` | `3b3b41cd` → `10520d95` | `test src/test/integration/openapi.test.ts` (RED 2 fail → GREEN 13 pass); `integration:openapi`; web `test:logic src/test/integration-client` 45 pass; smoke on the worktree API (port 3100, `flamboyan_ipo`): all-scope key exit 0 (PO list and detail OK), no-PO key `[FAIL] lookup nomor PO → HTTP 403` exit 1, fragrance-only key `[SKIP] daftar PO kosong` exit 0 | 0 | smoke data: three clients and one PO in `flamboyan_ipo` only; a first seed run lost its key (output masked), recreated as `smoke_full`; scratch `launch.json` and key file removed; no lesson |
| T9 | fe | `claude:claude-opus-5-5` | `10520d95` → `e9b86bf2` | `test:ui integration-docs.panel.test.tsx` (RED: no PO pills or warning, 2 fail → GREEN 4 pass); `test:ui src/test/integration-client` 16 pass; `bun run --cwd apps/web gate` (conventions 0/0, arch 10 pass, tsc, logic 2177 pass) | 0 | the full endpoint list with the PO endpoints is asserted here (N4); visual: pending the browser question at the gate; no lesson |
| security | be, fe | `claude:claude-opus-5-5` | `e9b86bf2` → `e7d5179f` | `backend-security-review`, `frontend-security-review`; `bun run check:security` | 0 | `docs/reviews/2026-11-05-integration-purchase-order-be-security.md`, `-fe-security.md`: no findings; check:security PASS (45 changed files, 2 scopes) |
| browser | fe | `claude:claude-opus-5-5` | `fd0070bd` | built-in browser; API `:3110` and web `:3111` of this worktree on `flamboyan_ipo` (seeded), seeded local developer account | 0 | B1 list shows the PO scope pills; B2 Tambah Client: unticked group, no sub boxes; B3 ticking the group ticks Fragrance, Import, Local; B4 empty group → "Pilih minimal 1 jenis PO", no request; B5 Ubah smoke_fragrance: group with Fragrance only; B6 docs panel: three PO labels, no warning; B7 smoke_nopo: warning on both PO endpoints; B8 375 px: sub boxes in one row, no horizontal overflow. Nothing saved. Note: "Lihat field response" lists the PO top-level fields only; line fields are in the OpenAPI file |
| code-review be r1 | be | `codex:gpt-6.1-sol` | `fd0070bd` | `codex exec -s read-only`, effort medium | 0 | REVISE: F1 A02 (pending the user), F2 keyset cursor test, F3 smoke null identifier, F4 BR9 evidence — `docs/reviews/2026-11-05-integration-purchase-order-code-be-r1.md` |
| code-review be r1 fixes | be | `claude:claude-opus-5-5` | `b4e5a093` → `7aa47d4a` | `test purchase-order.service.test.ts` 13 pass (keyset `gte` mutation fails it); smoke script compiles; evidence BR9 updated | 0 | F1 kept by the user's decision (follow-up session); F2–F4 fixed; no lesson |
| code-review fe r1 | fe | `codex:gpt-6.1-sol` | `b4e5a093` | `codex exec -s read-only`, effort medium | 0 | REVISE: F1 take example, F2 BR12 contract test, F3 FU07 labels — `docs/reviews/2026-11-05-integration-purchase-order-code-fe-r1.md` |
| code-review fe r1 fixes | fe | `claude:claude-opus-5-5` | `7aa47d4a` → `a01d762f` | web `test:logic` 46 pass (take test red → green), `test:ui` 16 pass; shared `bun test src/integration/client` 11 pass (group-field mutation fails 3); shared gate 1033 pass; web `tsc` | 0 | no lesson |
| code-review r2 | be, fe | `codex:gpt-6.1-sol` | `cc8e43b4` | scope-limited, `codex exec -s read-only`, effort medium (two runs in parallel) | 0 | fe APPROVED; be REVISE with one low (F4: Purchase test gap) — evidence BR9 corrected, follow-up proposed; `docs/reviews/2026-11-05-integration-purchase-order-code-be-r2.md`, `-code-fe-r2.md` |
| T8 | docs | `claude:claude-opus-5-5` | `cc8e43b4` → `d8785b71` | module docs statuses `implemented`; `docs/integration/README.md` Purchase order section; Postman "Integration API / Purchase Order" (2 requests, variables `integration_api_key` empty, `integration_po_number`); UIT `docs/testing/integration-purchase-order-fe-uit.md`; `git diff --check`; relative links resolve; `bun run --cwd apps/api postman:validate` | 0 | Postman diff adds lines only (L044); PRD row stays `in progress` until `branch-finish` |
| code-review branch | be, fe, docs | `codex:gpt-6.1-sol` | `d8785b71`, `85214947` | three slices in parallel, then docs round 2; author ran `check-parity --strict` (0 error, 0 warn) | 0 | all slices APPROVED; docs F1, F2 fixed in `85214947`; be F4 open (low, Purchase test gap, follow-up proposed) — `docs/reviews/2026-11-05-integration-purchase-order-code-branch.md` |
| code-review post-approval | docs | `codex:gpt-6.1-sol` | `9399cb1c` | `codex exec -s read-only`, effort medium, diff `85214947..9399cb1c` | 0 | APPROVED: PRD row `implemented`, ledger and records only |
| verify backend | be | `claude:claude-opus-5-5` | `9399cb1c` | `bun .agents/skills/backend-verify/scripts/backend-verify.ts` (all default steps, `SEED_TARGET_DB=flamboyan_ipo_test`) | 0 | bun, prisma, migrate, conventions, arch (23 pass), typecheck, shared (1033 pass), test (4546 pass, 0 fail), parity strict, web typecheck, check:security PASS (54 files, 2 scopes); migration-test not run: no migration |
| verify frontend | fe | `claude:claude-opus-5-5` | `9399cb1c` | `apps/web` `check`, `test:logic`, `test:ui`, route tree, `verify-greps.ts` | 0 | check 0 error 0 warn; logic 2178 pass; ui 1386 pass; routeTree tracked and unchanged; greps 6a–6i no hit (351 added lines); build skipped: no route, config, or dependency change; bun audit skipped: no dependency change; contract step and check:security reused from the backend run on the same commit |
| finish | – | `claude:claude-opus-5-5` | `9399cb1c` | `branch-finish` §1–§4; `lessons.ts check` | 0 | readiness: Ready for PR; Finish = stop before push. Lessons: L081 (cleanup cascade); repeat of L069 (folded) recorded at T4; no lesson for one-step fixes (fixture type, seed key) and the preview `cd` path (Claude app only) |
