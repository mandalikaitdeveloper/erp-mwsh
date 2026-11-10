# Plan: Prodev — new FG from the reference, group adoption

Date: 2026-11-06 · Branch: `feature/prodev-fg-from-reference` (flow §2.0) · Tier: Full
Modules: [prodev](../modules/prodev/README.md) (design approved by the user at `cde97cc0`; DESIGN reviews
`docs/reviews/2026-11-06-prodev-fg-from-reference-design-r1..r6`)

## Change brief

Production has 9 `NEW_LAUNCHING` FG, but no FG can join a Projection: step 2 lists grouped FG that
save refuses (README → Findings for the change 2026-11-06). The user decided that Prodev creates
the new FG from the reference group members, and that a group of only `NEW_LAUNCHING` FG can be
adopted as the Projection group (README → Purpose, BR1, BR23–BR27).

- Data: two boolean columns, `prodev_projections.group_adopted` and
  `prodev_projection_members.fg_created` ([data.md](../modules/prodev/data.md)).
- Contract: Projection body (group mode, members as adopted FG or new FG code), `fg-options` rows
  with a kind, new `adoptable-groups`, detail flags ([api.md](../modules/prodev/api.md)). Breaking only
  inside `prodev`; the API and the web app deploy together (README → SOP decisions, H06).
- Shared code: the FG slug helper moves to `src/lib/fg-slug.ts`, the FG sheet record producer to
  `src/queues/fg-sheet.queue.ts`, with no Inventory behavior change (A02, A08).
- UI: step 1 group mode, step 2 row kinds with code input and the 20 FG cap, step 3 a tab per
  member, detail badges ([ui.md](../modules/prodev/ui.md)).
