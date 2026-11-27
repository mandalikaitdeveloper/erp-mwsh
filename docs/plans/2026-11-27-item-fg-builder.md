# Plan: Item slice 1a — FG Builder (plan 1a)

Date: 2026-11-27 · Branch: `feature/items-fg-rm` (flow §2.0) · Tier: Full
Modules: [item](../modules/item/README.md)
Previous plan on the same branch: [plan 1 — foundation](2026-11-27-item-foundation.md). This plan starts after plan 1 T21. It holds the QA report of the whole branch.

## Change brief

FG items are created and edited only through the FG Builder page (README BR19, [ui.md → FG Builder](../modules/item/ui.md#fg-builder-itemfgbuilder-plan-1a)). This slice has the item steps only: Identitas, Detail, Review. Recipe, forecast, and supplier steps come with their own slices (user, 2026-11-27). The builder uses the plan 1 endpoints: `POST /api/app/item/fg`, `PUT /api/app/item/fg/:id` with `version`, `GET /api/app/item/fg/:id`, and the category lookup. It adds no endpoint, table, or contract change, so it has no contract lock and no `be` track.

This plan also adds the Tambah and Edit actions to the FG item list (plan 1 N5) and runs the QA report for both plans.

Non-goals: an RM builder (RM keeps its dialog, BR19); recipe, forecast, and supplier steps; any backend change.

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| ARC | developer (solo) | T1–T2, T7–T8 | Start bundle approved (together with plan 1); records committed | FE; after T7: QA |
| FE | developer (solo) | T3–T6 | `fe` tasks in the ledger; logic and UI tests and web gate green; security evidence; track merged | ARC (records) |
| QA | developer (solo) | T9–T12 | CODE branch review APPROVED; QA report PASS for AC1–AC21a; sign-off | User (end stop) |

SA has no task here: its requirements are in plan 1 T1–T2.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: plan checklist; every builder Elements row of `ui.md` maps to a task | – |
| T2 | docs | ARC | hand-off | – | none (hand-off) | – | Start bundle approved; plan 1 T21 records commit is the fork SHA of the `fe` track; it holds the plan 1 T25 contract (BR20, BR21, N8) that T5 needs (delta review r3 F2) | T1 |
| T3 | fe | FE | form | `apps/web/src/features/item/fg/builder/` (`builder.schema.ts` form-only `.extend()` of the shared request schema, `builder.utils.ts` converter and step-for-error map; submit through the plan 1 hooks, N1), `apps/web/src/test/item/fg/builder/` | `frontend-forms`, `frontend-testing` | FF01, FF03, FT02 | `bun run --cwd apps/web test:logic src/test/item/fg/builder` (fails first): converter for create and edit, `version` sent on edit, server field error mapped to its step; `bun run --cwd apps/web typecheck` | T2 |
| T4 | fe | FE | route, auth | `apps/web/src/app/(application)/item/fg/builder/index.tsx` (search param `id`; guard: create `item:fg:write`, edit `item:fg:read` and `item:fg:write`), `apps/web/src/routeTree.gen.ts`, `apps/web/src/test/item/fg/builder/` | `frontend-route`, `frontend-auth`, `frontend-testing` | FS01, FQ04 | `bun run --cwd apps/web test:logic src/test/item/fg/builder` (guard: write-only user without read cannot open edit; fails first); `bun run --cwd apps/web gate` | T3 |
| T5 | fe | FE | ui | `apps/web/src/features/item/fg/builder/components/` (steps Identitas, Detail, Review; Kembali, Lanjut, Simpan), Tambah and Edit actions in `apps/web/src/features/item/components/` for type FG only, `apps/web/src/test/item/ui/fg-builder.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | FU01, FU03, FU04, DS-W, FS01 | `bun run --cwd apps/web test:ui src/test/item/ui/fg-builder.test.tsx`: AC21a (Tambah opens the builder with three steps; RM Tambah opens the dialog), AC1 (create through the steps), AC2a (Others in the Detail step, N8 of plan 1), AC22 (SKU read only on edit), AC23 (Satuan, Kategori, Ukuran creatable; all required; N9 of plan 1), AC3 (edit loads the item, type not editable), AC20a (409 `STALE_VERSION` message); `bun run --cwd apps/web typecheck`; check that the fork contains plan 1 T25 (`git merge-base --is-ancestor <T25 sha> HEAD`); `visual: /item/fg/builder` create and edit | T4 |
| T6 | fe | FE | self-review, hand-off | – | `frontend-security-review` | – | `bun run --cwd apps/web gate`; `test:ui`; every builder row of `ui.md` Elements and the permission matrix checked against the components (L230); security evidence `docs/reviews/2026-11-27-item-fg-builder-fe-security.md`; ledger row `self-review FE`; track merged | T5 |
| T7 | docs | ARC | docs | `docs/modules/item/ui.md` (builder `implemented`), `docs/modules/item/README.md` (BR19 status), `docs/prd/README.md` (row `qa`, `Next: QA`) | `module-documentation` | – | links resolve; `bun scripts/check-parity.ts --strict` | T6 |
| T8 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; whole-branch CODE review loop (plan 1 and plan 1a diff) APPROVED; next QA | T7 |
| T9 | qa | QA | black box | `docs/qa/2026-11-27-item.md` → Black box | `frontend-testing`, `backend-testing` | – | Per `docs/qa/README.md` → Black box testing: one case per AC1–AC21a with negative, boundary, and permission cases (AC15, AC16, AB3); live browser on the session's split pane; BR3 (SKU = old FG code or RM barcode) is an editor SOP with no code check: the report records it as a manual case, the user confirms it at the end stop; every row PASS | T8 |
| T10 | qa | QA | white box | `docs/qa/2026-11-27-item.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One row per BR1–BR19 with `path:line` and its test; the four security evidence files PASS; CODE branch review APPROVED | T8 |
| T11 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a black box case, every BR a white box row, every finding a status | T9, T10 |
| T12 | qa | QA | hand-off | `docs/qa/2026-11-27-item.md` → Sign-off | none (hand-off) | – | QA sign-off; `branch-finish` (full verify on the final commit); end stop: stop before push | T11 |

Notes:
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
