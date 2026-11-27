# Plan: Item slice 1a — FG Builder (plan 1a)

Date: 2026-11-27 · Branch: `feature/items-fg-rm` (flow §2.0) · Tier: Full
Modules: [item](../modules/item/README.md)
Previous plan on the same branch: [plan 1 — foundation](2026-11-27-item-foundation.md). This plan starts after plan 1 T21. It holds the QA report of the whole branch.

## Change brief

FG items are created and edited only through the FG Builder page (README BR19, [ui.md → FG Builder](../modules/item/ui.md#fg-builder-itemfgbuilder-plan-1a)). This slice has the item steps only: Identitas, Detail, Review. Recipe, forecast, and supplier steps come with their own slices (user, 2026-11-27). The builder uses the plan 1 endpoints: `POST /api/app/item/fg`, `PUT /api/app/item/fg/:id` with `version`, `GET /api/app/item/fg/:id`, and the category lookup. It adds no endpoint, table, or contract change, so it has no contract lock and no `be` track.

This plan also adds the Tambah and Edit actions to the FG item list (plan 1 N5) and runs the QA report for both plans.

Non-goals: an RM builder (RM uses a side-panel form, BR19, DS-F04; T16); recipe, forecast, and supplier steps; any backend change.

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| ARC | developer (solo) | T1–T2, T7–T8 | Start bundle approved (together with plan 1); records committed | FE; after T7: QA |
| FE | developer (solo) | T3–T6, T13–T17, T19 | `fe` tasks in the ledger; logic and UI tests and web gate green; security evidence; track merged | ARC (records) |
| BE | developer (solo) | T18 | arch and import tests green; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` green; merged into the branch before QA | ARC (records) |
| QA | developer (solo) | T9–T12 | CODE branch review APPROVED; QA report PASS for AC1–AC29; sign-off | User (end stop) |

SA has no task here: its requirements are in plan 1 T1–T2.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: plan checklist; every builder Elements row of `ui.md` maps to a task | – |
| T2 | docs | ARC | hand-off | – | none (hand-off) | – | Start bundle approved; plan 1 T21 records commit is the fork SHA of the `fe` track; it holds the plan 1 T25 contract (BR20, BR21, N8) that T5 needs (delta review r3 F2) | T1 |
| T3 | fe | FE | form | `apps/web/src/features/item/fg/builder/` (`builder.schema.ts` form-only `.extend()` of the shared request schema, `builder.utils.ts` converter and step-for-error map; submit through the plan 1 hooks, N1), `apps/web/src/test/item/fg/builder/` | `frontend-forms`, `frontend-testing` | FF01, FF03, FT02 | `bun run --cwd apps/web test:logic src/test/item/fg/builder` (fails first): converter for create and edit, `version` sent on edit, server field error mapped to its step; `bun run --cwd apps/web typecheck` | T2 |
| T4 | fe | FE | route, auth | `apps/web/src/app/(application)/item/fg/builder/index.tsx` (search param `id`; guard: create `item:fg:write`, edit `item:fg:read` and `item:fg:write`), `apps/web/src/routeTree.gen.ts`, `apps/web/src/test/item/fg/builder/` | `frontend-route`, `frontend-auth`, `frontend-testing` | FS01, FQ04 | `bun run --cwd apps/web test:logic src/test/item/fg/builder` (guard: write-only user without read cannot open edit; fails first); `bun run --cwd apps/web gate` | T3 |
| T5 | fe | FE | ui | `apps/web/src/features/item/fg/builder/components/` (steps Identitas, Detail, Review; Kembali, Lanjut, Simpan), Tambah and Edit actions in `apps/web/src/features/item/components/` for type FG only, `apps/web/src/test/item/ui/fg-builder.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | FU01, FU03, FU04, DS-W, FS01 | `bun run --cwd apps/web test:ui src/test/item/ui/fg-builder.test.tsx`: AC21a (Tambah opens the builder with three steps; RM Tambah opens the dialog (superseded: T15 and T16 move both forms to side panels; their Verification replaces this clause)), AC1 (create through the steps), AC2a (Others in the Detail step, N8 of plan 1), AC22 (SKU read only on edit), AC23 (Satuan, Kategori, Ukuran creatable; all required; N9 of plan 1), AC3 (edit loads the item, type not editable), AC20a (409 `STALE_VERSION` message); `bun run --cwd apps/web typecheck`; check that the fork contains plan 1 T25 (`git merge-base --is-ancestor <T25 sha> HEAD`); `visual: /item/fg/builder` create and edit | T4 |
| T6 | fe | FE | self-review, hand-off | – | `frontend-security-review` | – | `bun run --cwd apps/web gate`; `test:ui`; every builder row of `ui.md` Elements and the permission matrix checked against the components (L230); security evidence `docs/reviews/2026-11-27-item-fg-builder-fe-security.md`; ledger row `self-review FE`; track merged | T5 |
| T13 | fe | FE | ui | `apps/web/src/features/item/components/` (list, toolbar, row actions, columns, empty states), `apps/web/src/test/item/` | `frontend-design`, `frontend-ui`, `frontend-testing` | DS-G02, G03, G04, G06, B02, B05, B06, M03, W02, W04, W05 | `bun run --cwd apps/web test:ui src/test/item` (fails first), asserting: SKU column has no hide toggle in the column settings; Ukuran, Min Stock headers and cells right-aligned; row menu order with a separator before Hapus; Pulihkan runs without a confirmation; Hapus confirmation title and button wording; Sampah hides Tambah, Import, Ekspor, Cetak, Kolom, reload and shows Kosongkan Sampah with the whole Trash count; each empty case text in sentence case with its action; clear-search button label Kosongkan Pencarian with a tooltip; Ekspor menu groups and Pilih Kolom outside them; QA A14: `/item/fg?size=abc` (and any other invalid search value) falls back to its default and the list loads; `bun run --cwd apps/web typecheck`; `visual: /item/fg`, `/item/rm` main and Sampah | T6 |
| T14 | fe | FE | ui, form | `apps/web/src/features/item/components/` (one item mass-edit side panel used by Ubah Status and Ubah Others; replaces the bulk status dialog and the two Others buttons), `apps/web/src/test/item/` | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing` | DS-F04, O01, O02, O03, B01 | `bun run --cwd apps/web test:ui src/test/item` (fails first): Pertahankan Nilai first and preselected for mixed values, affected count, Simpan enabled after a change, AC8, AC24; `bun run --cwd apps/web typecheck` | T13 |
| T15 | fe | FE | route, form, ui | `apps/web/src/app/(application)/item/fg/index.tsx` (search `panel`, `id`), `apps/web/src/app/(application)/item/fg/builder/index.tsx` becomes a redirect to `/item/fg?panel=create` or `?panel=edit&id=<id>`, `apps/web/src/routeTree.gen.ts`, `apps/web/src/features/item/fg/builder/` (wizard in a `Sheet`, Stepper, Tinjau, summary with Ubah per section, guard), `apps/web/src/test/item/` | `frontend-design`, `frontend-route`, `frontend-forms`, `frontend-ui`, `frontend-testing` | DS-F04, F05, O01, O03, O05, W01, B01, G06, FQ04, FS01 | `bun run --cwd apps/web test:logic src/test/item` and `test:ui src/test/item` (fail first): AC21a panel opens from Tambah, `panel=edit&id` reopens on reload, guard asks "Buang perubahan?" on close and "Tinggalkan halaman tanpa menyimpan?" on navigation with changes and nothing without, the old `/item/fg/builder?id=<id>` link opens the edit panel, QA A1/A2: the button on the Detail step is Tinjau and shows the read-only summary without saving; only Tambah/Simpan on Tinjau saves; QA A3: a unit, category, or size created by a save appears in the lookups without a reload; AC1, AC2a, AC3, AC20a, AC22, AC23, guard keys (create write; edit read and write); `bun run --cwd apps/web gate` | T14 |
| T16 | fe | FE | form, ui | `apps/web/src/features/item/rm/components/` (RM form in a `Sheet`), `apps/web/src/test/item/rm/` | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing` | DS-F04, O01, O03, O05, W01, B01 | `bun run --cwd apps/web test:ui src/test/item/rm` (fails first): one column, required marks on SKU, Nama, Kategori, Satuan, SKU plain text on edit, Tambah vs Simpan with the success variant, close guard with changes; QA A3: a new unit or category created by a save appears in the lookups without a reload; `bun run --cwd apps/web typecheck` | T15 |
| T17 | fe | FE | ui | `apps/web/src/features/item/` (DS-M07 uncertain outcome in the RM panel and the FG Builder with `components/ui/mutation-outcome-notice.tsx`; W03 error texts; import page: file button, mode labels Perbarui and Lewati, load-failed Alerts, row number right-aligned), `apps/web/src/test/item/` | `frontend-design`, `frontend-forms`, `import-pipeline`, `frontend-testing` | DS-M07, W03, G03, G06, F05 | `bun run --cwd apps/web test:ui src/test/item` (fails first): a lost answer shows the warning Alert, read-only fields, Kirim Ulang; a resend answering SKU_TAKEN keeps the uncertain outcome and Periksa Data opens the list filtered by that SKU; error texts say what to do; import: the file is picked through a Pilih File button (no visible native input), the mode options read Perbarui and Lewati with the label Mode Import, the row number column is right-aligned, a failed preview reload and a failed status poll each show an Alert with a retry; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` | T16 |
| T18 | be | BE | tests | `apps/api/src/test/arch/` (item boundary: no module outside `modules/application/item/` imports it, except `app.routes.ts` and `src/worker.ts`), `apps/api/src/test/item/import/` (a new size from an FG import row is created once) | `backend-testing` | T01, A08 | `bun run --cwd apps/api test:serial src/test/item/import/` and the arch test (fail first by a temporary import); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | T6 |
| T19 | fe | FE | self-review | – | `frontend-security-review` | – | security re-review of `git diff db907c4ec..HEAD -- apps/web`; evidence `docs/reviews/2026-11-27-item-fg-builder-fe-security.md` updated with Status PASS | T17 |
| T7 | docs | ARC | docs | `docs/modules/item/ui.md` (builder `implemented`), `docs/modules/item/README.md` (BR19 status), `docs/prd/README.md` (row `qa`, `Next: QA`) | `module-documentation` | – | links resolve; `bun scripts/check-parity.ts --strict` | T6 |
| T8 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; whole-branch CODE review loop (plan 1 and plan 1a diff) APPROVED; next QA | T7 |
| T9 | qa | QA | black box | `docs/qa/2026-11-27-item.md` → Black box | `frontend-testing`, `backend-testing` | – | Per `docs/qa/README.md` → Black box testing: one case per AC1–AC21a with negative, boundary, and permission cases (AC15, AC16, AB3); live browser on the session's split pane; BR3 (SKU = old FG code or RM barcode) is an editor SOP with no code check: the report records it as a manual case, the user confirms it at the end stop; every row PASS | T8 |
| T10 | qa | QA | white box | `docs/qa/2026-11-27-item.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One row per BR1–BR19 with `path:line` and its test; the four security evidence files PASS; CODE branch review APPROVED | T8 |
| T11 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a black box case, every BR a white box row, every finding a status | T9, T10 |
| T12 | qa | QA | hand-off | `docs/qa/2026-11-27-item.md` → Sign-off | none (hand-off) | – | QA sign-off; `branch-finish` (full verify on the final commit); end stop: stop before push | T11 |

Notes:
- N10 (user review of the UI, 2026-11-28): the design skipped `frontend-design`. An audit of the built screens against `docs/DESIGN.md` → Screen Patterns found 20 MUST and 12 SHOULD gaps (session record `/tmp/items-fg-rm/fiori-audit.md`; ui.md → Screen design decisions lists every fix). The user also changed DS-F04 globally: create and edit forms open in a side panel (`Sheet`), not a dialog (DESIGN.md, design.rules.json, frontend-design, frontend-forms), and approved the first side-panel unsaved-changes guard. T13–T17 and T19 fix the screens; T18 adds the white box tests for WB18 and WB21. QA batches B and C wait for T19; batch A cases on changed screens run again.
- N1 (T3): the builder reuses the plan 1 hooks for create, update, get, and the category lookup (`apps/web/src/features/item/fg/`). It adds no service file; a second copy of a service fails the DRY rule (AGENTS.md coding guideline 3).
- N2 (T5): the FG Builder of "Daftar Produk" (`apps/web/src/features/inventory/fg/builder/components/index.tsx`) is the layout reference (step list, `stepForError`). Copy the pattern, not the file: its steps write recipe and forecast data that this slice does not have.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| fe | `claude:haiku` | `feature/items-fg-rm-fe2` (from the plan 1 records commit) | `apps/web/src/features/item/fg/builder/`, `apps/web/src/features/item/components/` (Tambah and Edit for FG), `apps/web/src/app/(application)/item/fg/builder/`, `apps/web/src/test/item/`, `apps/web/src/routeTree.gen.ts`, `docs/reviews/2026-11-27-item-fg-builder-fe-security.md` | `apps/api/`, `packages/` |
| docs | orchestrator (this session) | `feature/items-fg-rm`, after the track merges | `docs/modules/item/`, `docs/prd/README.md`, the plan ledger | `apps/*/src/`, `packages/` |
| qa | orchestrator (this session, QA position) | `feature/items-fg-rm`, after the records commit | `docs/qa/2026-11-27-item.md`, its review records in `docs/reviews/`, the plan ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-11-27)
- Transport: `orca`
- Orchestrator: this session (`claude:opus`)
- Doc author: this session (`claude:opus`)
- Doc reviewer: `codex:gpt-6-luna`, effort `high`
- Main executor: `none` (no contract or `be` track)
- Parallel executors: `be = none; fe = claude:haiku` (user, 2026-11-27)
- Code reviewer: `codex:gpt-6-luna`, effort `medium` (one whole-branch CODE review for plan 1 and plan 1a)
- Review cap: 5 per stage (Full)
- Finish: stop before push
- GitHub tracking: `yes`
- Team mode: `solo`
- Positions: `SA=n/a; ARC=developer; BE=n/a; FE=developer; QA=developer`
- QA report: `docs/qa/2026-11-27-item.md` (whole branch)
- Contract SHA: `n/a` (uses the plan 1 contract)
- Fork SHA: `PENDING` (plan 1 T21 records commit)
- Base commit: `PENDING`
- Environment per track: `PENDING` (O3; `fe` runs Vitest only, no database)

## GitHub

- Milestone: #41 (shared with plan 1)
- Issues: fe #491, docs #492, qa #493
- Branch cleanup: ask after merge (repo `delete_branch_on_merge` is off; `hapus branch?` after the merge)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review ARC | – | claude:opus | plan commit | feature-plan checklist | pass | Every builder Elements row maps to T3–T5; AC21a, AC1, AC3, AC20a in T5; QA group covers AC1–AC21a and BR1–BR19 |
| start-bundle | – | user | 9f12d6014 | AskUserQuestion | approved | Module docs, plan 1, plan 1a approved; mode 1 (2026-11-27) |
| self-review ARC | T1 | claude:opus | – | feature-plan checklist | pass | builder Elements rows map to T3–T5; AC21a, AC1, AC2a, AC3, AC20a, AC22, AC23 in T5; QA covers AC1–AC29 and BR1–BR27 |
| fe | T3 | claude:haiku | ce60f033f → 7be372a1b | Orca `ctx_09abcf12af78`; builder logic RED → 26 pass; web gate 0 (4159); check:parity 0 | succeeded | orchestrator rerun 26 pass; edit sends version and no sku; BR21 no defaults |
| launch | T4 | claude:haiku | 7be372a1b | Orca worker `ctx_bf3424bc9ba9` | running | – |
| fe | T4 | claude:haiku | 7be372a1b → 03c343a3e | Orca `ctx_bf3424bc9ba9`; guard RED → GREEN; web gate 0 (4167); check:parity 0 | succeeded | orchestrator rerun builder 34 pass |
| launch | T5 | claude:haiku | 03c343a3e | Orca worker `ctx_b3ccafae08c9` | running | T25 ancestor check df221eb6b in the spec |
| fe | T5 | claude:haiku | 03c343a3e → db907c4ec | Orca `ctx_b3ccafae08c9`; fg-builder UI RED → 13 pass; item UI 82; web gate 0; verify-greps 0; check:parity 0; T25 ancestor ok | succeeded | orchestrator rerun item UI 82; components split per step (≤ 60 lines). Low: the STALE_VERSION text duplicates the RM dialog constant (DRY) → T6 continuation |
| launch | T6 security | claude:haiku | db907c4ec | Orca worker `ctx_c57215de0ca4` | running | evidence only |
| fe security | T6 | claude:haiku | db907c4ec → db2196e70 | Orca `ctx_c57215de0ca4`; check:security 1 (Status FAIL) | checkpoint, FAIL | F-1 medium (D12/AB6: version read at submit, fields from mount → silent lost update) → fix, plus the same check on the RM dialog; F-2 low (lost create answer then SKU_TAKEN) accepted: no idempotency_key by design, single-flight, SKU unique; DRY stale message → fix |
| fe security cont. | T6 | claude:haiku | db2196e70 → e907f3839, 84e282688 | Orca `ctx_3d8a04d45c17`; RED (version 4 sent) → GREEN; item UI 84; web gate 0; verify-greps 0; check:parity 0; check:security PASS (20 files) | succeeded | F-1 fixed in the FG Builder and the RM dialog (version taken once at mount); stale message in `item-messages.ts`; F-2 accepted. fe2 track settled |
| integrate | – | claude:opus (orchestrator) | → edbe67e9b | merge fe2; web gate 0 (4167); web test:ui 0 (2999); web build 0; verify-greps 0; parity strict 0; check:security PASS (170 files, from 93903b7bb) | 0 | – |
| records | T7 | claude:opus (orchestrator) | edbe67e9b → this commit | – | – | README BR19 implemented (plan 1a); ui.md FG Builder implemented; PRD row qa, Next QA |
| review-CODE | r1 | codex:gpt-6-luna (medium) | 1010d9adf | Orca worker `ctx_5a1aa3fb55ea` | APPROVED, 0 open | `docs/reviews/2026-11-28-item-fg-builder-code-r1.md` |
| hand-off | T8 | claude:opus (orchestrator) | this commit | – | – | records done, CODE review covers the head code (plan 1 r2, plan 1a r1); next QA |
| qa setup | T9 | claude:opus (orchestrator) | 59c739160 | seed `flamboyan_item_contract` (SEED_TARGET_DB); `bun run dev` api + worker (:3000, Redis 6380/14), web dev (:3001); Orca browser split right | 0 | user approved live QA by an Orca `claude:haiku` worker with a script; fixtures /tmp/items-fg-rm/qa/fixtures |
| launch | T9 batch A | claude:haiku | 59c739160 | Orca worker `ctx_88daed20ce04` (review worktree, browser in the feature worktree) | running | AC1–AC10, AC19, AC21a, AC22, AC23, AC28, AC29 |
| decision | – | user | – | – | – | N10: Fiori audit (20 MUST, 12 SHOULD); global DS-F04 side panel rule; FG Builder guard; tasks T13–T19 added |
| qa | T9 batch A | claude:haiku | 59c739160 | Orca worker `ctx_88daed20ce04`, live browser | 15 PASS, 1 FAIL (worker) | orchestrator review of the results: A1 and A2 are FAIL, not PASS: Lanjut on the Detail step saved without the review step (DS-F05) → T15; A14 FAIL (`size=abc` not normalized) → T13; A3 stale unit lookup after a save → T15, T16; A13 is not a defect (label "75 ml" is the same size row). Screens of batch A change in T13–T17: their cases run again after T19 |
| review-DESIGN | r1–r3 (delta: side-panel rule, item UI, T13–T19) | codex:gpt-6-luna (high) | d6bcc6e25, 2db86b09a, 48ed00ce1 | Orca workers `ctx_b490e80f6523`, `ctx_d8865a7f2b36`, `ctx_0e72ab3379fc` | REVISE 6M → REVISE 2M → APPROVED | `docs/reviews/2026-11-28-item-ui-design-r1.md` |
| launch | T13 | claude:haiku | 0c3130411 | Orca worker `ctx_7ddb8ce5564d` (fe2) | running | audit file /tmp/items-fg-rm/fiori-audit.md |
| launch | T18 | claude:sonnet | 0c3130411 | Orca worker `ctx_7a458bf5301d` (be) | running | WB18, WB21 |
| be | T18 | claude:sonnet | 0c3130411 → 052ffcbe0 | Orca `ctx_7a458bf5301d`; arch test GREEN, RED with an empty allowlist; import size test RED (wrong expectation) → GREEN; import 77 pass; api gate 0 | succeeded | WB18 and WB21 closed; production code unchanged |
| fe | T13 | claude:haiku | 0c3130411 → 4f49a5810 | Orca `ctx_7ddb8ce5564d`; RED 14 fail → GREEN; item ui 104; full web ui 3019; gate 0; verify-greps 0; check:parity 0 | succeeded | orchestrator rerun item ui 104. Write-scope deviation accepted: `components/ui/table/list-report-toolbar.tsx` gained two optional props (`exportOptions`, `reloadLabel`) whose defaults keep the old text and aria-label; full UI suite green |
| launch | T14 | claude:haiku | 4f49a5810 | Orca worker `ctx_58996a223ebf` | running | – |
| fe | T14 | claude:haiku | 4f49a5810 → d7b1aedc1 | Orca `ctx_58996a223ebf`; RED → GREEN; item ui 116; gate 0; verify-greps 0; check:parity 0 | succeeded (partial) | mass-edit Sheet with close guard; navigation guard missing → T15 builds one item panel guard hook and applies it to the mass-edit Sheet too |
| launch | T15 | claude:haiku | d7b1aedc1 | Orca worker `ctx_96dccacaf62e` | running | guard hook + FG Builder side panel + redirect + QA A1/A2/A3 |
| decision | T15 | claude:opus (orchestrator) | – | denied `bun add @radix-ui/react-radio-group` (apr_8da4299b8d22c6f2) | – | no new dependency; Gender and Status use the existing Select (DS-O02 allows 2–12 options); ui.md updated |
| fe | T15 | claude:haiku | d7b1aedc1 → d2a87a159, 831c8a31e, f79a853be | Orca `ctx_96dccacaf62e`; web gate 0 (4173); item ui 134; verify-greps 0; check:parity 0 | succeeded | orchestrator rerun item ui 134, logic 154; tests cover Tinjau without save (A1/A2), guard on Batal/Esc/navigation, redirect of old links, reload of panel=edit&id. A3 fixed for FG only (use.fg.ts invalidates unit and size); RM unit lookup → T16 |
| launch | T16 | claude:haiku | f79a853be | Orca worker `ctx_1939a2d589bc` | running | RM side panel + guard hook reuse + RM unit lookup invalidation |
| fe | T16 | claude:haiku | f79a853be → 8f26595e0 | Orca `ctx_1939a2d589bc`; RED → GREEN; item ui 142; gate 0; verify-greps 0; check:parity 0 | succeeded | RM form in a Sheet; dialog file removed (only the guard confirmations remain); RM unit lookup invalidated and tested (A3) |
| launch | T17 | claude:haiku | 8f26595e0 | Orca worker `ctx_7e5c251bbaa5` | running | DS-M07, W03, import page |
| fe | T17 | claude:haiku | 8f26595e0 → c0195b093, 34403df26, accf2d10b | Orca `ctx_7e5c251bbaa5`; item ui 160; logic 4176; gate 0; verify-greps 0; check:parity 0 | succeeded (partial) | DS-M07 uncertain outcome, W03, import page done; open: DS-M07 refresh failure after a confirmed save (MUST) and RED evidence of the reload tests → continuation |
| fe cont. | T17 | claude:haiku | accf2d10b → e3342ca0c | Orca `ctx_5828f14fcfd2`; RED → GREEN; item ui 166; logic 4180; gate 0; verify-greps 0; check:parity 0 | succeeded | DS-M07 refresh-failure notice; reload tests RED by a temporary break (1 call instead of 2) then GREEN |
| launch | T19 security | claude:haiku | e3342ca0c | Orca worker `ctx_c23aa126d175` | running | re-review of db907c4ec..HEAD apps/web |
| fe security | T19 | claude:haiku | e3342ca0c → bc8b30924 | Orca `ctx_c23aa126d175`; check:security 0 (but see note) | checkpoint, FAIL | F-1 medium (reload after STALE_VERSION keeps old values with the new version → lost update), F-2..F-4 low; all accepted → continuation. Note: check:security accepts any `Status: PASS` line, so the T6 PASS line hid the T19 FAIL; the evidence file gets one final Status line (lesson candidate) |
| fe security | T19 cont. | claude:haiku | bc8b30924 → d969ef4ba, 26404bfa5 | Orca `ctx_3e1cc9838fba`; gate, test:ui item 174, verify-greps, parity, check:security PASS (75 files); orchestrator rerun: fg/rm save-outcome 24 pass, logout notice 1 pass | succeeded | F-1 form.reset after Muat Ulang with a PUT-payload test; F-2 neutral text on a resend; F-3 guard `isDirty or uncertain`; F-4 atom cleared on logout (auth imports the item atom: note for CODE review). Evidence file has one final `Status: PASS` |
| integration | merge | orchestrator | 0884f2667 (be T18), c10b5f50f (fe2 T13–T19) | `git merge --no-ff`, no conflict. Baseline on c10b5f50f: check:bun, migrate deploy dev+test, api build, api gate, shared gate, web gate (logic 4181), test:ui 3089, web build, parity strict 0/0, api test 8563 pass 0 fail, test:migration 440 pass, check:security PASS (199 files, base 93903b7bb). Logs /tmp/items-fg-rm/baseline | green | – |
| review | CODE N10 r1 | codex:gpt-6-luna medium | c10b5f50f | Orca `ctx_53e1f8a7e2f3`; `docs/reviews/2026-11-28-item-n10-code-r1.md` | REVISE | F1 medium (auth imports item atom: cycle, FT07) accepted → T20 |
| qa | QA A2 launch | claude:haiku | c10b5f50f | Orca `ctx_483fe8d9173a`, 21 cases on the N10 screens, SKU prefix Q2- | running | – |
| fe | T20 launch | claude:haiku | c10b5f50f | Orca `ctx_3294bb3055e4` in fe2: remove the refresh atom (list owns the state), revert the F-4 auth line, toasts name the SKU | running | – |
| fe | T20 | claude:haiku | c10b5f50f → 5d8038cf7, b18c7b524; merged d34789237 | Orca `ctx_3294bb3055e4`; gate, test:ui, verify-greps, parity, check:security PASS; orchestrator rerun: item test:ui 174, item logic 161 pass | succeeded | Atom removed, list owns the notice state, F-4 auth line reverted, toasts name the SKU |
| review | CODE N10 r2 | codex:gpt-6-luna medium | d34789237 | Orca `ctx_e45647b5c6f9`; `docs/reviews/2026-11-28-item-n10-code-r2.md` | APPROVED | F1 closed, no new finding |
| qa | QA A2 | claude:haiku | c10b5f50f (servers on the feature worktree) | Orca `ctx_483fe8d9173a`; /tmp/items-fg-rm/qa/results-A2.json | 20 PASS, 1 FAIL | A16 FAIL: `size=abc` leaks through the parent search merge (API log 422) → T21. A10 observation: selection stays after the rows leave the view → T21. A1 toasts are pre-T20 text (fixed in T20). A20 F-1 live PASS |
| fe | T21 launch | claude:haiku | d34789237 | Orca `ctx_5a305938131d` in fe2: validator returns every known key, router-level RED test, clear selection after mass edit | running | – |
| qa | QA B2 launch | claude:haiku | d34789237 | Orca `ctx_f49e501eeaaa`: import, export, print | running | – |
| fe | T21 | claude:haiku | d34789237 → 6be4c189d; merged c01534675 | Orca `ctx_5a305938131d`; gate, test:ui 3090, verify-greps, parity, check:security PASS; orchestrator rerun: item-list-route 5, item-mass-edit 13 pass | succeeded | Validators return every known key (router-level test with the real route tree); selection clears after a successful mass edit |
| review | CODE N10 r3 | codex:gpt-6-luna medium | c01534675 | Orca `ctx_1d95481241db`; `docs/reviews/2026-11-28-item-n10-code-r3.md` | APPROVED | no new finding |
| qa | QA B2 | claude:haiku | d34789237 | Orca `ctx_f49e501eeaaa`; /tmp/items-fg-rm/qa/results-B2.json | 4 PASS, 2 FAIL, 1 BLOCKED (worker) | Orchestrator: B1 FAIL accepted (step 3 "Progres" not ui.md "Jalankan"; no completion message) → T22. B2 re-judged PASS: the spec numbered data rows from 1, the UI shows file lines (header = line 1), same two rows flagged. B7 BLOCKED: the native print dialog froze the print tab → API cases C9, C10 in batch C2; print rendering is covered by test/item/report/item-print.test.ts. B6 PASS confirms the T20 toast names the SKU |
| qa | QA C2 launch | claude:haiku | c01534675 | Orca `ctx_78654214ff99`: permissions, API, activity log, print API | running | – |
| fe | T22 launch | claude:haiku | c01534675 | Orca `ctx_1b32b8e11bb8` in fe2: import step "3. Jalankan", completion message | running | – |
| fe | T22 | claude:haiku | c01534675 → 73b872e45; merged, ui.md row fb540b5e0 | Orca `ctx_1b32b8e11bb8`; gate, test:ui 3096, verify-greps, parity, check:security PASS; orchestrator rerun: item import UI 6 pass | succeeded | Step "3. Jalankan", completion message with counts and "Kembali ke Daftar"; ui.md import row updated by the orchestrator |
| review | CODE N10 r4 launch | codex:gpt-6-luna medium | fb540b5e0 | Orca `ctx_22fb29bc4540`, T22 delta | running | – |
| qa | QA C2 | claude:haiku | c01534675 | Orca `ctx_78654214ff99`; /tmp/items-fg-rm/qa/results-C2.json | 10 PASS | C1–C10 incl. staff read-only UI and API 403/200/403, STALE_VERSION, print API; orchestrator checked C7 screenshot. Read-only staff sees Import (preview only): matches ui.md route table |
| qa | QA R launch | claude:haiku | fb540b5e0 | Orca `ctx_2db0229bc488`: reruns of A16, A10, B1 and the SKU toast | running | – |
| review | CODE N10 r4 | codex:gpt-6-luna medium | fb540b5e0 | Orca `ctx_22fb29bc4540`; `docs/reviews/2026-11-28-item-n10-code-r4.md` | REVISE | F1 low (FQ02: the Link mock ignores `search`) accepted → T22b `ctx_5eee62187071` (test only) |
| fe | T22b | claude:haiku | f6f9c244d → f6b58a9cc; merged 2046b1b8c | Orca `ctx_5eee62187071`; RED proof (both new tests failed without search), import UI 8 pass, gate green; orchestrator rerun 8 pass | succeeded | test only |
| review | CODE N10 r5 | codex:gpt-6-luna medium | 2046b1b8c | Orca `ctx_fca1296c7d11`; `docs/reviews/2026-11-28-item-n10-code-r5.md` | APPROVED | r4 F1 closed; N10 loop closed |
| qa | QA R | claude:haiku | fb540b5e0 | Orca `ctx_2db0229bc488`; /tmp/items-fg-rm/qa/results-R.json | 3 PASS, 1 FAIL | R1 (A16), R2 (A10), R3 (B1) PASS. R4: message body correct, but toast titles use "Item FG/RM" and "Tandai Others" (not ui.md terms) and other messages do not name the object → T23 `ctx_25deaf40fd08`. Its CODE review is a new QA-fix delta loop (O7b: each fix commit gets a CODE round on its delta), not round 6 of N10 |
| fe | T23 | claude:haiku | 2046b1b8c → 5dc78990e; merged 1717da48b | Orca `ctx_25deaf40fd08`; RED 17 hook tests; gate, test:ui 3098, verify-greps, parity, check:security PASS | succeeded | Toasts use "Produk" / "Bahan Baku", "Ubah Others", and name the SKU or count; service calls unchanged. Kept: the shared "Item belum tersimpan" (module term "Item", product-context) |
| review | CODE T23 r1 launch | codex:gpt-6-luna medium | 1717da48b | Orca `ctx_442d252b0a7f` (QA-fix delta loop) | running | – |
| qa | QA R2 launch | claude:haiku | 1717da48b | Orca `ctx_46f4c1c843ab`: toast texts T1–T4 | running | – |
| review | CODE T23 r1 | codex:gpt-6-luna medium | 1717da48b | Orca `ctx_442d252b0a7f`; `docs/reviews/2026-11-28-item-t23-code-r1.md` | APPROVED | no finding; the CODE review now covers the head code |
| qa | QA R2 | claude:haiku | 1717da48b | Orca `ctx_46f4c1c843ab`; /tmp/items-fg-rm/qa/results-R2.json | 7 PASS | T23 toasts live (Ubah, Hapus, Pulihkan Bahan Baku; Ubah Others; Ubah Status with counts). Orchestrator checked `R2-T4-newlaunching.png` (toast and cleared selection). Test data back to the start state |
| self-review BE | – | claude:sonnet (BE worker), orchestrator check | 70bb25939 (plan 1 T13 cont.); 052ffcbe0 (T18) | backend-security-review checklist; evidence `docs/reviews/2026-11-27-item-foundation-be-security.md` Status PASS | pass | Rows: plan 1 ledger `be security T13` and `be security cont. T13`; 0 high/medium open |
| self-review FE | – | claude:haiku (FE worker), orchestrator check | 52106fcfd (plan 1 T19); 84e282688 (1a T6); 26404bfa5 (1a T19); b18c7b524 (T20) | frontend-security-review checklist; evidence `docs/reviews/2026-11-27-item-foundation-fe-security.md` and `docs/reviews/2026-11-27-item-fg-builder-fe-security.md`, one final `Status: PASS` each | pass | 0 high/medium open |
| self-review QA | T11 | claude:opus (orchestrator, QA holder in solo) | 03f113e5b | QA checklist `docs/qa/README.md`: every AC has a black box case or a named reason (AC11, AC17, AC21), every BR a white box row, every finding fixed with a rerun, final checks on the head code | pass | `docs/qa/2026-11-27-item.md`; user black box sign-off and BR3 SOP pending (end stop) |
| review | QA final r1 | codex:gpt-6-luna high | d1e5dd2fe | Orca `ctx_41e899adff5a`; `docs/reviews/2026-11-28-item-qa-final-r1.md` | APPROVED | F1 low accepted (Q5 SHAs added); F2 low rejected (title already exact). Report-only change after the review; no code change |
