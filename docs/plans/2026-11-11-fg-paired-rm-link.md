# Plan: FG paired RM link

Date: 2026-11-11 · Branch: `feature/rm-fg-paired-link` (flow §2.0) · Tier: Full
Modules: [inventory/fg](../modules/inventory/fg/README.md) · legacy [FG](../../apps/api/docs/application/inventory/fg/README.md), [RM](../../apps/api/docs/application/inventory/rm/README.md)

## Change brief

Today only the FG builder creates a paired RM, at FG create. An existing FG without a paired RM cannot get one.
This change adds one FG endpoint and a **RM Pasangan** section in the Edit FG dialog. The user links an existing unpaired RM, or creates the RM from the FG data. The action adds the RM to the FG recipe with quantity 1 when it is missing (README P1–P10).
The pair must keep one unit, because the QC handover moves RM to FG one to one. So FG edit, RM edit, FG import, RM import, and the RM Others bulk action keep the pair invariant, and a constraint trigger backs it (README P11–P15).

Design: [README business rules](../modules/inventory/fg/README.md#business-rules), [api.md](../modules/inventory/fg/api.md#paired-rm-link), [flow.md](../modules/inventory/fg/flow.md#pair-an-fg-with-an-rm), [data.md](../modules/inventory/fg/data.md#pair-invariant-constraint), [ui.md](../modules/inventory/fg/ui.md#rm-pasangan-section). Design reviews r1–r5: `docs/reviews/2026-11-11-fg-paired-rm-design-r*.md`.

Non-goals: unpair, replace a pair, a bulk or automatic pair run, pairing from the RM dialog, suppliers for the new RM, a quantity other than 1, unit conversion, and a fix of pre-existing broken pairs (P15 stops the migration instead).

Data change: no column, index, or relation change. Inspected models: `RawMaterial.paired_fg_id` (unique, `apps/api/prisma/schema.prisma:846`), `RawMaterial.barcode` (unique), `FinishGood.unit_id`, `RawMaterial.unit_id`, `RawMaterial.is_others`, `FGRecipe`, `FGRecipeItem`. One migration adds only SQL: the P15 pre-check and the P14 constraint trigger (N1).

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | migration, shared contract | `apps/api/prisma/migrations/<ts>_fg_rm_pair_invariant/migration.sql` (new, by hand, L072), `packages/shared/src/inventory/fg/fg.schema.ts`, `packages/shared/src/inventory/fg/fg.schema.test.ts`, `packages/shared/src/inventory/rm/rm.schema.ts`, `packages/shared/src/inventory/rm/rm.schema.test.ts` | `backend-database`, `backend-endpoint`, `backend-testing` | D13, D14, H01, H02, H06, H07, G12 | One contract-lock commit (L111). RED → GREEN: `cd packages/shared && bun test src/inventory/fg/fg.schema.test.ts src/inventory/rm/rm.schema.test.ts`. From `apps/api`: `env DATABASE_URL=<dev url> bunx prisma migrate deploy`, `migrate status`, `bunx prisma generate`; same deploy on the test URL; `bunx prisma migrate diff` shows no schema drift (L014). Then `bun run --cwd packages/shared gate`, `bun run check:parity`. See N1, N2 | – |
| T2 | be | service (shared helper), migration test | `apps/api/src/lib/prisma-errors.ts`, `apps/api/src/test/lib/prisma-errors.test.ts`, `apps/api/src/modules/application/inventory/shared/pair-invariant.shared.ts` (new), `apps/api/src/test/inventory/pair-invariant.shared.test.ts` (new), `apps/api/src/test/migration/fg-rm-pair-invariant.migration.test.ts` (new) | `backend-database`, `backend-testing` | A02, D13, D14, T07 | RED → GREEN: `bun run --cwd apps/api test src/test/lib/prisma-errors.test.ts src/test/inventory/pair-invariant.shared.test.ts` fails first. `bun run --cwd apps/api test:migration` (AB22, trigger SQL cases of AB20, L021). See N3 | T1 |
| T3 | be | service | `apps/api/src/modules/application/inventory/fg/paired-rm/paired-rm.schema.ts` (new), `apps/api/src/modules/application/inventory/fg/paired-rm/paired-rm.service.ts` (new), `apps/api/src/test/inventory/fg/paired-rm/paired-rm.service.test.ts` (new) | `backend-module`, `backend-database`, `sheet-sync`, `backend-testing` | A02, A04, D03, D09, D12, D14, J02, T01, T04, T07, T11 | RED → GREEN: `bun run --cwd apps/api test src/test/inventory/fg/paired-rm/paired-rm.service.test.ts` fails first. Cases in N4 | T2 |
| T4 | be | endpoint | `apps/api/src/modules/application/inventory/fg/paired-rm/paired-rm.controller.ts` (new), `apps/api/src/modules/application/inventory/fg/paired-rm/paired-rm.route.ts` (new), `apps/api/src/modules/application/inventory/fg/fg.route.ts` (mount), `apps/api/src/test/inventory/fg/paired-rm/paired-rm.routes.test.ts` (new) | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, A05, H02, H04, H05, S01, S02, S06, S10, S26, T02, T11 | RED → GREEN: `bun run --cwd apps/api test src/test/inventory/fg/paired-rm/paired-rm.routes.test.ts`. 401; 413; one 403 per missing key; 404; 409 codes with parsed details; 422; 200 parsed by `ResponseFGSchema`; activity log. Then `bun run --cwd apps/api build`, `bun run --cwd apps/web typecheck`. See N5 | T3 |
| T5 | be | service, endpoint | `apps/api/src/modules/application/inventory/rm/rm.service.ts` (`buildRMWhere` only), `apps/api/src/test/inventory/rm/rm.service.test.ts`, `apps/api/src/test/inventory/rm/rm.routes.test.ts` | `backend-endpoint`, `backend-testing` | D09, D10, H06, T02 | RED → GREEN: `bun run --cwd apps/api test src/test/inventory/rm/rm.service.test.ts src/test/inventory/rm/rm.routes.test.ts`. `paired=false`, `paired=true`, exact `barcode` (also a trashed RM, not a part match), both with other filters. See N6 | T1 |
| T6 | be | service | `apps/api/src/modules/application/inventory/fg/fg.service.ts` (`update`), `apps/api/src/modules/application/inventory/rm/rm.service.ts` (`update`, `setForecastEligibility`), `apps/api/src/test/inventory/pair-invariant.writers.test.ts` (new) | `backend-database`, `backend-testing` | D13, D14, T07, T11 | RED → GREEN: `bun run --cwd apps/api test src/test/inventory/pair-invariant.writers.test.ts` fails first. Then `bun run --cwd apps/api test src/test/inventory/fg/ src/test/inventory/rm/`. Cases in N7 | T2, T5 |
| T7 | be | jobs (import) | `apps/api/src/modules/application/inventory/fg/import/import.service.ts`, `apps/api/src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts`, `apps/api/src/modules/application/inventory/rm/import/import.service.ts`, `apps/api/src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts`, `apps/api/src/test/inventory/fg/import/import.service.test.ts`, `apps/api/src/test/inventory/fg/import/import.worker.test.ts`, `apps/api/src/test/inventory/rm/import/import.service.test.ts`, `apps/api/src/test/inventory/rm/import/import.worker.test.ts` | `import-pipeline`, `backend-jobs`, `backend-database`, `backend-testing` | D13, D14, J01, T07 | RED → GREEN: `bun run --cwd apps/api test src/test/inventory/fg/import/ src/test/inventory/rm/import/` fails first on the new cases. Cases in N8 | T6 |
| T8 | fe | api-client | `apps/web/src/features/inventory/fg/fg.service.ts`, `apps/web/src/features/inventory/fg/use.fg.ts`, `apps/web/src/features/inventory/rm/rm.queries.ts`, `apps/web/src/features/inventory/rm/rm.schema.ts` (only when the form-only query type needs the new keys), `apps/web/src/test/inventory/fg/fg.service.test.ts`, `apps/web/src/test/inventory/fg/use.fg-paired-rm.test.tsx` (new) | `frontend-api-client`, `frontend-testing` | FA01, FA02, FQ01, FQ05, FQ07, FT02 | RED → GREEN: `bun run --cwd apps/web test:logic src/test/inventory/fg/fg.service.test.ts src/test/inventory/fg/use.fg-paired-rm.test.tsx`. See N9 | T1 |
| T9 | fe | ui, auth | `apps/web/src/features/inventory/fg/components/form/edit.tsx`, `apps/web/src/features/inventory/fg/components/form/paired-rm-section.tsx` (new), `apps/web/src/features/inventory/rm/components/rm-picker.tsx` (props for `paired`, unit label), `apps/web/src/test/inventory/fg/paired-rm-section.test.tsx` (new) | `frontend-design`, `frontend-ui`, `frontend-auth`, `frontend-forms`, `frontend-testing` | FS01, FU01, FU07, FF05, DS-N01, DS-N02 | `bun run --cwd apps/web test:ui src/test/inventory/fg/paired-rm-section.test.tsx`. Then `visual: Data Master → Daftar Produk → Edit FG, RM Pasangan section in all states` after browser approval. See N10 | T8 |
| T10 | fe | form | `apps/web/src/features/inventory/fg/components/form/edit.tsx`, `apps/web/src/features/inventory/rm/components/form/edit.tsx`, `apps/web/src/features/inventory/rm/use.rm.ts` (Others bulk error text only if needed), `apps/web/src/test/inventory/fg/edit-pair-unit-locked.test.tsx` (new), `apps/web/src/test/inventory/rm/components/form/edit.test.tsx` | `frontend-forms`, `frontend-testing` | FF03, FF05, FT02 | RED → GREEN: `bun run --cwd apps/web test:ui src/test/inventory/fg/edit-pair-unit-locked.test.tsx src/test/inventory/rm/components/form/edit.test.tsx`. 422 `PAIR_UNIT_LOCKED` shows on the unit field or on **Others**. See N11 | T8, T9 |
| T11 | docs | docs | `docs/modules/inventory/fg/` (README, api, data, flow, ui), `docs/prd/README.md`, `apps/api/docs/application/inventory/fg/README.md`, `apps/api/docs/application/inventory/rm/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/testing/fg-paired-rm-fe-uit.md` (new), `docs/lessons/` (when an incident happened) | `module-documentation`, `lessons-learned` | H06, T11 | Links resolve; rows `implemented`; `bun run --cwd apps/api postman:validate`; `bun .agents/skills/lessons-learned/scripts/lessons.ts check`. Runs after T7 and T10, before the last CODE review | T7, T10 |

T1 is the contract lock: one task, one commit (L111). It has a migration, but no `schema.prisma`
change, so the migration folder is written by hand (L072) and Prisma sees no drift.

### Notes

- **N1 — T1 migration.** One folder `<ts>_fg_rm_pair_invariant`. Step 1: count the pairs that break P11 (`raw_materials` join `finish_goods` on `paired_fg_id`: units differ, a unit is null, or `is_others`). Raise an exception with the count when it is not zero (P15, AB22), so the migration applies nothing. Step 2: one function `fg_rm_pair_invariant_check()` and two constraint triggers, after the PO charge trigger in `20261111050000_po_discount_constraints/migration.sql:22-76`. On `raw_materials` (after insert, after update of `unit_id`, `is_others`, `paired_fg_id`): when `paired_fg_id` is null, return. When `is_others`, raise. Read the FG with `FOR SHARE`, compare units, raise on a difference or a null. On `finish_goods` (after update of `unit_id`): read the paired RM with `FOR SHARE`, compare, raise. Raise `check_violation` with `CONSTRAINT = 'fg_rm_pair_invariant'`. Not deferrable: the service checks under the lock first (P13), the trigger is the backstop. Down path: none (Prisma has no down migrations); the plan's Rollout note covers it.
- **N2 — T1 shared contract.** In `fg.schema.ts`: `RequestFGPairedRmSchema`, a strict discriminated union on `mode`: `EXISTING` with `rm_slug`, or `NEW` with no other field. Its DTO. Code constants `FG_ALREADY_PAIRED`, `RM_ALREADY_PAIRED`, `RM_BARCODE_TAKEN`, `PAIR_UNIT_MISMATCH`, `PAIR_UNIT_LOCKED`. `RMBarcodeTakenDetailsSchema` = `{ rm_slug, rm_name, is_deleted }`. The response stays `ResponseFGSchema`. In `rm.schema.ts`: `QueryRMSchema` adds optional `paired` (`queryBool`) and optional `barcode` (trimmed string, max 50). `ResponseRMSchema` adds optional `is_paired` (boolean, additive, H06): true when `paired_fg_id` is set, also when that FG is in Trash. `paired_fg` keeps its meaning (null for a trashed FG; the PO destination reads it). Tests: both modes parse; an extra field, an unknown mode, and `rm_slug` in mode `NEW` fail; both query keys parse and an over-long barcode fails; a response with and without `is_paired` parses. Grep `apps/web` for narrowings of the RM query type before the commit (L115).
- **N3 — T2 helpers.** `prisma-errors.ts`: `isPrismaCheckViolationOn(err, constraint)` for SQLSTATE 23514 with that constraint name, through P2010 and the ORM error shape of a trigger exception. Read the real error shape in a probe in `/tmp/fg-paired-rm/` first. `pair-invariant.shared.ts`, used by every writer: `lockPairForFg(tx, fgId)` (FG row FOR UPDATE, then the paired RM row FOR UPDATE, read after the lock, L045); `lockPairForRm(tx, rmId)` (read `paired_fg_id` without a lock, lock that FG, lock the RM, check that `paired_fg_id` did not change, else retry once and then 409); `lockPairsForImport(tx, fgIds, rmIds)` (FG rows in id order, then RM rows in id order); `assertPairUnits(fgUnitId, rmUnitId, rmIsOthers)` that throws the 422 `PAIR_UNIT_LOCKED` with the unit or the Others message; and `mapPairInvariantError(err)` that maps the trigger `check_violation` to the same 422 and a lock conflict to 409 `CONFLICT` (P10). Migration test (L021, real migrated tables): direct SQL updates of an FG unit, an RM unit, and RM `is_others` on a pair fail with 23514; a direct SQL insert of an RM with `paired_fg_id` and another unit, a null unit, or `is_others` fails with 23514; on an unpaired row the updates and the insert pass; a second connection that holds the FG row makes an RM unit update wait, then fail (L036, L042); the P15 pre-check raises on a seeded broken pair when the migration SQL runs again in a transaction that rolls back.
- **N4 — T3 pair service.** One transaction (P8). `lockPairForFg` on the live FG by slug (404). FG has a paired RM, live or in Trash → 409 `FG_ALREADY_PAIRED` (P1). Mode `EXISTING`: lock the RM by slug (404 when missing or in Trash), `is_others` → 422, `paired_fg_id` set → 409 `RM_ALREADY_PAIRED`, unit differs or null → 422 `PAIR_UNIT_MISMATCH` (P2). Then set `paired_fg_id`. Mode `NEW`: FG unit null, or code over 50 characters → 422 (P4). An RM with barcode = FG code, live or in Trash → 409 `RM_BARCODE_TAKEN` with details for the controller (P5). Else `createRMWithParams` with FG name, FG unit name, barcode = FG code, `is_others: false`, `paired_fg_id` (P4). Then the recipe (P6): when no `FGRecipeItem` has this FG and RM, call `assertNotOpenProdevMember` (P7), upsert `FGRecipe`, create one item with quantity 1 and `use_size_calc: false`. Map P2002 on `paired_fg_id` → 409 `RM_ALREADY_PAIRED` or `FG_ALREADY_PAIRED`, on `barcode` → 409 `RM_BARCODE_TAKEN`, and a lock conflict → 409 (P10). After commit: enqueue the RM sheet upsert. Return the FG through `FG_INCLUDE`, plus `{ rm_id, rm_barcode, created, recipe_item_added }` for the log. Test cases: AC8 link with recipe add; AC9 create; AC10 another RM; existing recipe item stays unchanged; recipe created when absent; each refusal of P1, P2, P4, P5, P7 with zero rows written; AB12 two FG pair one RM in parallel (held lock); AB13 double submit of `NEW`; AB15 deadlock mapping with a stubbed 40P01; sheet job spy.
- **N5 — T4 endpoint.** `POST /:slug/paired-rm` under the FG route, before any `/:slug` catch-all. `requirePerm(inventory:fg:write)`, `bodyLimit` of 4 KiB with `PayloadTooLargeError` (S06, after the report routes in `fg.route.ts:42`), `validate("param")`, `validate("json", RequestFGPairedRmSchema)`. The controller checks `inventory:rm:write` and `forecast:recipe:write`, and `inventory:rm:read` for mode `EXISTING`, after validation, with the builder pattern (`builder.controller.ts:15`). It sends `RM_BARCODE_TAKEN` details only when the caller has `inventory:rm:read` (H04, AB18). `sendSuccess(c, fg, 200)`. Activity log `UPDATE`: `Paired FG <code> with RM <rm id> (<barcode or ->)`, plus `; created RM` and `; added to recipe`, with control characters (U+0000–U+001F, U+007F) removed from code and barcode (S26, AB19). Route tests: 401; 413 for a body over 4 KiB before validation; 403 for each missing key (four cases); 404; each 409 with details parsed by the shared schema; 422 for an extra field and for a unit mismatch; 200 parsed with `ResponseFGSchema` and `paired_rm` set; a CR/LF code leaves no control character in the stored log.
- **N6 — T5 RM list filters.** `mapResponse` sets `is_paired` from `paired_fg_id` (no extra query). `buildRMWhere`: `paired === false` → `paired_fg_id: null`; `paired === true` → not null. `barcode` → `barcode` equals the value, and the trash filter is ignored for this key (a barcode is unique, at most one row). No new query per row (D09). Test: an RM paired to an FG in Trash returns `is_paired: true` and `paired_fg: null`.
- **N7 — T6 writers.** FG `update`: when `unit` is in the body and the FG has a paired RM, call `lockPairForFg` after the existing `lockFGRow` (keep the grouping lock order, `fg.service.ts:350-355`), then `assertPairUnits`. RM `update`: when `unit` or `is_others` is in the body, use `lockPairForRm` in place of the plain RM lock, then `assertPairUnits`. Keep the supplier advisory lock first (BR18, `rm.service.ts:200`). `setForecastEligibility`: keep the RM lock; when `isOthers` is true and any locked RM has `paired_fg_id`, throw 422 `PAIR_UNIT_LOCKED` with the Others message, no FG lock (P13, AB21). All three wrap the trigger error with `mapPairInvariantError`. Test cases: AC14 both messages; a same-unit save passes; an unpaired FG and RM change units freely; a builder pair is guarded too; a save that makes a pair consistent passes (the P15 fix path); AB20 FG edit and RM edit in parallel with a held lock: one 200, one 422 or 409; AB21 bulk Others on a paired RM: 422, no row changed.
- **N8 — T7 imports.** Preview: for each row that matches an existing FG or RM with a pair, compare the new unit (and RM Others) with the pair; add the row error `Unit tidak bisa diubah: produk ini punya pasangan FG/RM` or `RM pasangan FG tidak bisa dijadikan Others`. One query for all pairs of the file, not one per row (D09). Execute in the worker: lock with `lockPairsForImport` before the current row locks (RM import today locks RM first at `rm/import/bulk/bulk.upsert.ts:25`; move the paired FG lock before it), check again, and skip a row that now breaks P11 with the same row error (AB17). The other rows continue. Test cases: AC15 preview error; the unit changes between preview and execute (AB17); an unpaired row imports; a same-unit paired row imports.
- **N9 — T8 web data.** `fg.service.ts`: `pairRm(slug, body)` with `apiFetch` POST, typed by the shared DTOs. `use.fg.ts`: `useActionFGPairRm` declares `<ResponseFGDTO, ApiClientError, RequestFGPairedRmDTO>`; on success it calls the existing FG `invalidate()` (FG, recipe BOM, forecast) and `invalidateRawMaterialListQueries`. `rm.queries.ts`: a query factory for the proposal (`barcode=<FG code>`, `take=1`, `skipToken` without `inventory:rm:read` or when the FG code has more than 50 characters, the `QueryRMSchema` barcode limit) and the picker options with `paired=false`. Tests: the exact `apiFetch` call list (FQ07), the invalidation spy, and `skipToken` without the read key and for a 51-character FG code (no request).
- **N10 — T9 RM Pasangan section.** Load `frontend-design` first for the placement in the Edit FG dialog, the button emphasis, and the message channel. One component `paired-rm-section.tsx`, under 400 lines, rendered by `edit.tsx`. States from `ui.md`: paired (read only, **Di Trash** badge), no RM with the barcode (create), eligible RM (propose **Hubungkan**), ineligible RM (name and reason; paired = `is_paired`, with the FG code from `paired_fg` or **FG di Trash** when it is null), picker with `paired=false`, `is_others=false`, and the RM unit. **Buat RM dari FG** disabled with a hint for a missing unit or a code over 50 characters. For a code over 50 characters there is no proposal; the picker stays. `ConfirmDialog` before each write. `<Can>` gating: actions need `inventory:rm:write` and `forecast:recipe:write`; proposal, picker, and **Hubungkan** also need `inventory:rm:read`. UI tests: each state, each gate (AC11, AC12, AC13, AC16), the 51-character code state (no proposal, picker shown, create disabled with its hint), an RM paired to an FG in Trash (reason shown, no link, no create), and the confirm text. Grep tests and screens that render `edit.tsx` before the change (L055).
- **N11 — T10 edit dialogs.** Map the 422 `PAIR_UNIT_LOCKED` to the unit field, or to **Others** in the RM dialog, through `handleApiFormError` with the server message. When the server sends no field path, the form maps the code to the field. The RM Others bulk action shows the server message in the existing error toast.

### Business rule → test map (L007)

| Rule, AC, or AB | Test |
|---|---|
| P1, AB13 | T3 `FG_ALREADY_PAIRED`; T3 double submit |
| P2, AB14, AB16 | T3 refusals; T4 422 unit mismatch |
| P3 | T5 exact barcode filter; T9 proposal state |
| P4, P5, AB18 | T3 create and refusals; T4 details only with `inventory:rm:read` |
| P6, P7 | T3 recipe add, existing item kept, Prodev refusal |
| P8, P10, AB15 | T3 rollback cases; T3 and T6 lock conflict mapping |
| P9, AC11 | T9 read-only state |
| P11, P12, AC14, AC15, AB17 | T6 writers; T7 imports; T10 field mapping |
| P13, AB20, AB21 | T2 helper tests; T6 race and bulk Others |
| P14 | T2 migration test (direct SQL, held lock) |
| P15, AB22 | T2 migration test of the pre-check |
| AB10, AB11, AB19 | T4 route tests |
| AC8, AC9, AC10 | T3 service; T9 UI; UIT document |
| AC12, AC13, AC16 | T9 UI tests |

### Review and verification

Full tier: the `be` and `fe` tracks each run their security gate after their last task (T7, T10) and write the evidence file in `docs/reviews/`.
Then the CODE review per track by `codex:gpt-6-luna`, review cap 5. Then T11, then `branch-finish` §2 with the final `backend-verify` and `frontend-verify`.
Finish: stop before push.

### Rollout note

Constraint for the deploy, not a step for this session (the user owns the deploy).
Before the deploy, count the production pairs that break P11 with the N1 step-1 query. When the count is not zero, the migration stops and applies nothing.
Fix those pairs first in the FG or RM edit dialog on the old version: set the same unit on both sides, and clear Others on the RM.
After the deploy, unit changes of a paired FG or RM are refused. An operator who needs another unit for a pair has no unpair action in this version.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | this session | `feature/rm-fg-paired-link` (this worktree) | `apps/api/prisma/migrations/<ts>_fg_rm_pair_invariant/`, `packages/shared/src/inventory/fg/fg.schema.ts`, `packages/shared/src/inventory/fg/fg.schema.test.ts`, `packages/shared/src/inventory/rm/rm.schema.ts`, `packages/shared/src/inventory/rm/rm.schema.test.ts` | `apps/api/src/`, `apps/web/`, `apps/api/prisma/schema.prisma` |
| be | this session | `feature/rm-fg-paired-link` | `apps/api/src/lib/prisma-errors.ts`, `apps/api/src/modules/application/inventory/` (fg, rm, shared), `apps/api/src/test/lib/prisma-errors.test.ts`, `apps/api/src/test/inventory/`, `apps/api/src/test/migration/fg-rm-pair-invariant.migration.test.ts`, `docs/reviews/*fg-paired-rm*-be-security.md` | `apps/web/`, `packages/` (after T1) |
| fe | this session | `feature/rm-fg-paired-link` | `apps/web/src/features/inventory/fg/`, `apps/web/src/features/inventory/rm/` (`rm.queries.ts`, `rm.schema.ts`, `rm-picker.tsx`, `components/form/edit.tsx`, `use.rm.ts`), `apps/web/src/test/inventory/`, `docs/reviews/*fg-paired-rm*-fe-security.md` | `apps/api/`, `packages/` |
| docs | this session, after T7 and T10 | `feature/rm-fg-paired-link` | `docs/modules/inventory/fg/`, `apps/api/docs/application/inventory/`, Postman collection, `docs/testing/fg-paired-rm-fe-uit.md`, `docs/lessons/`, `docs/prd/README.md`, this plan's ledger | `apps/*/src/`, `packages/` |

Inline run: one session builds the tracks in task order, so the tracks share one branch but no
task writes another track's paths.

## Execution Context

- Execution mode: `1` (Full execution), chosen by the user on 2026-11-11
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna` effort high
- Main executor (contract + be): `claude:claude-opus-5-5` (this session)
- Parallel executors (fe, be-<module>, or `none`): `none` (fe by this session)
- Code reviewer: `codex:gpt-6-luna` effort medium
- Review cap: 5 per stage
- Finish: stop before push
- GitHub tracking: `yes`
- Team mode: `solo`
- Contract SHA: `PENDING`
- Fork SHA (track worktrees start here): `n/a` (inline, one worktree)
- Base commit: `5b533241` (plan approved; `origin/main` = `79698fa0`)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): all tracks in this worktree: dev `flamboyan_fgpair` (`REDIS_DB` 13), test `flamboyan_fgpair_test` (`REDIS_DB` 14), both `dbsize` 0 at preflight, migrated to `79698fa0`; API 3000, Vite 3001 (browser checks only after approval)

## GitHub

- Milestone: #16
- Issues: contract #271, be #272, fe #273, docs #274
- Branch cleanup: ask after merge (`delete_branch_on_merge` is off, `POLICY.md`)

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| roster | – | claude:claude-opus-5-5 | 85391a71 | CLIs: claude 2.1.311, codex 0.167.0, agy 1.5.4, opencode 2.0.27; run shape inline | 0 | this plan, Execution Context |
| review-DESIGN-r1 | – | codex:gpt-6-luna (high) | 079d68b1 | `codex exec -s read-only` | REVISE, 1 high + 3 medium → all accepted | docs/reviews/2026-11-11-fg-paired-rm-design-r1.md |
| review-DESIGN-r2 | – | codex:gpt-6-luna (high) | f73220d9 | `codex exec -s read-only` | REVISE, 1 high + 2 medium + 1 low → all accepted (F1 by user decision) | docs/reviews/2026-11-11-fg-paired-rm-design-r2.md |
| review-DESIGN-r3 | – | codex:gpt-6-luna (high) | 238eb734 | `codex exec -s read-only` | REVISE, 1 high + 1 low → all accepted | docs/reviews/2026-11-11-fg-paired-rm-design-r3.md |
| review-DESIGN-r4 | – | codex:gpt-6-luna (high) | 2ef95b2e | `codex exec -s read-only` | REVISE, 2 high + 1 medium → all accepted | docs/reviews/2026-11-11-fg-paired-rm-design-r4.md |
| review-DESIGN-r5 | – | codex:gpt-6-luna (high) | b8871deb | `codex exec -s read-only` | APPROVED, 0 high/medium; 1 low fixed in f9d6645d | docs/reviews/2026-11-11-fg-paired-rm-design-r5.md |
| design-approved | – | user | 1912b598 | approval in chat | ok | PRD row `designed` |
| review-PLAN-r1 | – | codex:gpt-6-luna (high) | 01f9fa95 | `codex exec -s read-only` | REVISE, 3 medium → all accepted | docs/reviews/2026-11-11-fg-paired-rm-plan-r1.md |
| review-PLAN-r2 | – | codex:gpt-6-luna (high) | 7de0ae3b | `codex exec -s read-only` | REVISE, 2 medium → all accepted | docs/reviews/2026-11-11-fg-paired-rm-plan-r2.md |
| review-PLAN-r3 | – | codex:gpt-6-luna (high) | 612a2f6e | `codex exec -s read-only` | APPROVED, 0 high/medium; 1 low fixed in the next commit | docs/reviews/2026-11-11-fg-paired-rm-plan-r3.md |
| plan-approved | – | user | b1b91347 | approval in chat, mode 1 | ok | milestone #16, issues #271–#274 |
| preflight | – | claude:claude-opus-5-5 | 5b533241 | `createdb flamboyan_fgpair`, `createdb flamboyan_fgpair_test`; `prisma migrate deploy` on both; `prisma generate`; `redis-cli -n 13/14 dbsize` = 0 | 0 | Environment per track |