- Non-goals: a paired RM for a created FG; a code change of a saved member in the modal; a path for
  an ungrouped `NEW_LAUNCHING` FG (README → Scope, Open questions).

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | migration | `apps/api/prisma/schema.prisma` (`ProdevProjection.group_adopted`, `ProdevProjectionMember.fg_created`, both `Boolean @default(false)`), `apps/api/prisma/migrations/<ts>_prodev_fg_from_reference/migration.sql` | `backend-database` | D01, D11 | Two phases (`orchestrator` O4; `migrate diff` in a non-interactive session, L085): schema edit → migration SQL by the main session → SQL reviewed (two `ADD COLUMN ... DEFAULT false NOT NULL`, no `DROP`). Then from `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration`; checksum check (L072) | – |
| T2 | contract | shared contract | `packages/shared/src/prodev/projection.schema.ts` + `.schema.test.ts` (create and edit body: group `NEW` with name, abbreviation, gender, or `ADOPT` with group id; member = adopted `fg_slug` or new `code`, with `reference_fg_slug` and `bom`; equal codes in one body refused; detail adds `group_adopted` and per member `fg_created`), `packages/shared/src/prodev/options.schema.ts` + `.schema.test.ts` (`fg-options` query `reference_group_id` with `abbreviation` or `adopt_group_id`; row kind `NEW_FG` / `ADOPTED`, nullable reference fields only on `ADOPTED`, `suggested_code`; `adoptable-groups` query and item with `default_abbreviation`), `packages/shared/src/prodev/prodev.fields.ts`, `packages/shared/src/prodev/index.ts` | `backend-module` | H01, H06, S06, S10, S22 | `cd packages/shared && bun test src/prodev` (fails first: strict body refuses `status`, `is_others`, `size`, `name`, params on a new FG (AB15), and `fg_created` on any member (AB19); members ≤ 20 with 21 → error (AC31); two equal codes → error on both rows (BR24); `ADOPT` without group id → error; abbreviation and codes follow `FG_CODE_SCHEMA` and `.max()`; row parse with null reference only for `ADOPTED`); `bun run --cwd packages/shared gate`; `bun run check:parity` | T1 |
| T3 | be | lib + queue (refactor) | new `apps/api/src/lib/fg-slug.ts` (single form moved from `inventory/fg/fg.utils.ts`, new batch form, see N3), new `apps/api/src/queues/fg-sheet.queue.ts` (record producer and its payload type, see N5), `apps/api/src/modules/application/inventory/fg/fg.utils.ts` (removed or emptied), `inventory/fg/fg.service.ts`, `inventory/fg/builder/builder.service.ts`, `inventory/fg/import/bulk/bulk.upsert.ts`, `inventory/fg/sheet/sheet.queue.ts` (keeps resync-all, uses the moved producer), `inventory/fg/sheet/sheet.schema.ts`, `inventory/fg/sheet/sheet.service.ts`, new `apps/api/src/test/lib/fg-slug.test.ts`, `apps/api/src/test/inventory/fg/fg.service.sheet-hook.test.ts`, `apps/api/src/test/inventory/fg/sheet/sheet.service.resync.test.ts`, `apps/api/src/test/inventory/fg/builder/builder.service.test.ts` (mock paths only) | `backend-dev-flow`, `backend-jobs`, `backend-testing` | A02, A08, D09, J02, T06 | Tests pass before and after (refactor): `bun run --cwd apps/api test src/test/inventory/fg` green at the fork SHA and after; `src/test/lib/fg-slug.test.ts` fails first for the batch form (N names on one base → N free slugs with one read, a taken slug skipped, a reserved set honored); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` (arch A02/A08: `src/lib` imports no module) | T2 |
| T4 | be | service + endpoint (options) | `apps/api/src/modules/application/prodev/options/options.{schema,service,controller,route}.ts`, `apps/api/src/modules/application/prodev/internal/prodev.fg.shared.ts` (adoptable group filter), `apps/api/src/test/prodev/options/options.service.test.ts`, `apps/api/src/test/prodev/prodev.routes.test.ts` (options cases) | `backend-endpoint`, `backend-database`, `backend-auth`, `backend-testing` | BR1, BR24, BR25, D09, S01, S22 | `bun run --cwd apps/api test src/test/prodev/options src/test/prodev/prodev.routes.test.ts` (fails first: AC22 step-2 rows suggest `PW110E-MGB`, `V2E-MGB`, `A10M-MGB`; a reference code without `-` used whole; Others or role-less reference member offers no new FG; AC24 adoption rows by role, lowest code first, extra row for another FG of a role, other rows `NEW_FG`; AC29 `ADOPTED` row with null reference; AC25 group with an `ACTIVE` member or 21 FG not listed; a group of an `OPEN` Projection not listed; `default_abbreviation` from the lowest code, none without `-`; `adoptable-groups` 401, 403 without `prodev:manage`, 422 on a bad query; the old `group_name` match tests (AC17) removed; query count fixed per page, D09) | T3 |
| T5 | be | service (create) | `apps/api/src/modules/application/prodev/projection/projection.{schema,service}.ts` (create path, `prepareMembers`, new FG write, adoption, P2002 mapping, after-commit enqueue), `apps/api/src/modules/application/prodev/projection/projection.controller.ts` (create activity log names the created FG codes, flow.md → Projection lifecycle), `apps/api/src/modules/application/prodev/internal/prodev.lock.shared.ts` (group lock), `apps/api/src/test/prodev/projection/projection.service.test.ts`, `apps/api/src/test/prodev/prodev.fixtures.ts`, `apps/api/src/test/prodev/prodev.seed.ts` (adoption path, see N7), `apps/api/src/test/prodev/prodev.routes.test.ts` (create cases), and the create bodies of `apps/api/src/test/prodev/forecast/forecast.service.test.ts`, `apps/api/src/test/inventory/fg/prodev-guard.test.ts`, and `apps/api/src/test/purchase/po/candidates/prodev-source.fixture.ts` (L055) | `backend-database`, `backend-endpoint`, `backend-auth`, `backend-jobs`, `backend-testing` | BR1, BR2, BR19, BR23, BR24, BR25, BR27, D09, D12, D13, E03, J02, S01, S10, T07 | `bun run --cwd apps/api test src/test/prodev src/test/inventory/fg/prodev-guard.test.ts src/test/purchase/po/candidates` (fails first: AC1 created FG with copied sales; AC22 every copied attribute incl. `description` and all forecast params, gender from the body, role of the row, status `NEW_LAUNCHING`, in the new group, `fg_created` true; AC23 a taken code (deleted FG included) → 400 with the row path, nothing written; AC24 adoption keeps group id and name, `group_adopted` true; AC2 and AB1 an `ACTIVE` FG or an FG outside the group as adopted member → 400; an adopted FG left out → 400; AC25 adoption of a not-eligible group → 400, of a group in use → 409; AC27 actor with `prodev:manage` and no `inventory:fg:*` key → 201; AC29 adopted FG without a reference → 400, with a pick → its sales copied; AC32 adopted FG BOM saved; AC30 queue down → 201 and both errors logged; AB15 strict body → 422; AB16 two parallel creates with one code → one 201, one 400; two parallel creates whose different group names give one slug base → both 201 with different slugs (N3); AB18 adoption vs an FG status change in parallel → never an `OPEN` Projection with an `ACTIVE` member; the create activity log holds the created FG codes (S02); 401 and 403 on create; every existing prodev, inventory guard, and purchase prodev-source test green) | T4 |
| T6 | be | service (edit, delete, detail) | `apps/api/src/modules/application/prodev/projection/projection.service.ts` (update, destroy, read detail), `apps/api/src/modules/application/prodev/projection/projection.controller.ts` (edit and delete activity logs name the soft-deleted FG codes), `apps/api/src/test/prodev/projection/projection.service.test.ts`, `apps/api/src/test/prodev/projection/finish.service.test.ts` (edit body, L055), `apps/api/src/test/prodev/prodev.routes.test.ts` (edit and delete cases) | `backend-database`, `backend-endpoint`, `backend-jobs`, `backend-testing` | BR17, BR19, BR22, BR25, BR26, BR27, D11, D12 | `bun run --cwd apps/api test src/test/prodev src/test/inventory/fg/prodev-guard.test.ts src/test/purchase/po/candidates` (fails first: AC26 delete soft deletes the created FG, clears their group, keeps the adopted group with its FG `NEW_LAUNCHING`; a new group is removed; an edit that removes a created member soft deletes only it; AB19 an edit that removes an adopted FG → 400, nothing soft deleted; a body that sends `fg_created` → 422, no FG soft deleted; an edit adds a new FG by code; the group mode cannot change → 400; the sheet delete is queued after commit; with the queue down, an edit and a delete that soft delete FG still return 200, keep the change, and log each enqueue error (BR27); detail returns `group_adopted` and `fg_created`; the edit and delete activity logs name the soft-deleted FG codes (S02); stale `version` → 409; every existing prodev, inventory guard, and purchase prodev-source test green) | T5 |
| T7 | fe | api-client + form schema | `apps/web/src/features/prodev/option.service.ts`, `option.queries.ts`, `use.option.ts` (adoptable groups, new `fg-options` params), `apps/web/src/features/prodev/projection-form.schema.ts` (form shape, code suggestion and default gender helpers, converter to the request DTO), `apps/web/src/test/prodev/logic/use.option.test.tsx`, `apps/web/src/test/prodev/logic/projection-form.test.ts`, `apps/web/src/test/prodev/logic/projection.service.test.ts`, `apps/web/src/test/prodev/logic/use.projection.test.tsx` (create body, L055), the Projection response fixtures in `apps/web/src/test/prodev/ui/list.test.tsx` and `apps/web/src/test/prodev/ui/recommendation.test.tsx` (new `group_adopted`, L055) | `frontend-api-client`, `frontend-forms`, `frontend-testing` | BR24, FA02, FD05, FF04, FT02, FQ03 | `bun run --cwd apps/web test:logic src/test/prodev` (fails first: exact `apiFetch` calls for `adoptable-groups` and `fg-options` with `abbreviation` or `adopt_group_id`; `suggestCode("PW110E-HOL","MAG")` → `PW110E-MAG`, a code without `-` used whole; an edited code keeps its value when the abbreviation changes; default gender = most reference members, tie → `UNISEX`; converter sends `code` only for a new FG and `fg_slug` for an adopted one; skipped rows left out); `bun run --cwd apps/web test:ui src/test/prodev/ui/list.test.tsx src/test/prodev/ui/recommendation.test.tsx`; `bun run --cwd apps/web typecheck` | T2 |
| T8 | fe | ui (step 1) | `apps/web/src/features/prodev/components/projection-modal/step-group.tsx`, `form-dialog.tsx`, `index.tsx`, `apps/web/src/test/prodev/ui/projection-modal.test.tsx` (step 1 cases) | `frontend-ui`, `frontend-forms`, `frontend-testing` | BR1, BR25, FF01, FU01, FU04, FU05 | `bun run --cwd apps/web test:ui src/test/prodev/ui/projection-modal.test.tsx` (fails first: radio "Buat grup baru" / "Pakai grup New Launching yang sudah ada"; new mode asks name, abbreviation, gender; adopt mode lists adoptable groups with "<nama> · n FG" and fills the default abbreviation; empty list shows "Belum ada grup New Launching yang bisa dipakai."; a 409 "group in use" shows on step 1); visual: step 1 both modes | T7 |
| T9 | fe | ui (step 2) | `apps/web/src/features/prodev/components/projection-modal/step-members.tsx`, `row-fields.tsx`, `add-fg-row.tsx`, `apps/web/src/test/prodev/ui/projection-modal.test.tsx` (step 2 cases) | `frontend-ui`, `frontend-forms`, `frontend-testing` | BR1, BR24, BR25, BR26, FF03, FU01, FU04, FU05 | `bun run --cwd apps/web test:ui src/test/prodev/ui/projection-modal.test.tsx` (fails first: AC28 each row shows the reference code and name; `NEW_FG` row with an editable code input and "Baru · <nama grup>"; `ADOPTED` row read-only with "Grup lama", "Ikut" on and disabled; AC29 empty reference select required on an unmatched adopted row; AC31 count "n/20 FG", new rows on in reference order while slots remain, an off row cannot turn on at 20, "Tambah FG baru" disabled with "Maksimal 20 FG per Proyeksi."; a 400 code error from `details` shows on its row; a saved member keeps its code read-only); visual: step 2 new and adopt | T8 |
| T10 | fe | ui (step 3, detail) | `apps/web/src/features/prodev/components/projection-modal/step-bom.tsx`, `apps/web/src/features/prodev/components/detail/summary-tab.tsx`, `apps/web/src/features/prodev/prodev.labels.ts`, `apps/web/src/test/prodev/ui/step-bom.test.tsx`, `apps/web/src/test/prodev/ui/detail.test.tsx` | `frontend-ui`, `frontend-testing` | BR15, FU04, FU07 | `bun run --cwd apps/web test:ui src/test/prodev/ui/step-bom.test.tsx src/test/prodev/ui/detail.test.tsx` (fails first: AC32 a tab per member incl. adopted FG, an empty adopted BOM gets the copied reference lines, a saved one keeps its lines; detail badge "Dibuat Prodev" on a created member and "Grup lama" on an adopted group); visual: step 3 and Ringkasan | T9 |
| T11 | docs | docs | `docs/modules/prodev/` (change rows → `implemented`), `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (Projection body, `fg-options`, `adoptable-groups`), `docs/testing/prodev-fe-uit.md` (new step 1 and 2 cases) | `module-documentation` | – | links resolve; status `implemented`; `bun run --cwd apps/api postman:validate`; runs before the last CODE review | T6, T10 |

