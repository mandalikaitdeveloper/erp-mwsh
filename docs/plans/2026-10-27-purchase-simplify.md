# Plan: Purchase simplify

Date: 2026-10-27 · Branch: `refactor/purchase-simplify` (flow §2.0) · Tier: Full
Modules: [purchase/simplify](../modules/purchase/simplify/README.md)

## Change brief

Make the Purchase screens plain Indonesian and fewer, and remove dead and duplicated Purchase
code. PO business behavior does not change (BR1).
- Screens: one list `/purchase/po` with category and status tabs, infinite + virtual
  ([ui.md](../modules/purchase/simplify/ui.md)); detail header with the next action and "⋯" (BR5); one term list.
- Removed: discrepancy report (user decision: QC owns it), "Panduan Purchase", create/edit
  routes, legacy receipt writer, 404 stubs, unused exports ([flow.md#removed](../modules/purchase/simplify/flow.md#removed)).
- Backend: `po.service.ts` split, one helper per duplicate, `src/lib/idempotency.ts`,
  Indonesian service messages ([flow.md#service-split](../modules/purchase/simplify/flow.md#service-split)).
- Data: no Prisma change; inspected models `PurchaseOrder`, `PurchaseReceipt`, `PurchaseApproval` (flow §6.2 step 1).
- Non-goals: QC screens and services, `middleware/permission.ts` message, permission keys, PO statuses.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | shared contract | `packages/shared/src/purchase/discrepancy/` (delete), `packages/shared/src/purchase/{index,receipt/index,approval/index}.ts` (delete), unused exports in `packages/shared/src/purchase/**` (see N1) | `backend-endpoint` | H06, A08 | `bun run --cwd packages/shared gate`; `rg "purchase/discrepancy" packages` → no hit | – |
| T2 | be | service | `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts`, `internal/purchase-order.mapper.shared.ts`, `po/po.service.ts`, callers in `po/{receipt,amend,term-document,candidates}/`, `apps/api/src/test/purchase/` (imports only) | `backend-module`, `backend-testing` | A01, A04, A06, N1 | `bun run --cwd apps/api gate`; `bun test --serial --timeout 60000 src/test/purchase` same pass count as baseline | T1 |
| T3 | be | endpoint | `purchase/po/approval/approval.{schema,service,controller,route}.ts`, `po/payment-term/*`, `po/deleted-draft/*`, `po/po.route.ts`, `po/po.controller.ts` (moved handlers leave it), `apps/api/src/test/purchase/po/` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S02, H06 | Route tests for every moved path: 401, 403, success unchanged (see N2); `bun run --cwd apps/api gate` | T2 |
| T4 | be | service | `apps/api/src/lib/idempotency.ts`, `apps/api/src/test/lib/idempotency.test.ts`, `po/candidates/candidates.service.ts`, `po/receipt/receipt.service.ts` | `backend-module`, `backend-testing` | A08, S11, T08 | `idempotency.test.ts` fails first (replay → same result; changed payload → 409 one message, BR6); candidates and receipt replay tests pass | T3 |
| T5 | be | service | `po/receipt/receipt.service.ts`, `internal/purchase.coverage.shared.ts`, `po/amend/amend.utils.ts`, `po/candidates/candidates.service.ts`, `internal/purchase-order.shared.ts` | `backend-database`, `backend-testing` | A06, D03 | Receipt numbering, category filter, amend math tests pass unchanged; `rg "round2 =" apps/api/src/modules/application/purchase` → one definition | T4 |
| T6 | be | service | `po/receipt/receipt.service.ts` (legacy writer), `po/po.route.ts` (404 stubs), `po.service.ts` (`derivePurchaseOrderStatus`), `apps/api/src/test/purchase/receipt/receipt.fixtures.ts` and its users, `apps/api/src/test/arch/receipt-legacy-writer.arch.test.ts` | `backend-testing`, `backend-security-review` | S01, T02 | Fixtures seed received POs without the legacy writer (see N3); arch test now asserts the export is gone (fails first, AB3); QC incoming tests pass; full `src/test/purchase` + `src/test/qc` green | T5 |
| T7 | be | endpoint | `purchase/discrepancy/` (delete), `purchase/purchase.route.ts`, `apps/api/src/test/purchase/discrepancy/` (delete), `apps/api/src/test/qc/incoming/incoming.count.test.ts` (QC-06 assertion only) | `backend-endpoint`, `backend-testing` | H06 | Route test `GET /api/app/purchase/discrepancy` → 404 fails first (AC7); `bun run --cwd apps/api gate` | T6 |
| T8 | be | service | purchase `*.service.ts` messages, matching tests | `backend-endpoint`, `backend-testing` | BR7, E01 | Inventory first: list every `new *Error("…")` message in purchase services into the task commit message; translate each English one; tests asserting old text updated; `rg -n -e "not permitted" -e "Exchange rate" -e "Reversal " -e "Receipt item" -e "Candidate " apps/api/src/modules/application/purchase` → no hit; error `code` unchanged | T7 |
| T9 | fe | route | `apps/web/src/features/purchase/discrepancy/` (delete), `apps/web/src/app/(application)/purchase/{discrepancy,docs}/` (delete), `features/purchase/docs/` (delete), `app/(application)/purchase/po/{create.tsx,$slug/edit.tsx}` (delete), `features/purchase/po/components/po-edit.tsx`, `features/purchase/po/receipt/components/receipt-dialog.tsx` and its create hook/service functions only (`ReversalDialog` and reversal stay, BR1), `form/po-subform-drawer.tsx` (delete in T12), `apps/web/src/features/qc/incoming/use.incoming.ts` (one line), `apps/web/src/test/qc/qc.render.tsx` (mock line), `apps/web/src/test/purchase/`, `routeTree.gen.ts` | `frontend-route`, `frontend-testing` | FA01, FL1, L030 | `bun run --cwd apps/web gate`; `rg -e purchase/discrepancy -e purchase-guide -e receipt-dialog apps/web/src` → no hit; reversal UI test passes | T1 |
| T10 | fe | api-client | `features/purchase/po/po.queries.ts`, `use.po.ts` (split read/write/action per FA), `apps/web/src/test/purchase/po/` | `frontend-api-client`, `frontend-testing` | FQ03, FQ07, FD04 | Logic test fails first: infinite query uses `page`/`take` 25, `getNextPageParam` stops at `total`, `maxPages` 10 (AC4) | T9 |
| T11 | fe | route | `app/(application)/purchase/po/index.tsx`, redirect routes `purchase/{draft,po}/{fragrance,import,local}/index.tsx`, `components/{draft-route,lifecycle-route,index}.tsx`, `po-permissions.ts`, `components/layout/sidebar.config.ts` (Purchase block), `apps/web/src/test/purchase/po/` | `frontend-route`, `frontend-auth`, `frontend-ui`, `frontend-testing` | FD04, FA05, S05 | Route tests fail first: AC1 (tabs by key, 403 state), AC2 (redirect keeps params), AC3 (Draf tab + WO card, no "Per Item"); virtual rows render, and the visible "Muat lagi" button loads the next page, shows loading, and hides at the end of the list (AC4, FU04) | T10 |
| T12 | fe | ui | `components/po-detail.tsx` (+ split `po-detail-actions.tsx`), `form/po-subform-drawer.tsx` (delete), `form/po-editor-drawer.tsx` (section prop), `apps/web/src/test/purchase/po/` | `frontend-ui`, `frontend-forms`, `frontend-testing` | BR5, FU, DS-N01 | UI test fails first: AC5 per status table in ui.md; `visual: /purchase/po/$slug` | T11 |
| T13 | fe | ui | every Purchase `.tsx`/`*-print.ts` label, one status map in `features/purchase/po/po-status.ts`, `apps/web/src/test/purchase/` | `frontend-ui`, `frontend-testing` | AC6, DS-P01 | Status map test; `rg` for each "Old text" in ui.md#terms under `features/purchase` → no hit; `visual: /purchase/po`, print preview | T12 |
| T15 | integration | verify | whole branch after the tracks merge into `refactor/purchase-simplify` (no file owned) | `backend-verify`, `frontend-verify` | AC8 | `bun run --cwd apps/api test` (full serial); `bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui`; `bun run --cwd apps/web build`; `bun run --cwd packages/shared gate`; `bun run check:parity -- --strict`; `bun run check:security`; runs before the whole-branch CODE review (`orchestrator` O7), and again after the last review round that changed code (flow §2, L033; user decision 2026-10-27) | T14 |
| T14 | docs | docs | `docs/modules/purchase/simplify/`, `docs/prd/README.md`, Postman collection (remove discrepancy folder and stub items), `docs/testing/purchase-simplify-fe-uit.md`, `docs/App/purchase/Purchase_Module_V1.5_Adjustment_Plan.md` (one superseded cross-link line) | `module-documentation` | – | `bun run --cwd apps/api postman:validate`; statuses `implemented`; links resolve; after the tracks merge into `refactor/purchase-simplify`, before T15 and the whole-branch CODE review | T8, T13 |

Notes:
- N1: Delete a shared export only when `rg` finds no importer in `apps/` and `packages/` outside its own file and tests. Keep any export the web uses.
- N2: Mount the new sub-routers in `po.route.ts` before `/:slug`, so `/approvals` and `/deleted-drafts` keep resolving. Paths, keys, and codes stay byte-equal.
- N3: Tests that need a received PO seed it through QC incoming (`incoming.fixture.ts`) or direct Prisma rows. Never through a removed function. A test whose only subject is the legacy writer is deleted.
- N4: After T1, `apps/api` and `apps/web` typechecks fail on discrepancy imports in their own worktree until T7 (be) and T9 (fe). Each track runs only its own app checks; T15 runs both after the merge (`orchestrator` O7).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| integration | orchestrator (this session) | `refactor/purchase-simplify`, after the tracks merge into it (never `main`) | nothing; runs T15 only | everything |
| contract | claude:opus-5.5 (this session) | `refactor/purchase-simplify` | `packages/shared/src/purchase/` | `apps/` |
| be | claude:opus-5.5 (this session) | `refactor/purchase-simplify-be` | `apps/api/src/modules/application/purchase/`, `apps/api/src/lib/idempotency.ts`, `apps/api/src/test/purchase/`, `apps/api/src/test/lib/idempotency.test.ts`, `apps/api/src/test/arch/receipt-legacy-writer.arch.test.ts`, `apps/api/src/test/qc/incoming/{incoming.count.test.ts,incoming.fixture.ts,incoming.service.test.ts}` | `apps/web/`, `packages/`, `apps/api/src/modules/application/qc/` |
| fe | agy:gemini-pro | `refactor/purchase-simplify-fe` | `apps/web/src/features/purchase/`, `apps/web/src/app/(application)/purchase/`, `apps/web/src/test/purchase/`, `apps/web/src/routeTree.gen.ts`, `apps/web/src/components/layout/sidebar.config.ts` (Purchase block only), `apps/web/src/features/qc/incoming/use.incoming.ts` (discrepancy lines only), `apps/web/src/test/qc/qc.render.tsx` (discrepancy mock only) | `apps/api/`, `packages/` |
| docs | orchestrator (this session) | `refactor/purchase-simplify`, after the tracks merge into it (never `main`) | `docs/modules/purchase/`, `docs/prd/README.md`, Postman collection, `docs/testing/purchase-simplify-fe-uit.md`, `docs/App/purchase/` (one cross-link line), the ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: 1 = Full execution (user, 2026-10-27)
- Transport: `cli`
- Orchestrator: claude:opus-5.5 (this session)
- Doc author: claude:opus-5.5 (this session)
- Doc reviewer: codex:gpt-6-luna, effort medium
- Main executor (contract + be): claude:opus-5.5 (this session)
- Parallel executors: fe = agy:gemini-pro, worker allow-list flags only (no broader permission)
- Code reviewer: codex:gpt-6-luna, effort medium
- Review cap: 3
- Finish: stop before push
- GitHub tracking: no
- Team mode: solo
- Contract SHA: `PENDING`
- Fork SHA (track worktrees start here): `PENDING`
- Base commit: `PENDING`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING`

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| DESIGN r1 | – | codex:gpt-6-luna medium | 8d067869 | `codex exec -s read-only` | 0 | REVISE, 3 medium; `docs/reviews/2026-10-27-purchase-simplify-design-r1.md` |
| DESIGN r2 | – | codex:gpt-6-luna medium | c54133c1 | `codex exec -s read-only` | 0 | APPROVED; `docs/reviews/2026-10-27-purchase-simplify-design-r2.md` |
| PLAN r1 | – | codex:gpt-6-luna medium | 912246e1 | `codex exec -s read-only` | 0 | REVISE, 4 medium 1 low; `docs/reviews/2026-10-27-purchase-simplify-plan-r1.md` |
| PLAN r2 | – | codex:gpt-6-luna medium | 457b1d9f | `codex exec -s read-only` | 0 | REVISE, 1 medium (T14/T15 order); `docs/reviews/2026-10-27-purchase-simplify-plan-r2.md` |
| PLAN r3 | – | codex:gpt-6-luna medium | see r3 record | `codex exec -s read-only` | 0 | REVISE, 1 medium (T15 order); cap reached; user decided: T15 before and after CODE review; `docs/reviews/2026-10-27-purchase-simplify-plan-r3.md` |
