# Plan: Purchase Draft PO move panel

Date: 2026-12-31 · Branch: `feature/po-change-supplier-sheet` (flow §2.0, from `staging`) · Tier: Full
Modules: [purchase/draft-move-panel](../modules/purchase/draft-move-panel/README.md); base: [purchase/draft-flexibility](../modules/purchase/draft-flexibility/README.md) (PU2)

## Change brief

- What changes: one side panel "Ubah Supplier" replaces the pages "Ganti Supplier" and "Pisah Draft". One save moves lines, with a
  quantity per line, to a new or an existing draft of the kept or another supplier (BR4–BR13).
- What changes: a side panel "Gabung Draft" replaces its page. The PO table gets the row menu "Pilih aksi" (BR1–BR3, BR14, BR15).
- Why: [README → Problem and impact](../modules/purchase/draft-move-panel/README.md#problem-and-impact). Design:
  [ui.md](../modules/purchase/draft-move-panel/ui.md), [api.md](../modules/purchase/draft-move-panel/api.md),
  [flow.md](../modules/purchase/draft-move-panel/flow.md).
- Contract: additive. The supplier change request gains `lines[]`; the blocker enums gain two causes and two actions (T5).
- No migration. The inspected models are `PurchaseOrderItem`, `POWorkOrderAllocation`, `PurchaseOrderChange`, and `ItemSupplier`
  (`apps/api/prisma/schema.prisma`). Every value fits an existing column, and the enum changes are wire only.
- No new endpoint, permission key, queue, or dependency.
- Non-goals: README → Non-goals. The API keeps the split `kind = LINES`; its removal is a follow-up (api.md → Compatibility).
- Risk: the open branch `feature/po-draft-wa-item-list` changes the same list files. The branch that merges second resolves it (N6).

## Per position

Hand-off order: SA → ARC → BE → FE → ARC (records) → QA. One person holds every position. This session builds all tracks inline on
one branch, so `be` and `fe` run in sequence and no track PR exists.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Kujangga | T1–T3 | Ready stop passed; self-review in README `## Ready` | ARC (Kujangga) |
| ARC | Kujangga | T4–T7, T21, T22 | Start bundle approved, `self-review ARC` row, approval commit, contract lock commit with the `packages/shared` gate green. Records: module docs `implemented`, PRD row, `docs/DESIGN.md`, Postman | BE (Kujangga); after T22: QA (Kujangga) |
| BE | Kujangga | T8–T12 | `be` tasks in the ledger, affected tests and the API typecheck green, security evidence file, track CODE review closed | FE (Kujangga) |
| FE | Kujangga | T13–T20 | `fe` tasks in the ledger, web logic and UI tests and typecheck green, security evidence file, track CODE review closed | ARC (Kujangga) for records |
| QA | Kujangga | T23–T26 | QA report PASS, CODE branch review closed, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2. It is not a task.

## Tasks

An `AC` or `AB` id names the exact README row; that row is the test case. API tests: `bun run --cwd apps/api test ./src/test/<path>`.
Web `.test.ts` and `use.*.test.tsx` files run with `test:logic`; other `.test.tsx` files run with `test:ui`.
"PO web tests" means `bun run --cwd apps/web test:logic src/test/purchase/po` and `bun run --cwd apps/web test:ui src/test/purchase/po`.
API paths are under `apps/api/src/modules/application/purchase/po/`, web paths under `apps/web/src/features/purchase/po/`, unless a cell shows a full path.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/purchase/draft-move-panel/README.md`, `docs/modules/purchase/draft-move-panel/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-12-31 (done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from README `## Ready` | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | SA commits `bee3d3b64` and `a30ea6ec7`; next ARC (Kujangga). SA stops | T2 |
| T4 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, plan-checks greps, Coverage matrix complete | T3 |
| T5 | docs | ARC | approval | `docs/plans/2026-12-31-draft-move-panel.md`, `docs/prd/README.md`, `docs/modules/purchase/draft-move-panel/` (plan path placeholders) | `feature-plan` | – | After the start bundle: `bun scripts/base-branch.ts --fetch --require`; commit `docs(plan): draft-move-panel approved`; `bun run check:workflow` exits 0 | T4 |
| T6 | contract | ARC | shared contract | `packages/shared/src/purchase/po/supplier-change/supplier-change.schema.ts`, `packages/shared/src/purchase/po/supplier-change/supplier-change.schema.test.ts`, `packages/shared/src/purchase/po/po-action.schema.ts`, `packages/shared/src/purchase/po/po.schema.ts`, `packages/shared/src/purchase/po/po.schema.test.ts` | `backend-endpoint` | H01, H06, S22 | See N1. The exact code lists of `po.schema.test.ts` and the empty-note case of `supplier-change.schema.test.ts` change (L148). `cd packages/shared && bun test src/purchase/po` (fails first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` shows errors only in the N1 callers | T5 |
| T7 | contract | ARC | hand-off | `docs/prd/README.md` | none (hand-off) | – | PRD row `contract-locked`, Next BE, FE; contract SHA in Execution Context; next BE (Kujangga) | T6 |
| T8 | be | BE | service | `draft-action/draft-action.blockers.shared.ts`, `draft-action/draft-action.lines.shared.ts`, `draft-action/draft-action.divide.shared.ts` (new), `draft-action/draft-action.history.shared.ts`, `split/split.service.ts`, `apps/api/src/test/purchase/po/draft-action/`, `apps/api/src/test/purchase/po/split/split.service.test.ts` (the message only) | `backend-module`, `backend-testing` | A08, D09, E01 | See N2. Fails first: a part joins a twin line with its allocation pieces, a manual part joins, the history rows of an existing destination match flow.md → History rows (AC8 example), and the refusal text of `NOT_MIXED_PRIORITY`. `apps/api test` of `purchase/po/draft-action` `purchase/po/split`, and `purchase/po/draft-flexibility.cross-track.test.ts` (the split tests stay unchanged and green); `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | service | `supplier-change/supplier-change.plan.shared.ts` (new), `supplier-change/supplier-change.service.ts`, `draft-action/draft-action.divide.shared.ts`, `draft-action/draft-action.lines.shared.ts`, `split/split.service.ts` (shared helpers), `apps/api/src/test/purchase/po/supplier-change/{supplier-change.plan.test.ts,supplier-change.lines.fixture.ts}` (new) | `backend-module`, `backend-testing` | S10, D09, BR4–BR13 | See N3. Preview with `lines[]`, fails first: AC4 totals, AC5 cause, AC7 without a link, AC8, AC9 `blocked_cause`, AC10, AC11, AC12, AC13, AC15. The existing supplier change tests stay green; API typecheck | T8 |
| T10 | be | BE | service | `supplier-change/supplier-change.service.ts`, `supplier-change/supplier-change.plan.shared.ts`, `draft-action/draft-action.create.shared.ts` (new), `draft-action/draft-action.history.shared.ts`, `split/split.service.ts` (uses the new file), `supplier-change/supplier-change.controller.ts`, `apps/api/src/test/purchase/po/supplier-change/supplier-change.lines.test.ts` (new), `apps/api/src/test/purchase/po/supplier-change/supplier-change.races.test.ts` | `backend-module`, `backend-database`, `backend-testing` | D12, D14, S11, D09 | See N4. Write, fails first: AC4, AC7, AC8, AC10, AC11, AC12, AC15, AB1, AB5, AB6, AB7; the history types and unit events of flow.md; a preview equals its write; a full-quantity `lines[]` request equals the PU2 whole-draft change; API typecheck | T9 |
| T11 | be | BE | endpoint tests | `apps/api/src/test/purchase/po/supplier-change/supplier-change.routes.test.ts` | `backend-endpoint`, `backend-testing` | S01, S05, H02, T08 | Fails first where behavior is new: 401, 403, AC5, AC6, AC14, AB2, AB3, AB4, both `lines` and `line_slugs`, unit precision at `lines.0.quantity`, activity log text for a kept supplier, response parsed with `ResponseSupplierChangeSchema` | T10 |
| T12 | be | BE | self-review | `docs/reviews/2026-12-31-draft-move-panel-be-security.md` | `backend-security-review` | – | `apps/api test` of `purchase/po`, API typecheck, `check:conventions`, and `check:arch` green; ledger row `self-review BE`; track CODE review closed; next FE (Kujangga) | T11 |
| T13 | fe | FE | ui (lock callers, texts) | `po-blocker-text.ts`, `draft-action/blocker-rows.ts`, `apps/web/src/test/purchase/po/po-blocker-text.test.ts`, `apps/web/src/test/purchase/po/draft-action/` | `frontend-ui`, `frontend-testing` | FT02, DS-W | Fails first: the two causes, the MOQ row with item, quantity, MOQ, and unit, `CHANGE_SUPPLIER` "Ubah Supplier", `USE_LINE_SPLIT` "Gunakan Ubah Supplier"; web typecheck green | T12 |
| T14 | fe | FE | api-client, form schema | `supplier-change/supplier-change-form.schema.ts`, `supplier-change/use.supplier-change.ts`, `supplier-change/supplier-change.queries.ts`, `supplier-change/supplier-change.service.ts`, `apps/web/src/test/purchase/po/supplier-change/` (logic files) | `frontend-api-client`, `frontend-forms`, `frontend-testing` | FA02, FF02, FQ08, FS10 | Fails first: the converter sends `lines[]`, `target` only for a move, `note` required only with another supplier; quantity bounds; one key per open. `test:logic src/test/purchase/po` | T13 |
| T15 | fe | FE | ui | `supplier-change/components/` (panel `move-panel.tsx` new; form body and sections changed; page removed), `draft-action/components/draft-action-panel.tsx` (new), `draft-action/components/draft-action-footer.tsx` (shared strip and reason), `supplier-change/supplier-change-form.schema.ts` (types), `supplier-change/draft-row-label.ts` (new), `supplier-change/supplier-change-search.ts` (removed), `apps/web/src/app/(application)/purchase/po/$slug/supplier.tsx` (redirect), `apps/web/src/test/purchase/po/{routes.test.ts,draft-action-search.test.ts}`, `apps/web/src/test/purchase/po/supplier-change/move-panel.test.tsx` (new, replaces `supplier-change-page.test.tsx`) | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | DS-O05, DS-M07, DS-B01, FS12, FQ03 | See N5. Fails first: AC4, AC7, AC9, AC10, AC11, AC12, AC13, AC14, AC19, the empty supplier list, 409, 422, a lost answer, focus return; every rule of the removed page test has a new test (Coverage → Removed tests); visual: panel at 1440 px and 390 px (taken in the T18 browser run) | T14 |
| T16 | fe | FE | ui | `merge/components/` (panel `merge-panel.tsx` new, page removed), `draft-action/components/draft-action-panel.tsx` (header text), `apps/web/src/app/(application)/purchase/po/merge/index.tsx` (redirect), `apps/web/src/test/purchase/po/routes.test.ts`, `apps/web/src/test/purchase/po/merge/merge-panel.test.tsx` (new, replaces `merge-page.test.tsx`), `apps/web/src/test/purchase/po/merge/merge-confirm-dialog.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | DS-M03, DS-L05, DS-O05 | Fails first: AC16, AC17, "Buang perubahan?", confirm dialog over the panel, a removed opener opens the main draft; visual: panel at 1440 px and 390 px (taken in the T18 browser run) | T15 |
| T17 | fe | FE | ui | `components/po-list-table.tsx`, `components/po-list-card.tsx`, `components/po-list-header.tsx`, `components/po-list-detail-link.tsx`, `components/po-infinite-lists.tsx`, `components/po-row-actions.tsx` (new), `components/po-action-panels.tsx` (new), `merge/merge-limits.ts` (new), `merge/merge-search.ts` (removed), `merge/components/` (imports), `apps/web/src/test/purchase/po/draft-action-search.test.ts`, `apps/web/src/test/purchase/po/components/po-row-actions.test.tsx` (new), and the list tests beside it (`po-list-page`, `po-list-table`, `po-list-columns`, `po-list`, `po-card-selection`, `po-infinite-lists*`) | `frontend-ui`, `frontend-auth`, `frontend-testing` | DS-G04, FS01 | Fails first: AC1, AC2, AC3, AC16, AC17 on the table and on the card; the column header per tab; PO web tests | T16 |
| T18 | fe | FE | ui | `components/po-detail-actions.tsx`, `components/po-detail-items.tsx`, `components/po-blocker-strip.tsx`, `components/po-draft-requirements.tsx`, `components/po-detail.tsx`, `components/po-detail-page.tsx`, `components/use-panel-menu.ts` (new, shared with `components/po-row-actions.tsx`), `components/po-action-panels.tsx`, `apps/web/src/test/purchase/po/components/` (`po-actions`, `po-detail-items`, `po-detail-blocker-links`, `po-row-actions`, `po-detail-page-panels` (new) tests) | `frontend-ui`, `frontend-auth`, `frontend-testing` | DS-B02, FS01 | Fails first: AC18, the item row opens the panel with that line only, the blocker strip opens the panel, `PENDING_APPROVAL` keeps its disabled reason; PO web tests | T17 |
| T19 | fe | FE | route, cleanup | `apps/web/src/app/(application)/purchase/po/$slug/split.tsx`, `split/` (LINES form parts and `split-line-table.tsx` removed), `draft-action/components/draft-action-frame.tsx`, `apps/web/src/routeTree.gen.ts`, `apps/web/src/test/purchase/po/{routes.test.ts,draft-action-search.test.ts,split/}` | `frontend-route`, `frontend-testing` | FL1, FU01 | Fails first: each old address redirects (ASSUMPTION-4) with and without its old search; "Pisah Priority" works; PO web tests; `rg -n -e SplitLineTable -e SupplierChangePage -e MergePage apps/web/src` exits 1 and `rg -n -e SplitPage apps/web/src` exits 0; `bun run --cwd apps/web build` | T18 |
| T20 | fe | FE | self-review | `docs/reviews/2026-12-31-draft-move-panel-fe-security.md` | `frontend-security-review` | – | PO web tests, web typecheck, `check:conventions`, `check:arch` green; every `ui.md` Elements row and matrix cell checked against the component; ledger row `self-review FE`; track CODE review closed; next ARC (Kujangga) | T19 |
| T21 | docs | ARC | docs | `docs/modules/purchase/draft-move-panel/`, `docs/modules/purchase/draft-flexibility/{README,ui,api,flow}.md`, `docs/modules/README.md`, `docs/DESIGN.md` (Known Deviations, DS-F04), `docs/product-context.md` (rows "Pisah Priority" and the new panel term), `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Status `implemented`; PRD row `qa`, Next QA; `bun run --cwd apps/api postman:validate`; `bun run check:workflow`; committed before the CODE branch review | T20 |
| T22 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA (Kujangga). ARC stops | T21 |
| T23 | qa | QA | black box | `docs/qa/2026-12-31-purchase-draft-move-panel.md` | `frontend-testing`, `backend-testing` | – | One BB case or more per AC1–AC19 and AB1–AB7, with negative, boundary, and permission cases, in the running web app; every row PASS | T22 |
| T24 | qa | QA | white box | `docs/qa/2026-12-31-purchase-draft-move-panel.md` | `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR15 with `path:line` and its exact test title; security evidence PASS; CODE branch review closed | T22 |
| T25 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA` | T23, T24 |
| T26 | qa | QA | hand-off | `docs/qa/2026-12-31-purchase-draft-move-panel.md` | none (hand-off) | – | QA sign-off; then `branch-finish`, push, draft PR into `staging`, CI check; end stop to the user | T25 |

Notes:

- N1 (T6). `lines` is a new optional key on the unrefined preview base, so the form can extend it (L397). A new
  `PoActionOptionalNoteSchema` accepts `""` for this request only; `PoActionNoteSchema` stays for the web form (T14). The
  type errors are the exhaustive web records `PO_BLOCKER_CAUSE_TEXT` and `PO_BLOCKER_ACTION_TEXT` (confirmed at T6). T13 fixes them. T6 confirms the list with a typecheck (L566). `apps/api` must stay green.
- N2 (T8). Move `assertUnitPrecision`, the source derivation of a planned draft, and the divided-item refusal from
  `split.service.ts` to the new shared file. Both features then use one rule. The new writer takes the plans of `planDivide` and
  `planJoin` and writes in batches (D09). It never inserts a line beside its twin (flow.md → Writes of one line).
- N3 (T9). The plan is pure: it takes the loaded lines, links, target, and request, and returns segments, prices, causes, and
  warnings. The preview and the write call the same function. MOQ reads `min_buy` in the existing link read, so no query is added.
- N4 (T10). Lock order and key row do not change. A `lines[]` request picks its path after the locks, from the locked quantities, not
  before them. A PU2 request keeps its path and its stale check. The held-lock and parallel tests of AB5 and AB6 use the
  `lines[]` form. The request hash covers `lines[]`.
- N5 (T15). `draft-action-panel.tsx` is the shared `Sheet` frame of both panels: header, states, guard, and footer. The guard hook sits
  in a child that unmounts with the panel (L511). A success calls `allowLeave()` first, closes the panel, and refreshes only the
  reads that stay mounted (L547). The outcome layer and its key do not change.
- N6. Before T26, merge `origin/staging`. When `feature/po-draft-wa-item-list` is there, keep both changes in the list files and rerun
  the PO web tests.

## Coverage matrix

| Rule | API or contract test | Web test |
|---|---|---|
| BR1, AC1 | – | T17 |
| BR2, AC2 | – | T17 |
| BR3, AC3, AC19 | – | T15, T17 |
| BR4, AC4, AC5, AC6 | T6, T9, T10, T11 | T14, T15 |
| BR5, BR10, AC7 | T9, T10 | T15 |
| BR6, AC8, AC9 | T9, T10 | T15 |
| BR7, AC10 | T9, T10 | T15 |
| BR8, AC11 | T9, T10 | T15 |
| BR9, AC12, AC13 | T9, T10 | T13, T15 |
| BR11, AC14 | T6, T11 | T14, T15 |
| BR12, AB1 | T8, T10 | – |
| BR13, AC15 | T8, T9, T10 | T15 |
| BR14, AC16, AC17 | existing merge tests | T16, T17 |
| BR15, AC18 | – | T18 |
| AB2, AB3, AB4 | T6, T11 | – |
| AB5, AB6, AB7 | T10 | T14 (one key per open) |

Removed tests. T15 lists each case of `supplier-change-page.test.tsx`, T16 each case of `merge-page.test.tsx`, and T19 each `kind=lines`
case of `split-page.test.tsx`. The ledger names the new test of each rule, or the reason that the rule ended (L234).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC (this session) | `<branch>` | the T6 files in `packages/shared/src/purchase/po/` | `apps/` |
| be | BE (this session) | `<branch>`, after T7 | `apps/api/src/modules/application/purchase/po/{draft-action,split,supplier-change}/`, `apps/api/src/test/purchase/po/{draft-action,split,supplier-change}/`, `docs/reviews/2026-12-31-draft-move-panel-be-security.md` | `apps/web/`, `packages/` |
| fe | FE (this session) | `<branch>`, after T12 | `apps/web/src/features/purchase/po/`, `apps/web/src/app/(application)/purchase/po/`, `apps/web/src/test/purchase/po/`, `apps/web/src/routeTree.gen.ts`, `docs/reviews/2026-12-31-draft-move-panel-fe-security.md` | `apps/api/`, `packages/` |
| docs | ARC (this session) | `<branch>` | the T5, T7, and T21 files | `apps/*/src/`, `packages/` |
| qa | QA (this session) | `<branch>`, after T22 | `docs/qa/2026-12-31-purchase-draft-move-panel.md`, review records in `docs/reviews/` | `apps/`, `packages/` |

## Execution Context

- Execution mode: 1 = Full execution (user, start bundle 2026-12-31: design, plan, and BR7 approved)
- Transport: inline
- Orchestrator: none
- Doc author: claude:claude-opus-5-6 (this session)
- Doc reviewer: codex:gpt-6-luna effort high (`codex exec -s read-only`)
- Main executor (contract): claude:claude-opus-5-6 (this session; user 2026-12-31 "Inline")
- Parallel executors: `be = claude:claude-opus-5-6 (this session); fe = claude:claude-opus-5-6 (this session)`; they run in sequence
- Per-position fields: `SA executor = this session; Contract executor = this session; be run shape = inline; fe run shape = inline; Code reviewer (branch) = codex:gpt-6-luna high; QA final reviewer = codex:gpt-6-luna high`
- Code reviewer: codex:gpt-6-luna effort high
- Review cap: 2
- Finish: push + draft PR into `staging` + CI check
- GitHub tracking: no
- Team mode: team
- Positions: `SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga`
- QA report: `docs/qa/2026-12-31-purchase-draft-move-panel.md`
- Contract SHA: `243b6b07d`
- Fork SHA (track worktrees start here): n/a (one branch, inline)
- Base commit: `5b21393e5` (contains `origin/staging` `252141ed2`)
- Environment per track: one slot for all tracks: `flamboyan_movepanel_dev`, `flamboyan_movepanel_test` on localhost:5432; own Redis on port 6490 (6380 serves another session), dev `REDIS_DB` 15, test `REDIS_DB` 11; API port 3290, Vite port 3291

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-6 | `bee3d3b64` → `a30ea6ec7` | `feature-design` step 6 part A | – | Every BR has an AC, every AC names its screen or `-`, every matrix cell is filled; copied from README `## Ready` |
| DESIGN review | – | codex:gpt-6-luna | `a30ea6ec7` → `e62ce7e96` | `codex exec -s read-only` | 0 | r1 REVISE (1 medium), r2 REVISE (1 medium), r3 fix-only APPROVED |
| PLAN review | – | codex:gpt-6-luna | `e62ce7e96` | `codex exec -s read-only`, two slices | 0 | r1 APPROVED; the frontend slice read few source files (record in the review file) |
| self-review ARC | T4 | claude:claude-opus-5-6 | `e62ce7e96` | plan checklist, `references/plan-checks.md` | – | Every task has Owner, skill, rules, and Verification; every BR, AC, and AB is in the matrix; every changed endpoint has a panel as consumer; no file has two tracks |
| start bundle | – | user | `850f8c7e4` → `5b21393e5` | `bun scripts/base-branch.ts --fetch --require`; `git merge origin/staging` | 0 | Approved with mode 1. Staging moved (PR #1240), merged without conflict; no new ADR |
| baseline | – | claude:claude-opus-5-6 | `64189fe09` | API PO action folders, web PO logic and UI, shared PO, turbo typecheck | 0 | 201, 1423, 1564, and 488 pass; typecheck green |
| T6 contract | T6 | claude:claude-opus-5-6 | `64189fe09` → `243b6b07d` | `bun test src/purchase/po`; shared gate; `check:parity`; turbo typecheck | 0, 0, 0, 1 | RED 7 fail → GREEN 493 pass; gate 3640 pass; API typecheck green; web errors only in the two N1 records. no lesson |
| hand-off ARC | T7 | claude:claude-opus-5-6 | `243b6b07d` | – | – | Contract SHA `243b6b07d`; next BE (Kujangga, same holder; Full execution approved) |
| T8 shared seams | T8 | claude:claude-opus-5-6 | `0555a61f4` → this commit | API tests of `draft-action`, `split`, and the cross-track file; API typecheck; `check:conventions` | 0, 0, 0 | RED 5 fail (missing exports, old message) → GREEN 143 pass. The refusal text is asserted in `split.service.test.ts`, so that file joined `Files`. no lesson |
| T9 plan and preview | T9 | claude:claude-opus-5-6 | `f4301bec3` → this commit | API tests of `supplier-change`, `split`, `draft-action`; API typecheck | 0, 0 | RED 14 fail → GREEN 221 pass. The pure planning moved from the service to `supplier-change.plan.shared.ts`; PU2 tests unchanged and green. no lesson |
| T10 write | T10 | claude:claude-opus-5-6 | `6332bbf87` → its commit | API tests of `purchase/po`; API typecheck | 0, 0 | RED 18 fail → GREEN. `createDrafts` of the split moved to a shared file. The one-active-PO rule now reads the date of the destination draft. no lesson |
| T11 routes | T11 | claude:claude-opus-5-6 | T10 → its commit | API tests of `purchase/po`; API typecheck | 0, 0 | RED: AB4 answered 403 on the write (lock step), the preview 404 → fixed in the service. GREEN 2385 pass in `purchase/po`. no lesson |
| security be | T12 | claude:claude-opus-5-6 | `3b987bc8b` | `check:security` on the merge base | 0 | PASS (39 files, 1 scope). F1 (S05, AB4) fixed in T10/T11. `docs/reviews/2026-12-31-draft-move-panel-be-security.md` |
| self-review BE | T12 | claude:claude-opus-5-6 | `3b987bc8b` | API tests of `purchase/po`; API typecheck; `check:conventions`; `check:arch` | 0, 0, 0, 0 | 2385 pass; 1 warning that predates the change; arch 130 pass |
| review be | T12 | codex:gpt-6-luna | `c2e7c12d7` | `codex exec -s read-only`, two slices | 0 | r1 APPROVED, 0 findings. `docs/reviews/2026-12-31-draft-move-panel-be-code-r1.md` |
| hand-off BE | T12 | claude:claude-opus-5-6 | `c2e7c12d7` | – | – | Track be closed; next FE (Kujangga, same holder; Full execution approved) |
| T13 texts | T13 | claude:claude-opus-5-6 | `43e2851be` → its commit | web tests `po-blocker-text`, `draft-action`; web typecheck | 0, 0 | RED 8 fail → GREEN 127 pass; typecheck green (N1 closed). `po-detail-blocker-links.test.tsx` keeps the old action text until T18. no lesson |
| T14 form and hooks | T14 | claude:claude-opus-5-6 | `981ebf331` → its commit | `test:logic src/test/purchase/po` | 0 | RED (missing exports) → GREEN 1446 pass, 6 skipped. The old page still uses the old schema, so the web typecheck is red until T15. no lesson |
| T15 panel Ubah Supplier | T15 | claude:claude-opus-5-6 | `296f2fcd2` → its commit | web tests of `supplier-change`, `routes.test.ts`, `draft-action-search.test.ts`; web typecheck | 0, 0 | 142 pass; typecheck green. The panel test came after the component, so no RED run exists. Six defects put into the code on purpose made 10 of its 37 tests fail, and the code went back. The route redirect moved from T19 to T15, because the route imported the removed page. Visual check: open until the T18 browser run. Removed tests: see the list below. no lesson |
| T16 panel Gabung Draft | T16 | claude:claude-opus-5-6 | `d33bb7e11` → its commit | web tests of `merge` and `routes.test.ts`; web typecheck | 0, 0 | 114 pass; typecheck green. RED: the test file failed on the missing panel. Of five defects put into the code on purpose, four made tests fail. The fifth showed a redundant branch in "Keluarkan", now removed. Every case of `merge-page.test.tsx` moved to `merge-panel.test.tsx`. The four cases about the URL now check the panel selection and the preview input. "success opens the detail" ended (U12); the new case checks the close, `onMerged`, and the toast. "Batal leaves to the detail" ended; the new case checks the close and the focus. The route redirect moved from T19 to T16. Visual check: open until the T18 browser run. no lesson |
| T17 list menu and panels | T17 | claude:claude-opus-5-6 | `bccc198b3` → its commit | web tests of `purchase/po`; web typecheck | 1, 0 | 3044 pass, 2 fail. Both failures are the old text "Ganti Supplier" in `po-detail-blocker-links.test.tsx`, open since T13; T18 closes them. The menu test came after the code; five defects put into the code on purpose made its tests fail, and the code went back. The URL search of the merge page ended with the page, so its seven cases in `draft-action-search.test.ts` ended too. no lesson |
| T18 PO detail | T18 | claude:claude-opus-5-6 | `f87008aeb` → its commit | web tests of `purchase/po`; web typecheck | 0, 0 | 3051 pass, 6 skipped. The page holds the panels beside its content, so a failed read keeps an open panel. The row menu also hides "Ubah Supplier" on a draft without lines (BR2). The tests came after the code; five of six defects put into the code on purpose made them fail, and the code went back. The sixth (the panel closes on a failed read) passed, because the test asked a removed element; T19 fixes that test, and the defect now fails it. L702 |
| T19 old split page | T19 | claude:claude-opus-5-6 | `dad1f1cda` → its commit | web tests of `purchase/po`; the changed files again; web typecheck; the two `rg` checks; web build | 1, 0, 0, 1 and 0, 0 | 3022 pass, 1 fail; after the fix of that test 79 pass in the changed files. The failing test clicked "Batal" before the async form validation ended. `routeTree.gen.ts` does not change. `components/draft-action-frame.tsx` loses the branch without a draft, which only the merge page used. L702 |
| visual T15–T19 | T15–T19 | claude:claude-opus-5-6 | `8f250165e` → its commit | Chromium 1259 at 1440 px and 390 px on own ports and database (`.design-board/qa/draft-move-panel/`); web tests of `purchase/po`; web typecheck | 0, 0, 0 | API cases 16 of 16 and browser cases 25 of 25 after fixes of the harness. One defect found: after "Simpan", a lost answer or a stale version showed at the top of the scrolled panel, out of view. The answer of a save now shows above the footer buttons of both panels. RED: 3 tests failed first; then 3023 pass, 6 skipped. L553 covers it |
| merge staging | – | claude:claude-opus-5-6 | `2b5bfb08f` → `7d702bcf1` | web tests of `purchase`; web typecheck; `lessons.ts check` | 0, 0, 0 | 4310 pass, 6 skipped. One conflict in `docs/lessons/README.md`: staging also has an L699, so the lesson of this branch is now L702 |
| security fe | T20 | claude:claude-opus-5-6 | `4fbbdc674` | `frontend-security-review`; `check:security` on the merge base | 0 | 0 findings. `docs/reviews/2026-12-31-draft-move-panel-fe-security.md` |
| self-review FE | T20 | claude:claude-opus-5-6 | `4fbbdc674` | web tests of `purchase`; web typecheck; `check:conventions`; `check:arch` | 0, 0, 0, 0 | 3 warnings that predate the change; arch 13 pass. Every Elements row and permission matrix cell of `ui.md` was checked on the running app with three accounts (write, read only, LOCAL write only) |
| review fe r1 | T20 | codex:gpt-6-luna | `d401e3b76` | `codex exec -s read-only`, 6 slices | 0 | REVISE, 1 medium (F1, BR4). The first tries were BLOCKED because the reviewer did not finish its reads; L703. `docs/reviews/2026-12-31-draft-move-panel-fe-code-r1.md` |
| fix F1 | T20 | claude:claude-opus-5-6 | `9af769c6e` | `supplier-change-form.schema.test.ts` RED then green; web tests of `purchase/po`; web typecheck | 0, 0, 0 | 3047 pass, 6 skipped. L704 |
| review fe r2 | T20 | codex:gpt-6-luna | `9af769c6e` | `codex exec -s read-only`, fix-only | 0 | APPROVED, 0 findings. `docs/reviews/2026-12-31-draft-move-panel-fe-code-r2.md` |
| hand-off FE | T20 | claude:claude-opus-5-6 | `9af769c6e` | – | – | Track fe closed; next ARC (Kujangga, same holder; Full execution approved) |
| docs | T21 | claude:claude-opus-5-6 | this commit | `postman:validate`; `check:workflow` | 0, 0 | Module docs `implemented`, PRD row `qa` with Next QA, DS-F04 deviation row, vocabulary row "Ubah Supplier", Postman body with `lines[]` |
| hand-off ARC | T22 | claude:claude-opus-5-6 | this commit | – | – | Records done; next QA (Kujangga, same holder) |
| black box | T23 | claude:claude-opus-5-6 | `9af769c6e` | `sh run.sh` in `.design-board/qa/draft-move-panel/` | 0 | 41 of 41 cases PASS (16 API, 25 browser at 1440 px and 390 px). `docs/qa/2026-12-31-purchase-draft-move-panel.md` |
| white box | T24 | claude:claude-opus-5-6 | `9af769c6e` | the exact test titles were read from the files | 0 | 16 rows for BR1–BR15 and the lost answer |
| review branch r1 | T24 | codex:gpt-6-luna | `250ade5f7` | `codex exec -s read-only`, two slices | 0 | x1 APPROVED; x2 REVISE, 1 medium (a status word in `docs/modules/README.md`), fixed. `docs/reviews/2026-12-31-draft-move-panel-code-branch-r1.md` |
| review branch r2 | T24 | codex:gpt-6-luna | `190366022` | `codex exec -s read-only`, fix-only | 0 | APPROVED, 1 low, fixed. `docs/reviews/2026-12-31-draft-move-panel-code-branch-r2.md` |
| self-review QA | T25 | claude:claude-opus-5-6 | `190366022` | the checklist of `docs/qa/README.md` | – | Every AC, AB, and BR has a row; synthetic data only. The sign-off of the QA holder is open until the end stop |
| verify | T26 | claude:claude-opus-5-6 | `8662d4f12` | `backend-verify`; web `check`; `test:logic`; `test:ui` of `src/test/purchase` only; web `build`; `verify-greps` | 0 | API 15524 pass, shared 3642 pass, web logic 8293 pass, web UI of purchase 2360 pass. The user stopped the full `test:ui` run (2026-12-31: test only the affected parts); CI runs it |
| hand-off QA | T26 | claude:claude-opus-5-6 | `f672ebced` | CI of PR #1245 | 0 | CI green on `f672ebced`. QA sign-off by Kujangga, Q4 accepted, and merge approved by the user (2026-12-31). "this commit" in the T21 and T22 rows is `250ade5f7` |
| merge staging 2 | – | claude:claude-opus-5-6 | `9a881bb0f` → `6de26619f` | web `check`; web tests of `src/test/purchase` (logic, UI); web `build`; `verify-greps`; `lessons.ts check` | 0 | PR #1246 (column "Batas Ordered") conflicted in the PO list card and table; both changes stay. 1950 logic pass, 6 skipped; 2369 UI pass. Own lesson L702 is now L705; older rows name it L702 |
| review CODE merge r1 | – | codex:gpt-6-luna high | `6de26619f` | `codex exec -s read-only`, fix-only | 0 | APPROVED, no findings. `docs/reviews/2026-12-31-draft-move-panel-code-merge-r1.md` |

Removed tests of T15 (`supplier-change-page.test.tsx` → `move-panel.test.tsx`):

| Removed case | New test, or why the rule ended |
|---|---|
| Section order, whole draft (AC1) | "AC11: every full line to another supplier hides Tujuan…". The request now sends `lines[]`, not `line_slugs: null` |
| IDR draft to a USD supplier | "a whole IDR draft moving to a USD supplier…" |
| Option text (BR3) | "an option shows the name, category, currency, the support count, and the preferred item" |
| Part of the lines (BR2) | "a smaller quantity of one line turns the change into a move and shows Tujuan" and the text in "without a draft of the supplier…" |
| No linked supplier | "AC7: the current supplier is the first option…". The picker stays usable (BR5) |
| Empty note (AC30) | "AC14: another supplier without a note…" |
| Server 400 on the note | the same title |
| Tujuan with a blocked draft (AC5, AC38) | "AC9: a blocked draft shows disabled with its cause" |
| EXISTING with its version (AC5) | "AC8: a chosen draft sends EXISTING…". Success no longer opens the draft (U12) |
| Default target | "AC4: 3,000 of 7,000 to another supplier…" sends `NEW` |
| Blocker disables (AC2) | "PU2 AC2: a supplier without a link…" |
| Details keys row | "a row with the details keys…" |
| Inactive supplier (AC7) | "a 422 PO_ACTION_BLOCKED after the send…" uses `SUPPLIER_INACTIVE` |
| Warning keeps the action (AC3) | "AC12, AC13: the MOQ warning…" |
| 422 after the send | the same title |
| Draft in approval (AC8) | "PU2 AC8: a PO in approval…" |
| Category change (AC9) | "a whole IDR draft moving to a USD supplier…" |
| 403 category (AC9) | "PU2 BR6: a 403 names the category…" |
| Stale version | "a stale version offers Muat Ulang…" |
| Lost answer, Kirim Ulang | "the strip shows, and Kirim Ulang sends the same key and body" |
| Batal without a change | "an unchanged panel closes at once…" |
| Batal after an input | "AC19: a changed quantity asks Buang perubahan? first…" |
| Batal while the answer is lost | "Batal and Esc ask before the key is dropped" |

Removed tests of T19 (`split/split-page.test.tsx`, `split/split-form.schema.test.ts`, `draft-action-search.test.ts`):

| Removed case | New test, or why the rule ended |
|---|---|
| `balanceLine`, `removePart`, `sentCellPath`, `sentKeepPath`, `buildSplitFormDefaults` (PU2 AC16 to AC18) | The table of parts ended with the page "Pisah Draft" (BR15). The quantity per line is tested in `move-panel.test.tsx` and `supplier-change-form.schema.test.ts` |
| Precision, negative quantity, 10 parts | The same. One save has one destination (BR4) |
| `kind=LINES` request and preview | The panel sends the move request. The API tests of the split stay |
| Page: table, "Tambah Bagian", cell errors of a 400 | The same as the first row |
| Page: a blocker of the preview disables "Pisahkan" | "a draft that is not Mixed Priority shows the cause of the preview and cannot be split" |
| Page: the success path of AC16 | "AC21: read-only result…" now also checks the toast and the navigation |
| `kind` defaults to `lines` | "keeps `kind=priority` and drops every other value"; the route test checks the redirect |