Notes (only decisions a skill template cannot show):
- N1 (lock order, BR19): create with adoption locks the adopted `ForecastGroup` row `FOR UPDATE`, then
  its member FG rows in id order, then RM. It reads the group members and the eligibility again after
  the locks. A new FG needs no FG lock: the `finish_goods.code` unique index guards it.
- N2 (taken code, BR24, E03): no read before the FG insert. Catch P2002 on `code` outside the
  transaction, read which request codes exist (one query), and throw a 400 `ValidationError` with
  one `details` entry per row path, as `builder.service.ts:23-24` does.
- N3 (slug batch, D09, E03): one `findMany` of the slugs that start with the name base, then pick the
  free values in memory, honoring a reserved set. The single form keeps its signature for Inventory.
  The `finish_goods.slug` unique index decides a parallel pick: on P2002 on `slug`, the create runs
  its transaction again with a new slug read, at most 3 attempts; after that it fails with a 400
  "coba lagi" message (P2002 is 400, `rules/architecture.md:186`; PLAN r6 F3, user decision 2026-11-06). P2002 on `code` never retries (N2).
- N4 (FG write, D09): one `createManyAndReturn` for the FG rows (copied ids and description), one
  `createMany` for their forecast params (group and role set), with the reference FG and params read
  in one query.
