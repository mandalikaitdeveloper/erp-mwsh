# Plan: item slice S9b — Forecast Discontinue on items

Date: 2026-12-16 · Branch: `feature/item-s9-prodev` (flow §2.0) · Tier: Full
Modules: [discontinue items](../modules/forecast/discontinue-items/README.md) ([ui](../modules/forecast/discontinue-items/ui.md),
[api](../modules/forecast/discontinue-items/api.md), [data](../modules/forecast/discontinue-items/data.md),
[flow](../modules/forecast/discontinue-items/flow.md)), [ADR 0029](../architecture/0029-item-key-on-legacy-tables.md)

Order: plan 2 of 2 on one branch, beside [S9a](2026-12-16-item-s9a-prodev.md). This plan has no contract task: the
migration and the `@erp/shared/forecast/discontinue` contract are in S9a T4, and both plans' tracks start from its
contract SHA. Shared backend readers of this slice live in S9a: the DISCONTINUE part of the sign-off content (S9a T11),
the PO Candidate gates (S9a T14), `HAS_FORECAST_SQL` (S9a T12), and `approveItemWorkOrder` (S9a T13). The records
(S9a T22, T23) and the joint QA report (S9a T25–T28) cover this plan too.

## Change brief

Forecast Discontinue plans the use-up of `DISCONTINUE` FG items with an item recipe (README → Purpose). The FG view,
the anchors, the loss and material views, the Work Order save, the notes, the sign-off, the CSV, and the print read
items (BR1–BR14). The formula keeps the recipe line `use_size_calc` × FG size and converts each line to the component
stock unit by the item unit conversion; the anchor group factor leaves (BR3, ID1). Stock is the live GOOD total of
every Warehouse with QC (BR6, ID2), Open PO is the item Open PO (ID3), and the price is the item preferred supplier
price (BR7, ID4). Discontinue Work Orders are item rows with source DISCONTINUE (BR9). `lockFinalizedItemPeriods` moves
into `forecast/rm/internal/rm-work-order.shared.ts` (flow.md; S9a N11). Notes become editable with history (BR12).
Design: DESIGN review closed APPROVED at `f2666bf93` ([r1](../reviews/2026-12-16-item-s9-design-r1.md),
[r2](../reviews/2026-12-16-item-s9-design-r2.md), [r3](../reviews/2026-12-16-item-s9-design-r3.md)). Non-goals: README →
Non-goals (no period guard on the anchor save; old FG and RM tables untouched). AC4 was removed in design r1.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records, in S9a) → QA (in S9a). One holder holds every position
(mikaeladityan.99@gmail.com, GitHub `mikaeladityan`).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | mikaeladityan.99@gmail.com | T1–T3 | Ready stop passed (`6a5d0e105`); SA hand-off note in README `## Ready` (`440dd5590`) | ARC |
| ARC | mikaeladityan.99@gmail.com | T4, T5 | `self-review ARC` row; hand-off after S9a T6 (the contract SHA of both plans) | BE (T6), FE (T11) |
| BE | mikaeladityan.99@gmail.com | T6–T10 | `be-discontinue` tasks in the ledger, affected tests and API type check green, security evidence, track merged into the branch | ARC (S9a T22) |
| FE | mikaeladityan.99@gmail.com | T11–T14 | `fe-discontinue` tasks in the ledger, affected tests and web type check green, security evidence, track merged into the branch | ARC (S9a T22) |
| QA | mikaeladityan.99@gmail.com | S9a T25–T28 | Joint QA report PASS | User (end stop) |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/forecast/discontinue-items/README.md` (BR1–BR14, AC1–AC17, AB1–AB4), `docs/modules/forecast/discontinue-items/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-12-16 (`6a5d0e105`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note (README `## Ready`, `440dd5590`) | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | SA hand-off note at `440dd5590`; next ARC. SA stops | T2 |
| T4 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, `references/plan-checks.md` greps (S9a N4), no path shared with an S9a track row, every endpoint of `api.md` has a consumer in `ui.md` | T3 |
| T5 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off after S9a T6: the contract SHA (Fork SHA), the S9a N3 callers of this slice (`forecast/discontinue/**` in `apps/api` and `apps/web`, their tests), next BE (T6) and FE (T11). ARC stops until T10 and T14. Cross-plan: waits for S9a T6 (S9a N13) | T4 |
| T6 | be-discontinue | BE | service, endpoint | `apps/api/src/modules/application/forecast/discontinue/{discontinue.read.shared,discontinue.calc.utils,discontinue.service,discontinue.controller,discontinue.route}.ts`, `apps/api/src/test/forecast/discontinue/{discontinue.calc.utils,discontinue.service,discontinue.routes}.test.ts`, `apps/api/src/test/forecast/discontinue/discontinue.fixtures.ts` (item fixtures; anchor deletes before items, L290) | `backend-endpoint`, `backend-database`, `backend-testing` | A02, D09, H01, S01, S10 | First task of the track: the N3 API callers of this folder type-check. Tests fail first: AC1 (only A shows), AC2 (excluded SKU), AC3 (2,320 and 2,320 PCS; a `use_size_calc` line × FG size), AC5 (foreign component → 400; quantity 0 → 400), AC6 (old anchor hidden), AC7 (820, 0, 820,000), AC8 (USD without rate → null values, `missing_prices` 1), AB1 (unknown or non-FG `fg_item_id` → 404; foreign `anchor_item_id` → 400), AC16 FG part (`item_id`, `sku`, `name`, anchor `{ item_id, sku, name, uom, quantity, equivalent_fg, valid }`), AC17 (401 and 403 per route). `bun run --cwd apps/api test src/test/forecast/discontinue` green for these files; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | T5 |
| T7 | be-discontinue | BE | service | `apps/api/src/modules/application/forecast/discontinue/material/**`, `apps/api/src/modules/application/forecast/rm/internal/rm-work-order.shared.ts` (add `lockFinalizedItemPeriods`, N1), `apps/api/src/test/forecast/discontinue/{material.service,material-work-order.service,material-work-order.gate,material-candidate-count.service,material.routes}.test.ts`, `apps/api/src/test/forecast/discontinue/material-work-order.lock.test.ts` (new) | `backend-database`, `backend-endpoint`, `backend-testing` | D12, D13, D14, S11 | Tests fail first: AC9 (1,320.01), AC10 (item Work Order row, DISCONTINUE, DRAFT, `rm_id` NULL; replay with the same key returns the same result), AC11 (APPROVED, PO allocation, and finalized item period each skipped with `WORK_ORDER_APPROVED`, `WORK_ORDER_HAS_PURCHASE_ALLOCATIONS`, `ITEM_PERIOD_FINALIZED`), AB2 (parallel save: one effect), AB3 (old anchors and `rm_id` Work Orders not counted), AC17 for the material routes (`material.routes.test.ts`: `GET /materials` and CSV without token → 401, without `forecast:rm:read` → 403; `POST /materials/work-orders` without token → 401 and without `forecast:rm:workorder-write` → 403). Held-lock tests (N2): a save waits on a held sign-off unit lock (`lockUnits` EXCLUSIVE) and on a held idempotency key, then completes with one effect; lock order of flow.md → Lock order. `bun run --cwd apps/api test src/test/forecast/discontinue` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | T6 |
| T8 | be-discontinue | BE | service, report | `apps/api/src/modules/application/forecast/discontinue/sign-off/**`, `apps/api/src/modules/application/forecast/discontinue/material/material-report*` (if split from `material.service.ts`), `apps/api/src/test/forecast/discontinue/sign-off/`, `apps/api/src/test/forecast/discontinue/material-report.service.test.ts` | `backend-endpoint`, `export-csv`, `backend-testing` | S01, S18, S14 | Tests fail first: AC16 CSV part (columns `sku`, `name`, no `in_qc`; `selected_ids` are item UUIDs; a slug id → 400), the sign-off view, sign, revoke, and approver routes keep their keys on item rows (approver keys `purchase:po:{fragrance,local,import}:candidate-approve`), AB4 (the export cap applies), AC17 for the sign-off routes (401 without token; 403 for `/sign-off` without `forecast:rm:read`, sign and revoke without `forecast:rm:finalize`, approver routes without any `purchase:po:*:candidate-approve` key). The content hash change itself is S9a T11 (N3). `bun run --cwd apps/api test src/test/forecast/discontinue` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | T7 |
| T9 | be-discontinue | BE | self-review | – | `backend-security-review` | – | Affected tests and `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-12-16-item-s9b-be-security.md`; ledger row `self-review BE` | T8 |
| T10 | be-discontinue | BE | hand-off | – | none (hand-off) | – | Track branch `feature/item-s9-prodev-be-discontinue` merged into the branch; CODE track review per Full; next ARC; S9a T15 may start. BE stops | T9 |
| T11 | fe-discontinue | FE | api-client, form | `apps/web/src/features/forecast/discontinue/{discontinue.service,discontinue.queries,discontinue-search.schema,discontinue-state,discontinue.labels,anchor-form.schema,use.discontinue,use.discontinue-material}.ts`, `apps/web/src/features/forecast/discontinue/sign-off/**`, `apps/web/src/app/(application)/forecast/discontinue.tsx`, `apps/web/src/test/forecast/discontinue/*.test.ts`, `apps/web/src/test/forecast/discontinue/use.*.test.tsx`, `apps/web/src/test/forecast/discontinue/sign-off/`, `apps/web/src/test/forecast/forecast-list-loaders.test.ts` (discontinue query keys, L055) | `frontend-api-client`, `frontend-forms`, `frontend-testing`, `export-csv` | FA02, FF02, FT02 | First task of the track: the N3 web callers of this folder type-check. Tests fail first: services call `/materials`, `/materials/work-orders`, `/materials/report/csv`, `/fg/:fg_item_id/loss`, `/anchors/:fg_item_id` with exact call lists; the anchor form sends `fg_item_id`, `anchor_item_id`, quantity, month, year; the Work Order save sends `{ month, year, idempotency_key }` with one key per dialog open; sort keys `sku`, `name`, `total_need`, `recommendation`; skip label "Periode material sudah difinalisasi"; list modes and `staleTime` unchanged. `bun run --cwd apps/web test:logic src/test/forecast/discontinue` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck` | T5 |
| T12 | fe-discontinue | FE | ui, print | `apps/web/src/features/forecast/discontinue/components/**`, `apps/web/src/features/forecast/discontinue/discontinue-print.ts`, `apps/web/src/test/forecast/discontinue/components/`, `apps/web/src/test/forecast/discontinue/discontinue-print.test.ts` | `frontend-design`, `frontend-ui`, `print-report`, `frontend-testing` | DS-G02, DS-N01, FU08 | Tests fail first: FG tab headers SKU, NAMA, MATERIAL ANCHOR, quantity with its stock unit; anchor dialog combobox `sku` + `name` + unit and the unit suffix; loss dialog without "Di QC"; material tab headers SKU, NAMA with the [FG or RM] badge, no "Di QC"; AC14 (the note cell shows edit and history controls for `forecast:rm:adjust`, history only for `forecast:rm:read`); print headers SKU and Nama, no "Di QC". Named UI cases, one per changed `Elements` row of `docs/modules/forecast/discontinue-items/ui.md` (L230): anchor save sends `fg_item_id`, `anchor_item_id`, quantity; anchor reset calls `DELETE /anchors/:fg_item_id`; "Simpan Work Order" sends `{ month, year, idempotency_key }` and lists `skipped[]` by SKU with "Periode material sudah difinalisasi"; CSV sends item UUID `selected_ids`; one case per permission matrix line (read only: no anchor, Work Order, or sign action; `forecast:rm:adjust`: anchor and note edit; `forecast:rm:workorder-write`: "Simpan Work Order"; `forecast:rm:finalize`: PPIC sign; candidate-approve key: "Diketahui"). AC14 edit and history: the material-row note cell opens the existing item note dialogs; `src/test/forecast/rm/note/components/{rm-note-cell,rm-note-dialog,rm-note-history-dialog}.test.tsx` stay green (a save writes a revision). `bun run --cwd apps/web test:ui src/test/forecast/discontinue src/test/forecast/rm/note/components` green; `bun run --cwd apps/web test:logic src/test/forecast/discontinue` green; `bun run check:parity` green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck`; visual: `/forecast/discontinue` both tabs, the anchor dialog, the loss dialog, the print | T11 |
| T13 | fe-discontinue | FE | self-review | – | `frontend-security-review` | – | Affected tests and `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck` green; security evidence file `docs/reviews/2026-12-16-item-s9b-fe-security.md`; ledger row `self-review FE` | T12 |
| T14 | fe-discontinue | FE | hand-off | – | none (hand-off) | – | Track branch `feature/item-s9-prodev-fe-discontinue` merged into the branch; CODE track review per Full; next ARC (S9a T22). FE stops | T13 |

Proofs of this slice in S9a tasks: BR11 and AC13 (PO Candidate) in S9a T14; BR13 and AC15 (sign-off content) in S9a T11;
BR10 `approveItemWorkOrder` in S9a T13; the `HAS_FORECAST_SQL` anchor columns in S9a T12; the migration in S9a T4 and T7.

Erratum (records, S9a T22): the T13 cell names the evidence file `-fe-security.md`; the file is `docs/reviews/2026-12-16-item-s9b-fe-discontinue-security.md`, as the Ownership row writes. The approved row stays as it is.

Notes (only decisions a skill template cannot show):
- N1: `lockFinalizedItemPeriods` present at `purchase/po/candidates/candidates.bulk-approve.shared.ts:9-22`, unreachable
  from `forecast` (A02). T7 adds the same function to `forecast/rm/internal/rm-work-order.shared.ts` (this track owns
  that file) and uses it in the material save. The purchase copy stays until S9a T15 switches the purchase caller to it
  (edge E3) and removes the copy (rule 12, S9a N11).
- N2: Lock and gate order of the save (flow.md → Lock order): `lockUnits(DISCONTINUE, SHARED)` → `lockDiscontinuePeriod`
  → items `FOR UPDATE` by id → item `rm_forecasts` `FOR SHARE` → DISCONTINUE item Work Orders `FOR UPDATE` by id →
  `assertUnitStage(WRITER_GATE)`. Held-lock tests prove the waits (rule 11).
- N3: `forecast/internal/sign-off/sign-off-content.shared.ts` has one owner (S9a be). For the shared sign-off, this track
  changes only the Discontinue sign-off service and routes; AC15 is proved in S9a T11. S9b AC12 (the General list shows only the General
  row) is proved in S9a T13 (`work-order-source.test.ts`, PLAN r1).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be-discontinue | BE (claude:sonnet) | `feature/item-s9-prodev-be-discontinue` | `apps/api/src/modules/application/forecast/discontinue/`, `apps/api/src/modules/application/forecast/rm/internal/rm-work-order.shared.ts`, `apps/api/src/test/forecast/discontinue/` | `apps/web/`, `packages/`, `apps/api/prisma/`, every S9a `be` path (`forecast/internal/sign-off/`, `forecast/rm/rm-forecast.service.ts`, `forecast/rm/internal/rm-open-po.shared.ts`, `purchase/`, `item/`, `production/`, `prodev/`), `apps/api/src/test/setup.ts` |
| fe-discontinue | FE (claude:sonnet) | `feature/item-s9-prodev-fe-discontinue` | `apps/web/src/features/forecast/discontinue/`, `apps/web/src/app/(application)/forecast/discontinue.tsx`, `apps/web/src/test/forecast/discontinue/`, `apps/web/src/test/forecast/forecast-list-loaders.test.ts` | `apps/api/`, `packages/`, `apps/web/src/features/prodev/`, `apps/web/src/features/forecast/rm/` |

The contract, docs, and qa rows are in S9a → Ownership.

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-12-16, one answer for both plans)
- Transport: `orca` for workers; reviewers on the `cli` row (S9a → Execution Context)
- Orchestrator: claude:claude-opus-5-5 (this session)
- Doc author: claude:claude-opus-5-5 (SA and ARC, this session)
- Doc reviewer: roster codex:gpt-6-luna, effort high; DESIGN r1–r3 ran on agy:gemini-4-neon-high after the Codex usage limit (user choice 2026-12-16)
- Main executor (contract): none in this plan; S9a T4 (ARC, this session)
- Parallel executors: `be-discontinue = mikaeladityan.99@gmail.com (claude:sonnet); fe-discontinue = mikaeladityan.99@gmail.com (claude:sonnet)`; one large `be` task per worker launch (L215)
- Per-position fields: `SA executor = claude:claude-opus-5-5 (this session); Contract executor = n/a (S9a T4); be run shape = Orca worker per task; fe run shape = Orca worker per task; Code reviewer (branch) = codex:gpt-6-luna; QA final reviewer = codex:gpt-6-luna`
- Code reviewer: codex:gpt-6-luna, effort `low` (user, start bundle 2026-12-16; see S9a Execution Context). Fallback: agy:gemini-4-neon-high
- Review cap: 5 per stage
- Finish: push + draft PR to `staging` + CI check (one PR with S9a)
- GitHub tracking: `yes`
- Team mode: `team`
- Positions: `SA=mikaeladityan.99@gmail.com; ARC=mikaeladityan.99@gmail.com; BE=mikaeladityan.99@gmail.com; FE=mikaeladityan.99@gmail.com; QA=mikaeladityan.99@gmail.com`
- QA report: joint with plan S9a, `docs/qa/2026-12-16-item-s9.md` (README QA scope, S9b part: black box AC1–AC3, AC5–AC17; white box BR1–BR14)
- Contract SHA: `fb1918047` (S9a T4, 2026-12-16)
- Fork SHA (track worktrees start here): `fb1918047` (= S9a contract SHA)
- Base commit: `7dc80d23e` (see S9a)
- Environment per track (planned; O3 checks each `REDIS_DB` with `dbsize` and the `.env*` grep, L105; never index 2, 11, or 13): be-discontinue = `S9-Items-be-discontinue`, `flamboyan_s9b_be` / `flamboyan_s9b_be_test`, Redis 6382 DB 10/12, API 3332; fe-discontinue = `S9-Items-fe-discontinue` (no database; Vite 3342 only for a visual check)

## GitHub

Only when `GitHub tracking: yes`. Filled by `github-tracking` after the approval (one milestone with S9a).

- Milestone: #82 (`item-s9-prodev`, shared with S9a)
- Phase issues: see S9a (SA #953, ARC #954, BE #955, FE #956, QA #957)
- Issues: be-discontinue #963, fe-discontinue #964, docs #965
- Branch cleanup: ask after merge (see S9a)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `6a5d0e105` → `440dd5590` | SA checklist (part A) | 0 | Copied from README `## Ready` SA hand-off: PASS; every answer applied, 0 ASSUMPTION, every AC testable, ui.md decisions before Elements, permission matrix complete |
| review-DESIGN | r1–r3 | agy:gemini-4-neon-high | `0568f64b5` → `f2666bf93` | joint with S9a | APPROVED r3 | S9a ledger; `docs/reviews/2026-12-16-item-s9-design-r1.md` … `-r3.md` |
| self-review ARC | T4 | claude:claude-opus-5-5 | `f2666bf93` → plan commit | feature-plan checklist + plan-checks greps (S9a N4) | 0 | PASS: AC1–AC3, AC5–AC17 and BR1–BR14 mapped to T6–T8, T11, T12 or the named S9a tasks; no path shared with S9a tracks (`rm-work-order.shared.ts` here, `sign-off-content.shared.ts` in S9a); held-lock tests N2; Execution mode PENDING |
| task | T6 | claude:sonnet (Orca) | `fb1918047` → `ac14b7190` | worker: calc.utils + service tests; orchestrator rerun of both | 0; 0 | 48 pass (RED 23 fail + 2 load errors first); `discontinue.routes.test.ts` cannot load yet (app.js links S9a prodev options and S9b T7 material): deferred, rerun after S9a T9 and S9b T7 land in the merged branch (O7); route cases proved on a scratch mini app (9 pass). Rule breach: one heredoc append and one `sed -i` on discontinue.route.ts (content checked, committed) |
| self-review FE | T13 | claude:sonnet (Orca) | `fb1918047` → `8eddad5af` | T11 `477f5f472`, T12 `fefb92341`, T13 `8eddad5af`; orchestrator track checks: test:ui discontinue + rm/note 79 pass, test:logic 113 pass, verify-greps --include-ui no hit, web typecheck errors only in S9a prodev paths | 0 | security evidence `docs/reviews/2026-12-16-item-s9b-fe-discontinue-security.md` PASS, 0 findings; worker used one `sed -i` (test file, checked); visual and browser deferred to joint QA (FQ06 not asked) |
| task | T7 | claude:sonnet (Orca) | `ac14b7190` → `ff1427600` | worker: 5 T7 test files; orchestrator rerun of the 5 files | 0; 0 | 38 pass; mutation (drop FOR UPDATE on items) fails the lock-order test; material.routes.test.ts AC17 written, deferred until S9a T9 lands (app.js link); CSV code in material.service.ts adjusted to compile, its test is T8 |
| task | T8 | claude:sonnet (Orca) | `ff1427600` → `16cdcd793` | worker: discontinue folder; orchestrator rerun of material-report + calc.utils | 0; 0 | 92 pass in the folder (worker), rerun 28 pass; break-and-restore made 4 of 6 report tests fail; 3 route test files deferred until S9a T9 lands; sign-off content waits for S9a T11 |
| review-CODE fe-discontinue | r1 | codex:gpt-6-luna low | `8eddad5af` → `01f8e18a1` | 3 slices | REVISE: 1 high + 1 medium accepted (outcome layer, loss period), 2 rejected | fed r1 record |
| review-CODE fe-discontinue | r2 | codex:gpt-6-luna low | `01f8e18a1` → `d6d0a53a7` | delta | fd2 APPROVED; fd1, fd3 REVISE (close semantics) | fed r2 record |
| review-CODE fe-discontinue | r3 | codex:gpt-6-luna low | `d6d0a53a7` → `45d8c9ece` | delta | REVISE (tab remount, test) | fed r3 record |
| review-CODE fe-discontinue | r4 | codex:gpt-6-luna low | `45d8c9ece` → `15b402b2b` | delta | REVISE (render-time setState, duplicate comment) | fed r4 record |
| review-CODE fe-discontinue | r5 | codex:gpt-6-luna low | `15b402b2b` → `cc65f4997` | delta (cap) | REVISE (FT05 effect) | fed r5 record |
| review-CODE fe-discontinue | r6 | codex:gpt-6-luna low | `cc65f4997` | fix-only | APPROVED, 0 open | out6 |
| self-review BE | T9 | claude:sonnet (Orca) | `16cdcd793` → `74518748b` → `9d61d8d39` | backend-security-review; continuation fixed Y1 (read bound) and Y2 (report tx 55 s) | 0 | `docs/reviews/2026-12-16-item-s9b-be-discontinue-security.md` PASS; 3 route files deferred until S9a lands |
| review-CODE be-discontinue | r1 | codex:gpt-6-luna low | `9d61d8d39` → `f5fab9f63` | 4 slices | REVISE: 1 high (anchor reset scope), 2 medium, 1 low, all accepted | bd r1 record |
| review-CODE be-discontinue | r2 | codex:gpt-6-luna low | `f5fab9f63` → `088825400` | delta | bd4 APPROVED; export pre-check sum, spy finally; bd3 not reproducible (test evidence) | bd r2 record |
| review-CODE be-discontinue | r3 | codex:gpt-6-luna low | `088825400` | delta | APPROVED, 0 open | outbd3-* |
| fix | – | claude:sonnet (Orca) | `088825400` → `7bbbade67` | orchestrator ran the 3 deferred route files in the be worktree after merging be-discontinue: 41 pass, 1 fail (act-as approver case answered FORBIDDEN: the acted-as account lacked an approver key) | 1 → fix | test setup fixed; middleware unchanged |
| review-CODE be-discontinue | r4 | codex:gpt-6-luna low | `7bbbade67` | delta (test only) | APPROVED, 0 open | outbd4 |
