# Plan: FG pair at create and delete option

Date: 2026-11-12 · Branch: `feature/fg-pair-create-delete-option` (flow §2.0) · Tier: Full
Modules: [inventory/fg](../modules/inventory/fg/README.md)

## Change brief

**Tambah Produk** gets the pair choices of the Edit FG section and saves the FG and its pair in one transaction (README PC1–PC3).
The FG delete gets **Hapus RM pasangan juga** (default on). Off sends the FG to Trash only, releases the pair, and takes the RM out of its anchor group (README TD1–TD4). A restore after a release brings back only the FG.

Design: [README business rules](../modules/inventory/fg/README.md#business-rules) PC1–PC3, TD1–TD4, AC17–AC20, AB23–AB26; [api.md](../modules/inventory/fg/api.md#pair-at-create); [flow.md](../modules/inventory/fg/flow.md#delete-with-or-without-the-paired-rm); [ui.md](../modules/inventory/fg/ui.md#rm-pasangan-in-tambah-produk). Previous change: [FG paired RM link](2026-11-11-fg-paired-rm-link.md) (P1–P15).

Non-goals: unpair outside the FG delete, a bulk delete option, a default pair in **Tambah Produk** other than none, and suppliers for the new RM.

Data change: none. Inspected models: `RawMaterial.paired_fg_id` (nullable, unique), `RmAnchorGroupItem.rm_id` (unique). The pair trigger `fg_rm_pair_invariant` returns early for a null `paired_fg_id`, so a release passes it (migration `20261112090000_fg_rm_pair_invariant`).

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | shared contract | `packages/shared/src/inventory/fg/fg.schema.ts`, `packages/shared/src/inventory/fg/fg.schema.test.ts`, `packages/shared/src/inventory/fg/builder/builder.schema.ts`, `packages/shared/src/inventory/fg/builder/builder.schema.test.ts` | `backend-endpoint`, `backend-testing` | H01, H02, H06, H07 | One contract commit (L111). RED → GREEN: `cd packages/shared && bun test src/inventory/fg/`. Then `bun run --cwd packages/shared gate`, `bun run check:parity`, web `typecheck` (L115). See N1 | – |
| T2 | be | service (shared helper) | `apps/api/src/modules/application/inventory/shared/pair-rm.shared.ts` (new), `apps/api/src/modules/application/inventory/fg/paired-rm/paired-rm.service.ts`, `apps/api/src/test/inventory/fg/paired-rm/` | `backend-database`, `backend-testing` | A02, D03, D14 | Refactor: `bun run --cwd apps/api test src/test/inventory/fg/paired-rm/` green before and after (38 tests). See N2 | T1 |
| T3 | be | service | `apps/api/src/modules/application/inventory/fg/fg.service.ts` (`create`), `apps/api/src/test/inventory/fg/fg.create-pair.service.test.ts` (new) | `backend-database`, `sheet-sync`, `backend-testing` | A02, D03, D13, D14, T07, T11 | RED → GREEN: `bun run --cwd apps/api test src/test/inventory/fg/fg.create-pair.service.test.ts`. Cases in N3 | T2 |
| T4 | be | service | `apps/api/src/modules/application/inventory/fg/fg.service.ts` (`softDelete`, `restore`), `apps/api/src/modules/application/inventory/shared/rm-trash.shared.ts` (only if the anchor removal helper is shared), `apps/api/src/test/inventory/fg/fg.trash-paired-rm.service.test.ts` | `backend-database`, `backend-testing` | D03, D14, T07, T11 | RED → GREEN: `bun run --cwd apps/api test src/test/inventory/fg/fg.trash-paired-rm.service.test.ts`. Cases in N4 | T1 |
| T5 | be | endpoint | `apps/api/src/modules/application/inventory/fg/fg.route.ts`, `apps/api/src/modules/application/inventory/fg/fg.controller.ts`, `apps/api/src/test/inventory/fg/fg.routes.test.ts`, `apps/api/src/test/inventory/fg/builder/builder.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, H02, H04, H05, S01, S02, S26, T02, T11 | RED → GREEN: `bun run --cwd apps/api test src/test/inventory/fg/fg.routes.test.ts src/test/inventory/fg/builder/builder.routes.test.ts`. Then `bun run --cwd apps/api build`, web `typecheck`. See N5 | T3, T4 |
| T6 | fe | api-client | `apps/web/src/features/inventory/fg/fg.service.ts`, `apps/web/src/features/inventory/fg/use.fg.ts`, `apps/web/src/test/inventory/fg/fg.service.test.ts`, `apps/web/src/test/inventory/fg/use.fg-trash.test.tsx` | `frontend-api-client`, `frontend-testing` | FA01, FA02, FQ01, FQ07, FT02 | RED → GREEN: `bun run --cwd apps/web test:logic src/test/inventory/fg/fg.service.test.ts src/test/inventory/fg/use.fg-trash.test.tsx`. See N6 | T1 |
| T7 | fe | ui | `apps/web/src/features/inventory/fg/components/table/row-actions.tsx`, `apps/web/src/features/inventory/fg/fg-trash-text.ts`, `apps/web/src/test/inventory/fg/fg-trash-dialog.test.tsx`, `apps/web/src/test/inventory/fg/fg-row-actions.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | FU01, FF08, DS-M03, DS-W04 | `bun run --cwd apps/web test:ui src/test/inventory/fg/fg-trash-dialog.test.tsx src/test/inventory/fg/fg-row-actions.test.tsx`. See N7 | T6 |
| T8 | fe | form, ui | `apps/web/src/features/inventory/fg/components/form/create.tsx`, `apps/web/src/features/inventory/fg/components/form/create-paired-rm-fields.tsx` (new), `apps/web/src/features/inventory/fg/fg.schema.ts`, `apps/web/src/test/inventory/fg/create-paired-rm.test.tsx` (new), `apps/web/src/test/inventory/fg/fg.schema.test.ts` | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-auth`, `frontend-testing` | FF01, FF02, FF03, FF05, FS01, DS-O02, DS-B01 | RED → GREEN: `bun run --cwd apps/web test:logic src/test/inventory/fg/fg.schema.test.ts` and `test:ui src/test/inventory/fg/create-paired-rm.test.tsx`. Then `visual: Tambah Produk with the three pair choices, delete dialog with the option` after browser approval. See N8 | T6 |
| T9 | docs | docs | `docs/modules/inventory/fg/`, `docs/prd/README.md`, `apps/api/docs/application/inventory/fg/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/testing/fg-paired-rm-fe-uit.md`, `docs/lessons/` (when an incident happened) | `module-documentation`, `lessons-learned` | H06, T11 | Links resolve; rows `implemented`; `bun run --cwd apps/api postman:validate`; `bun .agents/skills/lessons-learned/scripts/lessons.ts check`. Before the whole-branch CODE review | T5, T7, T8 |

T1 is the contract lock: one task, one commit, no Prisma change.

### Notes

- **N1 — T1 contract.** `RequestFGSchema` adds optional `paired_rm: RequestFGPairedRmSchema`. The FG update route builds its schema from `RequestFGSchema` with `.omit({ forecast_group: true })`: T5 adds `paired_rm` to that omit. `RequestFGBuilderSchema.fg` uses `RequestFGSchema.omit({ paired_rm: true })` (PC3). New `QueryFGDeleteSchema` = `{ trash_paired_rm: queryBool.default(true) }`. `ResponseFGDeleteSchema` adds optional `released_rm` (same shape as `paired_rm`, nullable). Tests: create with each mode, no pair, an RM slug in mode `NEW` fails; the builder `fg` refuses `paired_rm`; the delete query parses `"false"`, defaults true, refuses `"maybe"`; the delete response parses with and without `released_rm`. Grep `apps/web` for narrowings of `ResponseFGDeleteDTO` and `RequestFGDTO` first (L115).
- **N2 — T2 shared pair helper.** Move the body of `pair` after the FG lock into `pairRmInTx(tx, fg, body, actorEmail, access)` in `inventory/shared/pair-rm.shared.ts`: the RM checks (P2, P4, P5), the link or `createRMWithParams`, and the recipe item (P6, P7). It returns `{ rm_id, rm_barcode, created, recipe_item_added }`. `paired-rm.service.ts` keeps the FG lock, P1, the transaction options, the P2002 mapping, and the sheet job. No behavior change: the 38 paired-rm tests stay green without edits.
- **N3 — T3 create with a pair.** Inside the create transaction, after the FG row exists and before the grouping: when `paired_rm` is set, lock the new FG row (`lockPairForFg`), then `pairRmInTx` with the new FG (unit from `getOrCreateUnit`, PCS when absent). Map P2002 and lock conflicts as the pair route does (`throwPairWriteError`); `RM_BARCODE_TAKEN` details only with `inventory:rm:read`, so `create` takes the access flag. After commit, enqueue the RM sheet upsert when a pair was made. Cases: no pair (unchanged); `NEW` creates the RM and the recipe item; `EXISTING` links; an RM of another unit, a paired RM, an Others RM, and a taken barcode refuse with zero FG rows (AC18, PC1); a code over 50 characters with `NEW` refuses; two parallel creates that link the same RM: one FG is created, the other request fails and leaves no FG (T07).
- **N4 — T4 delete option.** `softDelete(slug, actorEmail, { trashPairedRm })`, default true: today's path. False: lock FG then the paired RM (live or trashed, `lockPairForFg`), clear `paired_fg_id`, remove its `RmAnchorGroupItem` (same helper as T5 of the earlier plan, `rm-trash.shared.ts`), skip T2, trash the FG. Result adds `released_rm` (`{ id, slug, barcode, name }` or null) and the removed anchor item. Cases: release keeps RM `deleted_at` null and `paired_fg_id` null (AC20); release of a trashed RM; an RM used by another FG recipe is released, no 409 (AB25); anchor item removed for MEMBER and ANCHOR; restore after a release restores only the FG and the RM keeps no pair (TD3); default true keeps the existing 17 trash tests green.
- **N5 — T5 endpoint.** Create: after validation, when `paired_rm` is set, check `inventory:rm:write`, `forecast:recipe:write`, and `inventory:rm:read` for mode `EXISTING` (one helper with the pair controller, A02); pass `canReadRm`. Log `Created FG <code>` plus the pair text of the pair controller (control characters removed). Update route: omit `paired_rm` (422 when sent). Delete: `validate("query", QueryFGDeleteSchema)`; log `; released paired RM <id> (<barcode or ->)` and the removed anchor item. Route tests: create with a pair 201 parsed; one 403 per missing key (AB23); update with `paired_rm` 422 (AB24); builder `fg.paired_rm` 422 (AB24); delete `trash_paired_rm=false` 200 with `released_rm`; `trash_paired_rm=maybe` 422 (AB26).
- **N6 — T6 web data.** `fgService.create` sends `paired_rm` when set. `softDelete(slug, { trashPairedRm })` sends `searchParams: { trash_paired_rm }`. The delete hook takes `{ slug, trashPairedRm }`; its toast names the trashed or the released RM; it keeps the FG and RM invalidation (and adds the recipe BOM refresh only if a release changes it: it does not). Tests: exact `apiFetch` calls (FQ07) and the toast text.
- **N7 — T7 delete dialog.** `row-actions.tsx` shows a shadcn `Checkbox` **Hapus RM pasangan juga** (default on) only when `paired_rm` is live, and resets it on each open. The description follows the checkbox (`fg-trash-text.ts`). UI tests: checkbox hidden without a live pair; default on sends true; off sends false and changes the text.
- **N8 — T8 create form.** Load `frontend-design` first. One component `create-paired-rm-fields.tsx` (under 400 lines) with a `SelectForm` of the three choices (DS-O02 allows a select for 2–12 options; `src/components/ui/` has no radio component and a new one would add `@radix-ui/react-radio-group`), `RmPicker` (`paired=false`, `showUnit`), and the proposal hook `useFGPairedRmProposal` with the typed code (debounced). The form schema extends the create schema with the choice field and converts it to `paired_rm` (FF02 converter). Gate the block with the pair keys (FS01). Map a pair error to the block (form root message). Tests: schema converter for the three choices; the block hidden without keys; `EXISTING` sends the picked slug; `NEW` sends `{ mode: "NEW" }`.

### Business rule → test map (L007)

| Rule, AC, or AB | Test |
|---|---|
| PC1, PC2, AC17, AC18 | T3 service; T8 UI |
| PC3, AB24 | T1 schema; T5 routes |
| AB23 | T5 routes |
| TD1, TD2, AC19, AC20, AB25 | T4 service; T5 routes; T7 UI |
| TD3 | T4 service |
| TD4 | T4 service; T5 routes; T6 hook |
| AB26 | T1 schema; T5 routes |

### Review and verification

Full tier: the `be` and `fe` tracks each run their security gate after their last task (T5, T8). Then the CODE review per track by `codex:gpt-6-luna` (effort medium), review cap 5, then the whole-branch CODE review. Then T9, then `branch-finish` §2. No DESIGN or PLAN review (roster). Finish: stop before push.

### Rollout note

No migration and no new key. Old clients keep their behavior: the delete query defaults to true, and `paired_rm` is optional.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | this session | `feature/fg-pair-create-delete-option` | `packages/shared/src/inventory/fg/fg.schema.ts`, its test, `packages/shared/src/inventory/fg/builder/builder.schema.ts`, its test | `apps/` |
| be | this session | same | `apps/api/src/modules/application/inventory/` (fg, shared), `apps/api/src/test/inventory/`, `docs/reviews/*fg-pair-create-delete*-be-security.md` | `apps/web/`, `packages/` (after T1) |
| fe | this session | same | `apps/web/src/features/inventory/fg/`, `apps/web/src/test/inventory/fg/`, `docs/reviews/*fg-pair-create-delete*-fe-security.md` | `apps/api/`, `packages/` |
| docs | this session, after T5, T7, T8 | same | `docs/modules/inventory/fg/`, `apps/api/docs/application/inventory/fg/`, Postman collection, `docs/testing/fg-paired-rm-fe-uit.md`, `docs/lessons/`, `docs/prd/README.md`, this plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `1` (Full execution), chosen by the user on 2026-11-12
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `none` (user decision 2026-11-12)
- Main executor (contract + be): `claude:claude-opus-5-5` (this session)
- Parallel executors (fe, be-<module>, or `none`): `none` (fe by this session)
- Code reviewer: `codex:gpt-6-luna` effort medium
- Review cap: 5 per stage
- Finish: stop before push
- GitHub tracking: `yes`
- Team mode: `solo`
- Contract SHA: `82f9cdbb`
- Fork SHA (track worktrees start here): `n/a` (inline, one worktree)
- Base commit: `7b597bcd` (plan approved; `origin/main` = `9628952e`)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): all tracks in this worktree: dev `flamboyan_fgpair` (`REDIS_DB` 13), test `flamboyan_fgpair_test` (`REDIS_DB` 14), recreated empty and migrated to `9628952e`, `dbsize` 0; API 3000, Vite 3001 (browser only after approval)

## GitHub

- Milestone: #17
- Issues: contract #281, be #282, fe #283, docs #284
- Branch cleanup: ask after merge (`delete_branch_on_merge` is off, `POLICY.md`)

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| roster | – | claude:claude-opus-5-5 | 9628952e | run shape inline; doc reviewer none; code reviewer codex:gpt-6-luna | 0 | Execution Context |
| design-approved | – | user | 8076524a | approval in chat | ok | docs/modules/inventory/fg/ PC1–PC3, TD1–TD4 |
| plan-approved | – | user | 53a8d2b3 | approval in chat, mode 1 | ok | milestone #17, issues #281–#284 |
| preflight | – | claude:claude-opus-5-5 | 7b597bcd | `createdb flamboyan_fgpair`, `createdb flamboyan_fgpair_test`; `prisma migrate deploy` on both; `prisma generate`; `redis-cli -n 13/14 dbsize` = 0 | 0 | Environment per track |
| task | T1 | claude:claude-opus-5-5 | df8bbaeb → 82f9cdbb | `bun test src/inventory/fg/` (RED 2 fail → 190 pass); shared `gate` 0; `check:parity` 0 error; `turbo typecheck @erp/api @erp/web` 3/3 | 0 | `QueryFGDeleteSchema` uses `zQueryBool` (the local lenient `queryBool` read `maybe` as false, which would release a pair); builder `fg.paired_rm` is `z.never().optional()` (the `fg` object is not strict, so an omit would strip, not refuse); one-line `fg.service.update` destructure of `paired_rm` in this commit to keep the API typecheck green (outside the contract track paths, flow §6.2 step 4); baseline before T1: 47 pass (paired-rm 26 + trash 17 + …; N2 said 38); no lesson |
| task | T2 | claude:claude-opus-5-5 | 82f9cdbb → T2 commit | refactor: `bun test src/test/inventory/fg/paired-rm/` 26 pass before and after, no test edit; `tsc --noEmit` | 0 | `pairRmInTx` and `throwPairRmError` in `inventory/shared/pair-rm.shared.ts`; no lesson |
| task | T3 | claude:claude-opus-5-5 | d2cf24d7 → T3 commit | `bun test src/test/inventory/fg/fg.create-pair.service.test.ts` (RED 5 fail → 6 pass); `src/test/inventory/fg/` 542 pass; `check:arch` 23 pass; `tsc --noEmit` | 0 | `create` stays a wrapper of the new `createWithOutcome(data, actor, access)` (the outcome feeds the T5 log); the create transaction gets `{ maxWait: 5_000, timeout: 15_000 }` as the pair route (security F1 of the earlier plan); no lesson |
| task | T4 | claude:claude-opus-5-5 | 5c89c62d → T4 commit | `bun test src/test/inventory/fg/fg.trash-paired-rm.service.test.ts` (RED 6 fail → 28 pass); `src/test/inventory/fg/ src/test/inventory/rm/` 930 pass; `tsc --noEmit` | 0 | `releaseRawMaterialPair` and a shared anchor item removal in `rm-trash.shared.ts`; the one exact `toEqual` of the old trash test gets `released_rm: null` (contract addition); a released live RM gets an RM sheet upsert; no lesson |
| task | T5 | claude:claude-opus-5-5 | 7772b61d → T5 commit | `bun test src/test/inventory/fg/fg.pair-create-delete.routes.test.ts` (RED 8 fail → 10 pass); `src/test/inventory/fg/` 559 pass; `tsc`; `check-conventions` 0 error (1 old warn); `check:arch` 23 pass; API `build`; web `typecheck` | 0 | route tests in a new file `fg.pair-create-delete.routes.test.ts` (the plan named `fg.routes.test.ts`); two exact delete-response asserts in `fg.routes.test.ts` get `released_rm: null`; `assertPairPerms`, `pairLogDetail`, `withoutControlChars` exported from `paired-rm.controller.ts` and reused by the FG create (A02); no lesson |
| security | be | claude:claude-opus-5-5 | 3950d756 | `backend-security-review` checklist; `bun run check:security` → `security-quality: PASS (23 changed files, 1 security scope(s))` | 0 findings | docs/reviews/2026-11-12-fg-pair-create-delete-be-security.md |
| review-CODE-be-r1 | – | codex:gpt-6-luna (medium) | 6804a4ee | `codex exec -s read-only`, 15 files | REVISE, 1 medium (S26) → accepted, fixed in be9b9e1e | docs/reviews/2026-11-12-fg-pair-create-delete-code-be-r1.md; L139 |
| review-CODE-be-r2 | – | codex:gpt-6-luna (medium) | be9b9e1e | `codex exec -s read-only`, fix diff only | APPROVED, 0 findings | docs/reviews/2026-11-12-fg-pair-create-delete-code-be-r2.md |
| task | T6 | claude:claude-opus-5-5 | 5bf23e33 → T6 commit | `test:logic src/test/inventory/fg/fg.service.test.ts src/test/inventory/fg/use.fg-trash.test.tsx` (RED 2 fail → GREEN); `test:logic src/test/inventory/fg` + `use.source-cache` 190 pass; `test:ui src/test/inventory/fg` 151 pass; web `typecheck` 0 | 0 | the delete hook now takes `{ slug, trashPairedRm? }`: `components/index.tsx` passes it (outside T6 Files, one line) and `src/test/forecast/rm/use.source-cache.test.tsx` uses the object form (L055); the service sends `trash_paired_rm` only when set; no lesson |
| task | T7 | claude:claude-opus-5-5 | f82148b3 → T7 commit | `test:ui src/test/inventory/fg/fg-trash-dialog.test.tsx` (RED 5 fail → GREEN); `test:ui src/test/inventory/fg src/test/components` 230 pass; web `typecheck` 0; verify-greps no hit | 0 | `ConfirmDialog` gets an optional `children` slot (`src/components/ui/dialog/dialog.confirm.tsx`, outside T7 Files; additive, other callers unchanged); without a live pair the dialog keeps the one-argument `onDelete(slug)` call (an old exact-arity test); no lesson |
| task | T8 | claude:claude-opus-5-5 | b87f7063 → T8 commit | `test:ui src/test/inventory/fg/create-paired-rm.test.tsx` (RED missing module → 10 pass); `test:ui src/test/inventory src/test/reports src/test/components` 421 pass; `test:logic src/test/inventory/fg` 184 pass; web `typecheck` 0; `check-conventions` 0 error; verify-greps no hit | 0 | the choice is a shadcn `Select` read from and written to `paired_rm`, not a `SelectForm` field (the choice is not a request field; no FE schema or converter change, so `fg.schema.ts` and its test stay as they are); a pair refusal (404, 409, 422 without details) goes to the block as a form error; three tests that render `CreateFGBody` mock the new block (L055); `visual:` pending browser approval; no lesson |
| security | fe | claude:claude-opus-5-5 | ae9fca4d | `frontend-security-review` checklist on `git diff 5bf23e33..69462d31 -- apps/web/src`; `bun run check:security` → `security-quality: PASS (44 changed files, 2 security scope(s))` | 0 findings | docs/reviews/2026-11-12-fg-pair-create-delete-fe-security.md |
| review-CODE-fe-r1 | – | codex:gpt-6-luna (medium) | bf27029e | `codex exec -s read-only`, 16 files | APPROVED, 1 low (PC3, update body type allows `paired_rm`) → disposition at the gate | docs/reviews/2026-11-12-fg-pair-create-delete-code-fe-r1.md |
| fix | fe F1 | claude:claude-opus-5-5 | 04e19878, 7fb6193f | web `tsc --noEmit` pass; `test:logic src/test/inventory/fg` 184 pass; `test:ui src/test/inventory/fg` 166 pass; `check:conventions` 0 error (1 old warn in `forecast/components/columns.tsx`) | 0 | user chose "fix"; `paired_rm` left out of the service and mutation update types, and dropped from the edit body (`edit.tsx`); no lesson (type drift found by review, same root as the T1 backend `update` destructure) |
| review-CODE-fe-r2 | – | codex:gpt-6-luna (medium) | 04e19878 | `codex exec -s read-only`, fix diff only | REVISE, 1 low (F1 rest in `use.fg.ts:95`) → fixed in 7fb6193f | docs/reviews/2026-11-12-fg-pair-create-delete-code-fe-r2.md |
| review-CODE-fe-r3 | – | codex:gpt-6-luna (medium) | 7fb6193f | `codex exec -s read-only`, fix diff only | APPROVED, 0 findings | docs/reviews/2026-11-12-fg-pair-create-delete-code-fe-r3.md |
| task | T9 | claude:claude-opus-5-5 | 8602353a | `bun run --cwd apps/api postman:validate` → `✓ JSON valid (627.2 KB)`; relative links of the changed docs resolve; `lessons.ts check` → ok (warns 26 active lessons, fold threshold 15) | 0 | module docs, api.md delete row, PRD row → implemented; legacy API doc pointer; Postman items "Create FG — With Paired RM" and "Soft Delete FG — Keep Paired RM"; UIT cases U-12 to U-18 Not run (browser check not approved); no lesson |
| review-CODE-branch-r1 | – | codex:gpt-6-luna (medium) | 53df5bd2 | `codex exec -s read-only`, 18 production files + tests in the diff, Postman, UIT, PRD | APPROVED, 1 low (docs: `ui.md` named `SelectForm`) → fixed in f30f3fb0 | docs/reviews/2026-11-12-fg-pair-create-delete-code-branch-r1.md; no lesson |
| review-CODE-branch-r2 | – | codex:gpt-6-luna (medium) | f30f3fb0 | `codex exec -s read-only`, fix diff only | APPROVED, 0 findings | docs/reviews/2026-11-12-fg-pair-create-delete-code-branch-r2.md |
| verify | be + fe | claude:claude-opus-5-5 | 18ed6e27 | backend-verify: bun, prisma, migrate, conventions, arch, typecheck, shared ✅; test ❌ 5280 pass, 1 fail (run 1 and run 2, each another test in `forecast/rm/note/note.service.test.ts`; the file passes 5 of 5 alone); parity ✅, web ✅, security ✅ `PASS (53 changed files, 2 security scope(s))`. frontend-verify: shared gate 1259 pass; `check` ✅ (tsc 0); test:logic 2583 pass; test:ui 1721 pass; build ✅; route tree tracked and clean; verify-greps no hit (439 added lines) | 1 (pre-existing flaky test outside the diff) | the RM note revision order ties on `changed_at` (millisecond) with a random UUID tie-breaker; not in this branch's diff; L140; the second run was cut by an Orca restart and run again |
| fix | forecast RM note order | claude:claude-opus-5-5 | ea9a67db | `bun test src/test/forecast/rm/note/note.service.test.ts` (RED: new tie test fails → 35 pass in `src/test/forecast/rm/note/`); `test:migration` 240 pass; backend-verify `prisma, migrate, conventions, arch, typecheck` ✅ and `test` 5282 pass 0 fail, `parity` ✅, `web` ✅, `security` ✅ `PASS (61 changed files, 2 security scope(s))` | 1 | user chose "fix here"; migration `20261112130000_rm_note_revision_seq` adds `seq` (data-preserving, sorts after `20261112090000`, L138); history and the test helper sort by `changed_at`, then `seq`; L140. `bun run test:setup` also applied the migration to the shared `flamboyan_test` (repeat of L091): reverted by hand (index, column, `_prisma_migrations` row; checked with psql); the `backend-verify` fix table still names `test:setup` without the worktree caveat (follow-up for the next fold) |
| visual | T8 + T7 | claude:claude-opus-5-5 | 380e00d9 → UIT commit | Playwright on the worktree database (seeded): U-12 to U-18 6 Pass, 1 Not run (U-16); network 201, 201, 422, 200, 200; DB checks; 390 px `scrollWidth` 390 | 0 | `docs/testing/fg-paired-rm-fe-uit.md`; screenshots `/tmp/fg-pcd/shots/` (scratch); no lesson |
| review-CODE-branch-r3 | – | codex:gpt-6-luna (medium) | 2db47af9 | `codex exec -s read-only`, diff 18ed6e27..2db47af9 (RM note order fix, docs) | APPROVED, 0 findings | docs/reviews/2026-11-12-fg-pair-create-delete-code-branch-r3.md |