- N5 (enqueue, BR27, J02): after commit, enqueue one job per created or soft-deleted FG; each call
  catches and logs its error with the FG id. Inventory callers keep `void` and their behavior.
- N6 (soft delete, BR26): one `updateMany` sets `deleted_at` and `updated_by` on the removed created
  FG; one `updateMany` clears their `forecast_group_id`. The BOM stays. A new group is deleted after its
  params are cleared; an adopted group is kept.
- N7 (test seed): `prodev.seed.ts` keeps its return shape. It puts the fixture `NEW_LAUNCHING` FG into a
  fixture group by Prisma and adopts that group, so the forecast, recommendation, work-order, finish,
  inventory guard, and purchase tests keep their FG.
- N8 (contract lock, T2 `46f0fcbd`): `fg-options` needs `abbreviation` in both modes, and
  `adopt_group_id` is optional, so an adoption still suggests codes for its `NEW_FG` rows. `items`
  holds the step-2 rows as a union keyed by `kind`; the old `rows` field is gone. The body `group` is
  `{ mode: "NEW", name, abbreviation, gender }` or `{ mode: "ADOPT", group_id }`; a member is
  `{ fg_slug, reference_fg_slug, bom }` (adopted) or `{ code, reference_fg_slug, bom }` (new).
- N10 (security checkpoint, user decision 2026-11-06): SEC-01 (high, S18) is fixed at the sink:
  `inventory/fg/sheet/sheet.utils.ts` `fgToDataRow` prefixes `'` to a text cell that starts with `=`, `+`, `-`, `@`,
  tab, or CR; this also covers the FG page. Contract change after the lock, owned by `be`, `fe` paused until it lands:
  G1 `gender` in the `ADOPT` body (BR23); G2 `gender` in the reference member response (BR24 default);
  G3 `default_abbreviation` and `gender` in the Projection detail, computed by the server, used only for FG added in an
  edit (fe security F1, FS09). SEC-02 to SEC-05 (low) are accepted risks.
- N9 (contract lock): at the contract SHA, `apps/api` tsc has 62 errors and `apps/web` typecheck 51,
  all in the Prodev consumer files that T5–T10 change (list in the T2 report). Any other error is a
  blocker. The be and fe tracks end green.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `claude:sonnet` | `../ERP-FLAMBOYAN-pfgr-contract` (`feature/prodev-fg-from-reference-contract`) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/prodev/` (no route, flow §6.2) | `apps/web/`, `apps/api/src/` |
| be | `claude:sonnet` | `../ERP-FLAMBOYAN-pfgr-be` (`feature/prodev-fg-from-reference-be`) | `apps/api/src/modules/application/prodev/`, `apps/api/src/lib/fg-slug.ts`, `apps/api/src/queues/fg-sheet.queue.ts`, `apps/api/src/modules/application/inventory/fg/{fg.utils.ts,fg.service.ts,builder/builder.service.ts,import/bulk/bulk.upsert.ts,sheet/sheet.queue.ts,sheet/sheet.schema.ts,sheet/sheet.service.ts,sheet/sheet.utils.ts}`, `apps/api/src/test/prodev/`, `apps/api/src/test/lib/fg-slug.test.ts`, `apps/api/src/test/inventory/fg/{fg.service.sheet-hook.test.ts,sheet/sheet.service.resync.test.ts,sheet/sheet.utils.test.ts,builder/builder.service.test.ts,prodev-guard.test.ts}`, `apps/api/src/test/purchase/po/candidates/prodev-source.fixture.ts`; `packages/shared/src/prodev/` only after the contract track ends at the contract SHA, as its single next owner (`feature-plan` → Ownership rules); a change there pauses `fe` until the new contract SHA | `apps/web/`, other `packages/` paths |
| fe | `codex:gpt-6-luna` | `../ERP-FLAMBOYAN-pfgr-fe` (`feature/prodev-fg-from-reference-fe`) | `apps/web/src/features/prodev/`, `apps/web/src/test/prodev/` | `apps/api/`, `packages/`, `apps/web/src/routeTree.gen.ts` (no route change) |
| docs | orchestrator (`claude-code:claude-opus-5-5`) | `feature/prodev-fg-from-reference`, after the tracks merge | `docs/modules/prodev/`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/testing/prodev-fe-uit.md`, this plan's ledger | `apps/*/src/`, `packages/` |

Ownership of `packages/shared/src/prodev/`, `schema.prisma`, and `migrations/` moves from `contract` to `be` at the contract SHA. The two tracks never hold it at the same time: `be` starts after the contract track ends.

No permission key, enum, or route file is added: `adoptable-groups` mounts in
`prodev/options/options.route.ts` (be). `check:parity` stays unchanged.

## Execution Context

- Execution mode: `1` (Full execution; user 2026-11-06)
- Transport: `cli` (no `ORCA_TERMINAL_HANDLE`, Orca not running)
- Orchestrator: `claude-code:claude-opus-5-5` (this session)
- Doc author: `claude-code:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna` (effort high, user choice 2026-11-06)
- Main executor (contract + be): `claude:sonnet`
- Parallel executors: `fe = claude:opus` (user change 2026-11-06, after the first fe launch failed; `--max-budget-usd 25`). Earlier: `fe = codex:gpt-6-luna` with `codex exec --dangerously-bypass-approvals-and-sandbox` (user choice and explicit approval of the flag, 2026-11-06, after the `workspace-write` probe failed, L092). Limits: the fe worktree gets no `apps/api/.env` or `.env.test`; launch with `env -u DATABASE_URL -u REDIS_HOST -u REDIS_PORT -u REDIS_DB`; the worker spec allows only the fe track checks (no Prisma, `psql`, or `bun install`)
- Code reviewer: `be = codex:gpt-6-luna` (effort high); `fe` and whole branch `= agy:gemini-3.8-flash-high` with `--mode plan --sandbox` (user choice 2026-11-06; family google differs from both executors; isolation probe again on AGY 1.5.1, L070)
- Review cap: 5 per stage (Full)
- Cost cap per Claude worker launch: USD 25 (`--max-budget-usd 25`)
- Finish: stop before push
- GitHub tracking: yes
- Team mode: solo
- Contract SHA: `46f0fcbd` (T2; T1 `61e03b2a`; merged into `feature/prodev-fg-from-reference` at `aaad4de3`)
- Fork SHA (track worktrees start here): `92edca04` (contract merge + plan)
- Base commit: `7c809e71` (main at branch creation)
- Environment per track:

  | Owner | Worktree | Dev database | Test database | `REDIS_DB` (test) | Command scope |
  |---|---|---|---|---|---|
  | contract | `../ERP-FLAMBOYAN-pfgr-contract` (`feature/prodev-fg-from-reference-contract`) | `flamboyan_pfgr_contract` | `flamboyan_pfgr_contract_test` | 3 | `test:migration`, shared gate, api gate |
  | be | `../ERP-FLAMBOYAN-pfgr-be` (created at fan-out) | `flamboyan_pfgr_be` | `flamboyan_pfgr_be_test` | 4 | `apps/api` tests of T3–T6, api gate |
  | fe | `../ERP-FLAMBOYAN-pfgr-fe` (created at fan-out) | none (no `apps/api/.env` copy) | none | none | Vitest, web gate, verify-greps only |
  | orchestrator (O7) | `feature/prodev-fg-from-reference` main checkout | local development database (`apps/api/.env`) | reuses the be slot after be settles | 4 | baseline verify |

  All URLs are `postgresql://Flamboyan@localhost:5432/<db>`, without a query string (L071).

## GitHub

- Milestone: #10
- Issues: contract #220, be #221, fe #222, docs #223
- Branch cleanup: ask after merge (`delete_branch_on_merge` is off, `POLICY.md`). A `keep` choice is a ledger `cleanup` row, never an edit here

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| roster | – | claude-code:claude-opus-5-5 | – | detection: claude 2.1.311, codex 0.167.0, agy 1.5.1, opencode 2.0.27; transport `cli` | 0 | this plan → Execution Context |
| review-DESIGN-r1..r6 | – | codex:gpt-6-luna (high) | 2369aa20 → e802e4c8 | `codex exec -s read-only` | APPROVED at r6 (fix-only), 0 open | `docs/reviews/2026-11-06-prodev-fg-from-reference-design-r1..r6.md` |
| design approval | – | user | cde97cc0 | – | approved ("continue", 2026-11-06) | this conversation |
| review-PLAN-r1..r6 | – | codex:gpt-6-luna (high) | 077007f8 → d798f426 | `codex exec -s read-only` | r6 fix-only: F1–F2 closed, F3 (medium, 409 → 400) left to the user | `docs/reviews/2026-11-06-prodev-fg-from-reference-plan-r1..r6.md` |
| plan approval | – | user | 7bc260d2 | – | approved; F3 fixed as proposed (400); execution mode 1 | this conversation |
| github | – | claude-code:claude-opus-5-5 | – | `gh.ts labels ensure`, `milestone create`, `issue create` ×4 | 0 | milestone #10; issues #220–#223 |
| probe | – | codex:gpt-6-luna (0.167.0) | b452435c | worker probe, `-s workspace-write --add-dir <git common dir>`, worktree `../ERP-FLAMBOYAN-pfgr-probe-w` | fail (commit exit 128, `index.lock`) | `/tmp/prodev-fg-from-reference/probe/worker.out`; L092 |
| probe | – | codex:gpt-6-luna (0.167.0) | b452435c → ed77812d (throwaway `probe/pfgr-worker`) | worker probe, `--dangerously-bypass-approvals-and-sandbox` (user-approved) | pass | `/tmp/prodev-fg-from-reference/probe/worker2.out` |
| probe | – | codex:gpt-6-luna (0.167.0) | b452435c | reviewer probe, `-s read-only` | pass (both writes refused) | `/tmp/prodev-fg-from-reference/probe/rev-codex.out` |
| probe | – | agy:gemini-3.8-flash-high (1.5.1) | b452435c | reviewer probe, `--mode plan --sandbox`, two runs | pass (`write_file`, `command` auto-denied) | `/tmp/prodev-fg-from-reference/probe/rev-agy.out`, `rev-agy2.out` |
| probe | – | claude:sonnet (2.1.311) | – | existing row 2026-11-06 in `transports.md` §4 | pass (reused, same version) | `transports.md` §4 |
| readiness | – | claude-code:claude-opus-5-5 | 890a3857 | `createdb` ×4 (contract and be, dev and test) | 0 | this plan → Environment per track |
| execute | T1 phase A | claude:sonnet | daf43989 → (uncommitted schema edit) | worker `contract-a.spec` | checkpoint | `/tmp/prodev-fg-from-reference/run/contract-a.out` |
| migration SQL | T1 | claude-code:claude-opus-5-5 | – | `bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` (L085) | 0 | `20261106210000_prodev_fg_from_reference/migration.sql`: two `ADD COLUMN`, no `DROP` |
| execute | T1 | claude:sonnet | daf43989 → 61e03b2a | `migrate deploy` (dev, test), `migrate status`, `generate`, `test:migration` | 0 | 190 pass; `/tmp/prodev-fg-from-reference/run/contract-b.out` |
| execute | T2 | claude:sonnet | 61e03b2a → 46f0fcbd | `bun test src/prodev`, shared `gate`, `check:parity` | 1 → 0 | RED 13 fail + 1 error → GREEN 83 pass; gate 1137 pass; parity 0 error |
| verify | T1, T2 | claude-code:claude-opus-5-5 | 46f0fcbd | `bun test --cwd packages/shared src/prodev`; L072 checksum `shasum -a 256` vs `_prisma_migrations` (dev, test) | 0 | 83 pass; checksums equal `ceb29348…` |
| merge | contract | claude-code:claude-opus-5-5 | 46f0fcbd → aaad4de3 | `git merge --no-ff feature/prodev-fg-from-reference-contract` | 0 | contract SHA on the plan branch |
| setup | – | claude-code:claude-opus-5-5 | 92edca04 | worktrees be and fe; be: `.env` → `flamboyan_pfgr_be`, `.env.test` → `flamboyan_pfgr_be_test`, REDIS_DB 4, `migrate deploy` ×2, `generate`, `build`; fe: no `apps/api/.env`, `generate` and `build` by the orchestrator | 0 (build exit 2, tsc errors expected, N9; `dist/rpc.d.ts` emitted) | `/tmp/prodev-fg-from-reference/run/{be,fe}-build.txt` |
| launch | T3–T6 | claude:sonnet (2.1.311, `--max-budget-usd 25`) | 92edca04 → … | `claude -p` with `CLAUDE_WORKER_TOOLS` + be URLs, spec `be-1.spec` | running | `/tmp/prodev-fg-from-reference/run/be-1.out` |
| launch | T7–T10 | codex:gpt-6-luna (0.167.0, `--dangerously-bypass-approvals-and-sandbox`, user-approved) | 92edca04 → no commit | `env -u DATABASE_URL -u REDIS_* codex exec`, spec `fe-1.spec` | failed: the worker stopped itself in T7 after about 140k tokens, 7 files uncommitted, form tests red (19); no retry, user moved fe to `claude:opus` | `/tmp/prodev-fg-from-reference/run/fe-1.out`, `fe-1.out.log` |
| execute | T3–T6 | claude:sonnet | 92edca04 → df2f213a | see the be report | 0 | T3 `b437ea00`, T4 `c3f2cde1`, T5 `68d83781`, T6 `df2f213a`; api gate green; 812 pass; `/tmp/prodev-fg-from-reference/run/be-1.out` |
| security | be | claude:sonnet | df2f213a → f51c7e50 | `backend-security-review` | checkpoint | 1 high (SEC-01), 4 low; `docs/reviews/2026-11-06-prodev-fg-from-reference-be-security.md` |
| launch | T7–T10 | claude:opus (2.1.311, `--max-budget-usd 25`) | 92edca04 → f669bcf1 | `claude -p`, spec `fe-2.spec` | checkpoint | T7 `4e6b62ac`, T8 `5de3c5af`, T9 `98e7f080`, T10 `2946f088`; web gate green, 2337 logic, 104 UI, 0 grep hits; 1 medium (FS09); `/tmp/prodev-fg-from-reference/run/fe-2.out` |
| verify | be, fe | claude-code:claude-opus-5-5 | df2f213a, 2946f088 | be `test src/test/prodev/options src/test/lib/fg-slug.test.ts`; fe `test:ui projection-modal.test.tsx` | 0 | 43 pass; 34 pass |
| disposition | be, fe | user + claude-code:claude-opus-5-5 | – | SEC-01 sink fix; G1–G3 contract; SEC-02..05 accepted | – | N10 |
| execute | contract N10 | claude:sonnet | f51c7e50 → 7b672652 | spec `be-2a` | 0 | G1–G3 contract; shared 84 pass, gate 1138 pass, parity 0; api tsc 10 errors (fixed in be-2b) |
| cherry-pick | contract N10 → fe | claude-code:claude-opus-5-5 | 7b672652 → f9fa918b (fe) | `git cherry-pick` | 0 | fe branch carries G1–G3 |
| execute | be continuation | claude:sonnet | 7b672652 → b25dea20 | spec `be-2b` | succeeded | SEC-01 `2cfb9749` (11 pass), G1–G3 `9e9c9cb1`, re-review `b25dea20` Status PASS; api gate green; 821 pass; check:security PASS |
| verify | be continuation | claude-code:claude-opus-5-5 | b25dea20 | `test src/test/inventory/fg/sheet/sheet.utils.test.ts` | 0 | 11 pass |
| incident | fe continuation, be CODE r1 | – | – | machine restart (2026-11-09): `/tmp` cleared; fe-3 stopped with 8 files uncommitted; be CODE r1 lost before a reply | – | L094 |
| relaunch | fe continuation | claude:opus | f9fa918b → fa1492d2 | spec `fe-3b` (resume note) | succeeded | G1–G3 and FS09 `4fd1fb34` (RED logic 7/127, UI 7/41 → GREEN); re-review `fa1492d2` Status PASS; web gate green, logic 2342, test:ui prodev 111, verify-greps 0 hits, check:security PASS |
| review-CODE-be-r1 | be | codex:gpt-6-luna (high) | b25dea20 | `codex exec -s read-only`, slices A (20 files) and B (13 files) | BLOCKED ×2: ledger evidence not found (plan read in the be worktree); no code finding high or medium | `docs/reviews/2026-11-09-prodev-fg-from-reference-code-be-r1.md` |
| verify | fe continuation | claude-code:claude-opus-5-5 | fa1492d2 | `test:ui src/test/prodev/ui/projection-modal.test.tsx` | 0 | 41 pass |
| probe | – | agy:gemini-3.8-flash-high (1.5.2) | – | reviewer probe, `--mode plan --sandbox`, two runs (L070: version changed from 1.5.1) | pass | `write_file` and `command` auto-denied, no file left |
| review-CODE-fe-r1 | fe | agy:gemini-3.8-flash-high | fa1492d2 | `agy --mode plan --sandbox`, diff `92edca04..fa1492d2 -- apps/web` (26 files) | APPROVED, 0 findings | `docs/reviews/2026-11-09-prodev-fg-from-reference-code-fe-r1.md` |
| review-CODE-be-r2 | be | codex:gpt-6-luna (high) | b25dea20 | same slices, plan by absolute path on the plan branch | APPROVED ×2, 0 findings | `docs/reviews/2026-11-09-prodev-fg-from-reference-code-be-r2.md` |
| merge | be, fe | claude-code:claude-opus-5-5 | 3eb10a96 → a1325404 | `git merge --no-ff` be (`53f32561`), fe (`a1325404`) | 0 | no conflict |
| execute | T11 | claude-code:claude-opus-5-5 | a1325404 → 2d366c88 | module docs implemented, PRD implemented, Postman (`postman:validate` ✓), UIT U-33..U-40 | 0 | `2d366c88` |
| verify (O7 baseline) | all | claude-code:claude-opus-5-5 | 2d366c88 | `backend-verify --skip test`; `test` and `test:migration` on the be slot; `apps/web gate`; `test:ui`; route tree; `verify-greps` | 0 | bun, prisma, migrate, conventions, arch, typecheck, shared, parity, web typecheck, security PASS (95 files, 2 scopes); API 4879 pass; migration 190 pass 3 skip; web check 0/0, logic 2342, UI 1539, greps 0 hits (1476 lines); build and audit skipped (no route, config, or dependency change) |
| fix | whole-branch r1 S4 F1 | claude-code:claude-opus-5-5 | 1da3822e → 41d7942b | Postman descriptions; `postman:validate` | 0 | 3 lines |
| fix | whole-branch r1 S1 F1–F2 | claude:sonnet | b25dea20 → f415869a (merged at 4d1acd90) | `=async` spacing; api gate | 0 | conventions 0/0, arch 23, tsc clean |
| review-CODE-branch-r1 | branch | agy:gemini-3.8-flash-high (1.5.2) | f173efde | 4 slices, `agy --mode plan --sandbox` | APPROVED ×4; 3 low (fixed) | `docs/reviews/2026-11-09-prodev-fg-from-reference-code-branch-r1.md` |
| review-CODE-branch-r2 | branch | agy:gemini-3.8-flash-high (1.5.2) | 4d1acd90 | fix-only | APPROVED, 0 findings | `docs/reviews/2026-11-09-prodev-fg-from-reference-code-branch-r2.md` |
| merge | main (#219) | claude-code:claude-opus-5-5 | a5215457 → 9e11d92a | `git merge origin/main` | 0 | no conflict; lessons check 4 active, 90 folded |
| lesson | L095 | claude-code:claude-opus-5-5 | 9e11d92a → 879a1b76 | `lessons.ts new`, guard in `branch-finish` §5 | 0 | `docs/lessons/L095-pr-conflict-no-ci.md` |
| review-CODE-branch-r3-r4 | branch | agy:gemini-3.8-flash-high (1.5.2) | 1f1bcc01, 879a1b76 | fix-only | APPROVED; r3 2 low fixed, r4 0 findings | `docs/reviews/2026-11-09-prodev-fg-from-reference-code-branch-r3-r4.md` |
