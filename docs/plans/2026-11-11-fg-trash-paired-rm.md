# Plan: FG trash moves its paired RM

Date: 2026-11-11 · Branch: `feature/fg-trash-paired-rm` (flow §2.0) · Tier: Standard
Modules: [inventory/fg](../modules/inventory/fg/README.md) · legacy [FG](../../apps/api/docs/application/inventory/fg/README.md), [RM](../../apps/api/docs/application/inventory/rm/README.md)

## Change brief

A soft delete of an FG writes only `finish_goods.deleted_at`. Its paired RM (`raw_materials.paired_fg_id`) stays live.
The RM still shows in the RM list and the RM forecast list, and it can still get a purchase recommendation.
After this change, an FG soft delete also soft deletes its live paired RM in the same transaction.
An FG restore also restores its trashed paired RM, in one transaction.
The FG list row carries the paired RM, so the delete and restore confirm dialogs name the RM that moves with the FG.

Non-goals: no change to RM delete (an RM delete does not trash its FG). No change to FG purge (`clean`), RM `clean`, or RM `forceDelete`. No bulk delete.

### Decisions (fixed by the user)

| ID | Decision |
|---|---|
| D1 | `inventory:fg:delete` is enough to trash the paired RM. Restore keeps `inventory:fg:write`. No new permission key. The activity log names the RM. |
| D2 | If another live FG has the paired RM in its recipe, refuse with 409 `FG_PAIRED_RM_IN_USE` and list those FG codes. Nothing is written. |
| D3 | If the paired RM is already in trash, delete only the FG. The response has `paired_rm: null`. |
| D4 | FG restore also restores the paired RM when it is in trash, whoever trashed it. |
| D5 | The paired RM's anchor group item is removed, the same as a direct RM delete (anchor group BR18). |

### Design note

- **Approach.** Move the RM trash and restore row logic into `inventory/shared/rm-trash.shared.ts`. `rm.service` and `fg.service` both call it. `fg.service` never imports `rm.service` (A02).
- **Permissions.** Unchanged (D1). The routes keep `requirePerm(PERMISSIONS.inventory.fgDelete)` and `fgWrite`.
- **Data change.** None. Inspected models: `FinishGood.paired_rm` (relation `FGPairedRM`, `schema.prisma:401`), `RawMaterial.paired_fg_id` (unique, `schema.prisma:839`), `FGRecipeItem.rm_id` (`schema.prisma:617`), `RmAnchorGroupItem.rm_id` (unique). No migration (flow §6.2 step 1).
- **Contract change.** `ResponseFGSchema` gets `paired_rm: { slug, barcode, name, is_deleted } | null`. New `ResponseFGDeleteSchema` = `{ slug, paired_rm: { slug, barcode, name } | null }`. New `FG_PAIRED_RM_IN_USE` code and its details schema (N1).
- **Accepted risk (kept on purpose).** A paired RM with stock or an open PO goes to trash with its FG. A direct RM delete has no stock or PO guard today either. This plan keeps that behavior and adds no guard.
- **Accepted behavior.** An FG restore does not put the RM back into its anchor group. A direct RM restore does not do that either (anchor group BR18).

### Codebase findings (`docs/conventions/discovery.md` §5)

| Finding | Source | Confidence |
|---|---|---|
| FG `softDelete` locks the FG row (`lockFGRow`, live only), checks the Prodev guard, and writes `deleted_at`. It does not touch the RM. | `apps/api/src/modules/application/inventory/fg/fg.service.ts:529-544` | [Certain] |
| FG `restore` is one `prisma.finishGood.update` outside a transaction and maps P2025 to 404. | `fg.service.ts:546-563` | [Certain] |
| RM `softDelete` locks the row FOR UPDATE first, reads after (anchor group D14), writes `deleted_at`, deletes the anchor group item, and enqueues the RM sheet delete after commit. | `apps/api/src/modules/application/inventory/rm/rm.service.ts:287-316` | [Certain] |
| RM `restore` writes `deleted_at = null` and enqueues the RM sheet upsert. It has no lock and no transaction. | `rm.service.ts:318-333` | [Certain] |
| The FG controller answers delete with `{ slug }` and logs `Soft deleted FG <slug>`. The RM controller logs the removed anchor group item. | `fg.controller.ts:87-101`, `rm.controller.ts:62-80` | [Certain] |
| `fg/builder/builder.service.ts` already imports `enqueueRMSheetSync` from `rm/sheet/sheet.queue.ts`. A shared helper in `inventory/shared/` may do the same. | `builder.service.ts:19` | [Certain] |
| `mapFGResponse` and `FG_INCLUDE` also feed the FG builder response (`ResponseFGBuilderSchema.fg`). The integration catalog picks fields from `ResponseFGSchema`, so `paired_rm` does not reach it. | `builder.service.ts:12,229,242`, `packages/shared/src/integration/catalog/fg/fg.schema.ts:5` | [Certain] |
| Lock order FG → RM: recipe save (`recipe.service.ts:168-180`), recipe import (`bulk.upsert.ts:60-75`), and Prodev (`prodev.lock.shared.ts:53`, `projection.service.ts:350`) lock FG rows first and RM rows after. | listed files | [Certain] |
| Lock order RM → FG: PO submit and approve lock RM rows FOR UPDATE, then paired FG rows FOR SHARE (`po.service.ts:1160-1188`). See N3. | `po.service.ts` | [Certain] |
| `isPrismaSerializationError` detects SQLSTATE 40001 and 40P01. No route maps it today, so a deadlock answers 500. | `apps/api/src/lib/prisma-errors.ts:57-64` | [Certain] |
| The web FG `invalidate()` refreshes `inventory.fg`, `master.fg`, `forecast`, and the recipe BOM keys. It does not refresh `inventory.rm`, `["inventory","issuance","rm"]`, or `forecast-rm`. `use.rm.ts` repeats those three RM keys twice. | `apps/web/src/features/inventory/fg/use.fg.ts:119-124`, `apps/web/src/features/inventory/rm/use.rm.ts:66-70,101-105` | [Certain] |
| The delete and restore confirm dialogs are in the FG table actions column. | `apps/web/src/features/inventory/fg/components/table/columns.tsx:333-393` | [Certain] |
| Lessons that apply: L036 and L042 (race test with a held lock), L045 (check after lock), L061 (fit every writer into one lock order), L111 (one contract commit). | `docs/lessons/README.md` | [Certain] |

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | shared contract | `packages/shared/src/inventory/fg/fg.schema.ts`, `packages/shared/src/inventory/fg/fg.schema.test.ts` | `backend-endpoint`, `backend-testing` | H01, H06, H07, G12 | RED → GREEN: `cd packages/shared && bun test src/inventory/fg/fg.schema.test.ts`. Then `bun run --cwd packages/shared gate` and `bun run check:parity`. One commit (L111). See N1 | – |
| T2 | be | service (shared helper) | `apps/api/src/modules/application/inventory/shared/rm-trash.shared.ts` (new), `apps/api/src/modules/application/inventory/rm/rm.service.ts`, `apps/api/src/test/inventory/rm/rm.service.test.ts`, `apps/api/src/test/inventory/rm/rm.service.sheet-hook.test.ts` | `backend-database`, `backend-testing` | A02, A04, D03, D14, J02 | Refactor: `bun run --cwd apps/api test src/test/inventory/rm/` green before and after. RM delete and restore keep their responses, anchor item removal, and sheet jobs. See N2 | T1 |
| T3 | be | service | `apps/api/src/modules/application/inventory/fg/fg.service.ts`, `apps/api/src/test/inventory/fg/fg.trash-paired-rm.service.test.ts` (new), `apps/api/src/test/inventory/fg/fg.service.test.ts`, `apps/api/src/test/inventory/fg/fg.filters.test.ts`, `apps/api/src/test/inventory/fg/fg.service.sheet-hook.test.ts`, `apps/api/src/test/inventory/fg/builder/` (fixture only); `apps/api/src/lib/prisma-errors.ts`, `apps/api/src/test/lib/prisma-errors.test.ts` | `backend-database`, `backend-testing` | A04, D03, D04, D09, D14, T01, T04, T07 | RED → GREEN: `bun run --cwd apps/api test src/test/inventory/fg/fg.trash-paired-rm.service.test.ts` fails first. Cases in N3 and N4, and the list case in N3 (one FG and many FG). Then `bun run --cwd apps/api test src/test/inventory/fg/` | T2 |
| T4 | be | endpoint | `apps/api/src/modules/application/inventory/fg/fg.controller.ts`, `apps/api/src/test/inventory/fg/fg.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, A05, H02, H05, S01, S02, T02, T11 | RED → GREEN: `bun run --cwd apps/api test src/test/inventory/fg/fg.routes.test.ts`. 401, 403, 404, 409 with parsed details, 200 parsed with `ResponseFGDeleteSchema` and `ResponseFGSchema`, activity text names the RM. Then `bun run --cwd apps/api build` and `bun run --cwd apps/web typecheck`. See N5 | T3 |
| T5 | fe | api-client | `apps/web/src/features/inventory/fg/fg.service.ts`, `apps/web/src/features/inventory/fg/use.fg.ts`, `apps/web/src/lib/rm-cache.ts` (new), `apps/web/src/features/inventory/rm/use.rm.ts`, `apps/web/src/test/inventory/fg/fg.service.test.ts`, `apps/web/src/test/inventory/fg/use.fg-trash.test.tsx` (new), `apps/web/src/test/inventory/fg/fg-grouping-fixture.ts` and other `ResponseFGDTO` fixtures under `apps/web/src/test/` | `frontend-api-client`, `frontend-testing` | FA01, FA02, FQ01, FQ05, FT02 | RED → GREEN: `bun run --cwd apps/web test:logic src/test/inventory/fg/fg.service.test.ts src/test/inventory/fg/use.fg-trash.test.tsx`. Delete returns `ResponseFGDeleteDTO`; delete and restore invalidate FG and RM keys. See N6 | T1 |
| T6 | fe | ui | `apps/web/src/features/inventory/fg/components/table/columns.tsx`, `apps/web/src/test/inventory/fg/fg-trash-dialog.test.tsx` (new) | `frontend-ui`, `frontend-testing` | FU01, FU07, DS-N02 | `bun run --cwd apps/web test:ui src/test/inventory/fg/fg-trash-dialog.test.tsx`. Then `visual: Data Master → Daftar Produk, delete and Trash restore dialogs` after browser approval. See N7 | T5 |
| T7 | docs | docs | `docs/modules/inventory/fg/` (README, data, flow, api, ui), `apps/api/docs/application/inventory/fg/README.md`, `apps/api/docs/application/inventory/rm/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/testing/fg-trash-paired-rm-fe-uit.md` (new), `docs/lessons/` (new lesson) | `module-documentation`, `lessons-learned` | H06, T11 | Links resolve; rows `implemented`; `bun run --cwd apps/api postman:validate`; `bun .agents/skills/lessons-learned/scripts/lessons.ts check`. Runs after the merge and before the whole-branch CODE review | T4, T6 |

T1 is the contract lock: one task, one commit. No Prisma change, so T1 has no migration.
Standard tier skips O4, but the `fe` track types against T1. So the main executor runs T1 in the
feature worktree first, and both tracks fork from the T1 commit (`Fork SHA`).

### Notes

- **N1 — T1 contract.** Add `paired_rm` to `ResponseFGSchema` as a nullable object: `slug`, `barcode` (nullable), `name`, `is_deleted`. Add `ResponseFGDeleteSchema` and its DTO. Add the `FG_PAIRED_RM_IN_USE` code constant and `FGPairedRmInUseDetailsSchema` = `{ rm_slug, fg_codes (max 20, sorted), total }`, after the `FG_BULK_STATUS_BLOCKED` pattern. Tests parse a row with and without `paired_rm`, the delete response with `paired_rm: null`, and the details shape.
- **N2 — T2 helper.** Export two transaction functions and one post-commit function. `trashRawMaterial(tx, rmId, actorEmail)` locks the row FOR UPDATE first and reads after (D14). It writes `deleted_at` and `updated_by`, then removes the anchor group item and returns it. `restoreRawMaterial(tx, rmId, actorEmail)` locks the row and clears `deleted_at`. `enqueueRawMaterialTrashSync(...)` runs after commit and enqueues the RM sheet `delete` or `upsert`. RM `restore` moves into a transaction; its 400 and 404 stay. No behavior change for a direct RM delete or restore.
- **N3 — T3 FG delete (D1, D2, D3, D5).** Load `paired_rm` through `FG_INCLUDE` (`paired_rm: { select: slug, barcode, name, deleted_at }`). `list` already reads the page with one `findMany` and `include`, so Prisma loads the relation with one batched query for the page, not one per row (D09). `detail`, `restore`, and the builder get it from the same include. A list test with three FG (live RM, trashed RM, no RM) checks each `paired_rm`, and `is_deleted`. In one transaction: `lockFGRow` (live) → Prodev guard → `SELECT … FROM raw_materials WHERE paired_fg_id = <fg id> FOR UPDATE` (the lock re-checks the row, so no stale read, L045) → when the RM is live, read the live FG other than this FG whose recipe holds the RM. If any exist, throw `ConflictError` with code `FG_PAIRED_RM_IN_USE` and the details from N1. The message lists the codes too: `RM pasangan "<rm name>" dipakai di resep FG lain: <code>, <code> (dan <n> lainnya). Hapus RM dari resep itu dulu.` (the first 20 codes, sorted; the suffix only when more exist) → write the FG → `trashRawMaterial`. After commit: enqueue the FG sheet delete and the RM sheet delete. Return `{ slug, paired_rm, removed_anchor_group_item }`. Lock order FG → RM matches recipe save, recipe import, and Prodev (L061). **PO submit and approve lock RM → FG (FOR SHARE).** A delete that runs at the same moment as a submit or approve of a PO to an FG warehouse with this RM can deadlock. Postgres then aborts one transaction, and nothing partial is written. **Recommendation:** add `isPrismaLockConflictError` to `apps/api/src/lib/prisma-errors.ts`: P2034, or P2010 with SQLSTATE 40001 or 40P01. It excludes P2028 (an expired or closed transaction stays 500). FG `softDelete` and `restore` catch it and throw `ConflictError("Data sedang diproses. Coba lagi.")` (409), not 500. Unit tests in `apps/api/src/test/lib/prisma-errors.test.ts` cover P2034, P2010 with 40001 and 40P01 (true), and P2028 and P2010 with 23505 (false). Approved by the user on 2026-11-11: T3 implements it.
- **N4 — T3 FG restore (D4).** One transaction: lock the trashed FG row (404 when missing or live) → write the FG → `SELECT … WHERE paired_fg_id = <fg id> AND deleted_at IS NOT NULL FOR UPDATE` → `restoreRawMaterial`. After commit: enqueue the FG upsert and the RM upsert. Return the `ResponseFGDTO` and the restored RM for the log. Service test cases: live RM moves with the FG; anchor item removed (MEMBER and ANCHOR); RM already in trash → only the FG, `paired_rm: null`; FG without RM; 409 when another live FG uses the RM, with zero rows written; a trashed FG that uses the RM does not block; restore brings back an RM that a direct RM delete trashed; restore without a trashed RM; a race where a recipe save for another FG holds the RM FOR SHARE (L036, L042: the delete waits, then answers 409); sheet jobs for FG and RM (spy). A deadlock maps to 409 (unit test on the mapping with a stubbed 40P01 error).
- **N5 — T4 endpoint.** The routes and permissions do not change. The delete handler returns `ResponseFGDeleteDTO`. `logActivity` cuts a description after 252 characters (`apps/api/src/lib/activity-logger.ts:6-9`), and an RM slug can have 255 characters. So the log names the FG by code (max 100) and the RM by id (uuid, 36) and barcode (max 50), and puts them first: `Soft deleted FG <fg code>; trashed paired RM <rm id> (<barcode or ->)`, then the removed anchor group item in the RM handler format. The identity part has at most 225 characters, so a cut removes only anchor detail. The restore log: `Restored FG <fg code>`, plus `; restored paired RM <rm id> (<barcode or ->)` only when the service result says it restored an RM. A route test uses a 100-character FG code and a 50-character barcode and finds the full RM id in the stored row. Route tests: 401 and 403 on delete and restore, 404, 409 `FG_PAIRED_RM_IN_USE` with details parsed by the shared schema and the FG codes in `message`, 200 parsed by the shared schemas, and the activity log row.
- **N6 — T5 web data.** `softDelete` returns `ResponseFGDeleteDTO`. Move the three RM keys into `apps/web/src/lib/rm-cache.ts` (`invalidateRawMaterialQueries`), and call it from `use.rm.ts` (both places) and from the FG `invalidate()`. The delete success toast names the RM when `paired_rm` is not null. A 409 shows `err.message` in the existing error toast. N3 puts the FG codes in that message, and T4 asserts it. Hook tests use a fresh `QueryClient` and spy on `invalidateQueries`.
- **N7 — T6 dialogs.** The delete dialog adds one line when `row.original.paired_rm` is live: `RM pasangan "<name>" (<barcode>) juga dipindah ke trash.` Show ` (<barcode>)` only when the barcode is not null. The restore dialog adds one line when `paired_rm.is_deleted`: `RM pasangan "<name>" juga dipulihkan.` No new component. UI test: both texts show only in their cases.

### Business rule → test map (L007)

| Rule | Test |
|---|---|
| D1 | T4 route 403 (no `fg:delete` on delete, no `fg:write` on restore); activity log names the RM |
| D2 | T3 409 with zero writes; T3 race test; T4 409 details |
| D3 | T3 RM already in trash; T4 200 with `paired_rm: null` |
| D4 | T3 restore of an RM that a direct RM delete trashed |
| D5 | T3 anchor item removed for MEMBER and ANCHOR |
| One transaction | T3 409 case leaves the FG live; T3 restore rollback case |
| Web invalidation | T5 hook test |
| Dialog names RM | T6 UI test |

### Review and verification

The `be` and `fe` tracks each run their security gate after their last task and write the evidence file in `docs/reviews/`.
Standard tier: one whole-branch CODE review after the merge and T7 (cap 2). Then `branch-finish` §2 runs the final `backend-verify` and `frontend-verify`.
Finish: stop before push. No push and no PR until the user says so.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:opus | `feature/fg-trash-paired-rm` (this worktree) | `packages/shared/src/inventory/fg/fg.schema.ts`, `packages/shared/src/inventory/fg/fg.schema.test.ts` | `apps/` |
| be | claude:opus | `feature/fg-trash-paired-rm-be` | `apps/api/src/lib/prisma-errors.ts` and `apps/api/src/test/lib/prisma-errors.test.ts`, `apps/api/src/modules/application/inventory/fg/`, `apps/api/src/modules/application/inventory/rm/rm.service.ts`, `apps/api/src/modules/application/inventory/shared/rm-trash.shared.ts`, `apps/api/src/test/inventory/`, `docs/reviews/*fg-trash-paired-rm*-be-security.md` | `apps/web/`, `packages/` |
| fe | claude:sonnet | `feature/fg-trash-paired-rm-fe` | `apps/web/src/features/inventory/fg/`, `apps/web/src/features/inventory/rm/use.rm.ts`, `apps/web/src/lib/rm-cache.ts`, `apps/web/src/test/`, `docs/reviews/*fg-trash-paired-rm*-fe-security.md` | `apps/api/`, `packages/` |
| docs | orchestrator (claude:opus-5-5) | `feature/fg-trash-paired-rm`, after the merge | `docs/modules/inventory/fg/`, `apps/api/docs/application/inventory/`, Postman collection, `docs/testing/fg-trash-paired-rm-fe-uit.md`, `docs/lessons/`, `docs/prd/README.md`, this plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `1` (Full execution), chosen by the user on 2026-11-11
- Transport: `cli` (`ORCA_TERMINAL_HANDLE` unset in this session)
- Orchestrator: `claude:claude-opus-5-5`
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna` effort high
- Main executor (contract + be): `claude:opus`
- Parallel executors (fe, be-<module>, or `none`): fe = `claude:sonnet`
- Code reviewer: `codex:gpt-6-luna` effort medium
- Review cap: PLAN 2, whole-branch CODE 2 (flow §7)
- Cost cap per Claude worker launch: USD 25 (`--max-budget-usd`)
- Finish: stop before push
- GitHub tracking: `yes`
- Team mode: `solo`
- Contract SHA: `74d4d937`
- Fork SHA (track worktrees start here): `74d4d937`
- Base commit: `67da6d2e` (plan approved; `origin/main` = `3f282785`)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port):

  | Owner | Worktree | Dev database | Test database | `REDIS_DB` (.env / .env.test) | Scope |
  |---|---|---|---|---|---|
  | contract (claude:opus) | this worktree | none | none | none | `packages/shared` tests, gate, parity |
  | be (claude:opus) | `../FG-Trash-Move-be` | `flamboyan_fgtrash_be` | `flamboyan_fgtrash_be_test` | 10 / 9 (both `dbsize` 0 at O3) | `apps/api` tests; the orchestrator reuses it in O7 after the track settles |
  | fe (claude:sonnet) | `../FG-Trash-Move-fe` | none | none | none | Vitest only; no dev server |

## GitHub

- Milestone: #13
- Issues: contract #251, be #252, fe #253, docs #254
- Branch cleanup: ask after merge (`delete_branch_on_merge` is off, `POLICY.md`)

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| roster | – | claude:claude-opus-5-5 | 3f282785 | CLIs: claude 2.1.311, codex 0.167.0, agy 1.5.4, opencode 2.0.27; transport cli | 0 | this plan, Execution Context |
| review-PLAN-r1 | – | codex:gpt-6-luna (high) | 9ed2dada | `codex exec -s read-only` | REVISE, 3 medium + 2 low open → all accepted | docs/reviews/2026-11-11-fg-trash-paired-rm-plan-r1.md; no lesson: plan-stage gaps fixed in the plan; the rules now sit in the FG README SOP decisions (S02, D14) |
| review-PLAN-r2 | – | codex:gpt-6-luna (high) | 4ee12d30 | `codex exec resume … -c sandbox_mode="read-only"` | APPROVED, 0 high/medium; F6, F7 low fixed in the next commit | docs/reviews/2026-11-11-fg-trash-paired-rm-plan-r2.md; no lesson: two low wording fixes |
| plan-approved | – | user | c0d5a238 | approval, mode 1, N3 = 409 | ok | milestone #13, issues #251–#254 |
| O3-probe | – | claude:opus (2.1.311) | throwaway `probe/opus-2026-11-11` | `claude -p --permission-mode acceptEdits CLAUDE_WORKER_TOOLS --model opus` (§4 worker probe) | pass: 2 commits, Postgres and Redis reachable, no prompt; worktree removed | `/tmp/fg-trash-paired-rm/probe-opus.out` |
| O3-env | – | orchestrator | 67da6d2e | `createdb flamboyan_fgtrash_be`, `createdb flamboyan_fgtrash_be_test`; `redis-cli -n 9/10 dbsize` = 0 | 0 | Environment per track |
| T1 | T1 | claude:opus | 67da6d2e → 74d4d937 | `bun test src/inventory/fg/fg.schema.test.ts`; `bun run --cwd packages/shared gate`; `bun run check:parity`; `bun run --cwd apps/api typecheck:heap` | RED 1 → GREEN 0; gate 0; parity 0; typecheck 2 (expected: `fg.service.ts:55` mapFGResponse, be track). Orchestrator reran the test: 100 pass | `/tmp/fg-trash-paired-rm/worker-contract.out`; no lesson: the typecheck failure was expected by the spec; one `bunx --cwd` retry fixed in one step |
| O5-fanout | – | orchestrator | 74d4d937 | `git worktree add ../FG-Trash-Move-be -b feature/fg-trash-paired-rm-be 74d4d937` (same for fe); be env retargeted; `bun install --frozen-lockfile`; `migrate deploy` dev and test; `prisma generate`; fe `apps/api build` (dist/rpc.d.ts written; 1 expected TS2741) | 0 | Environment per track |
| build | T5 | claude:sonnet | 74d4d937 → e129af2c | `bun run --cwd apps/web test:logic` (3 files RED 1 → GREEN 0; full 2436 tests) | 0 | `/tmp/fg-trash-paired-rm/worker-fe.out`. Deviation from N6, accepted by the orchestrator: `invalidateRawMaterialListQueries` (FG path, no `forecast-rm`) and `invalidateRawMaterialQueries` (RM path). Reason: `apps/web/src/test/forecast/rm/use.source-cache.test.tsx:26-36` keeps the run status on FG remove/restore; `invalidateRecipeBom` already refreshes `forecast-rm` except run; lesson L113 |
| build | T6 | claude:sonnet | e129af2c → a7530cc9 | `bun run --cwd apps/web test:ui src/test/inventory/fg/fg-trash-dialog.test.tsx` (RED 1 → GREEN 0, 7 tests); dialog text moved to `fg-trash-text.ts` (F003 line limit) | 0 | worker report |
| track-checks-fe | – | claude:sonnet | a7530cc9 | `apps/web gate`, `test:ui src/test/inventory/fg` (118), `verify-greps --include-ui`, `check:parity` | 0 | worker report |
| security-fe | – | claude:sonnet | a7530cc9 → cb17ec74 | `frontend-security-review`, `bun run check:security` | PASS, 0 findings; no continuation needed; track settled | `docs/reviews/2026-11-11-fg-trash-paired-rm-fe-security.md` |
| verify-fe | – | orchestrator | cb17ec74 | reran `test:logic` use.fg-trash, rm-cache, use.source-cache (12 pass); `test:ui` fg-trash-dialog (7 pass) | 0 | this session |
| build | T2 | claude:opus | 74d4d937 → 57e1f378 | `bun run --cwd apps/api test src/test/inventory/rm/` (before, after) | 0, 0 | 351 pass before and after; `/tmp/fg-trash-paired-rm/worker-be.out` |
| build | T3 | claude:opus | 57e1f378 → c6cbd4f0 | `fg.trash-paired-rm.service.test.ts` + `prisma-errors.test.ts` RED → GREEN; `test src/test/inventory/fg/` | 1 → 0, 0 | 20 fail → 21 pass; 8 pass; 496 pass; mutation run (RM lock removed, deadlock mapping off) 2 fail. `restoreHandler` sends `data.fg` in this commit (return shape change) |
| build | T4 | claude:opus | c6cbd4f0 → c744dd37 | `fg.routes.test.ts` RED → GREEN; `apps/api build` | 1 → 0, 0 | 4 fail → 56 pass; mutation runs (permission keys swapped: 9 fail; `details` removed: 1 fail) |
| security-be | – | claude:opus | c744dd37 → 73774152 | `backend-security-review`; `apps/api gate`; `test src/test/inventory/` (1205 pass); `check:parity`; `check:security` | 0; PASS, F1 low, F2 low, F3 info | `docs/reviews/2026-11-11-fg-trash-paired-rm-be-security.md` |
| disposition-be | – | orchestrator | 73774152 | F1 accepted, option A: T7 records it, follow-up issue #255 (checked `bulk.upsert.ts:104,167`). F2 accepted: transaction options as `changeBulkStatus` (`fg.service.ts:520`). F3 rejected: D2 asks for the codes | – | this ledger; lesson L112 |
| continuation-be | – | claude:opus | 73774152 → 1466df7d | F2 fix `319127f9`; `apps/api gate`; `test src/test/inventory/fg/` (507 pass); `prisma-errors.test.ts` (8); `check:parity`; `check:security` | 0; track settled | `/tmp/fg-trash-paired-rm/worker-be-cont.out`; orchestrator reran `fg.trash-paired-rm.service.test.ts`: 21 pass |
| O7-merge | – | orchestrator | ee521dee → 5ad30f11 | `git merge --no-ff --no-edit feature/fg-trash-paired-rm-be`, then `-fe` | 0, no conflict | merge commits d16da50e, 5ad30f11 |
| T7 | T7 | orchestrator | 5ad30f11 → b6c3ac50 | module docs, legacy notes, Postman descriptions, UIT, PRD row, lessons L112 L113; `postman:validate`; `lessons.ts check`; `git diff --check` | 0 | `docs/modules/inventory/fg/`, `docs/testing/fg-trash-paired-rm-fe-uit.md` |
| O7-baseline-be | – | orchestrator | b6c3ac50 | `backend-verify.ts` (all 11 steps; slot flamboyan_fgtrash_be_test, REDIS_DB 9) | 0: test 5028 pass 0 fail; parity --strict 0 error; security PASS (43 files, 2 scopes) | `/tmp/fg-trash-paired-rm/o7-backend-verify.out` |
| O7-baseline-fe | – | orchestrator | b6c3ac50 | `apps/web check`; `test:logic`; `test:ui`; route tree; `verify-greps.ts`. Step 0 and 7 reused from O7-baseline-be (same commit). Build skipped: no route, config, or dependency change | 0: 0 error, 1 old warn (F003 forecast columns, untouched); 2436 + 1596 pass; greps no hit (266 lines) | `/tmp/fg-trash-paired-rm/o7-frontend-verify.out` |
| review-CODE-branch-r1 | – | codex:gpt-6-luna (medium) | dbf1f170 | `codex exec -s read-only` on `git diff 3f282785..dbf1f170` | APPROVED, 0 high/medium; F1 low rejected with evidence | docs/reviews/2026-11-11-fg-trash-paired-rm-code-branch-r1.md; no lesson: finding rejected with evidence |
| finish-gate | – | orchestrator | 9e06c013 | `check-protected-branch.ts` 0; `check-commit-msg.ts --range origin/main..HEAD` 0 (25 ok, 2 merge-subject length warnings); `origin/main` still 3f282785 | 0 | branch-finish §1 |
| finish-verify | – | orchestrator | 9e06c013 | Full gates reused from O7-baseline-be and O7-baseline-fe: no change under `apps/` or `packages/` since b6c3ac50 (testing policy). Fresh: `check:security` PASS (44 files); `check-parity.ts --strict` 0 error; arch without env files (L065) 23 pass; `test:migration` on flamboyan_fgtrash_be_test 210 pass | 0 | `/tmp/fg-trash-paired-rm/finish-migration.out` |
| close-out | – | orchestrator | 9e06c013 | `lessons.ts check` | 0 | Lessons L112, L113. No lesson: heartbeat `pgrep` pattern and a trailing blank line, each fixed in one step |
| browser-uit | – | orchestrator | 3e7cb58f | Playwright (`browser_session.py`) on `:3001` with the API on `:3000`; disposable DB flamboyan_fgtrash_be seeded + `UIT-` fixture; two non-system accounts | U-01 to U-05 pass. First editor run printed no result and wrote nothing (restore happened only in the rerun); no lesson: one rerun | `docs/testing/fg-trash-paired-rm-fe-uit.md`; follow-up #256 (older layout issue) |
| review-CODE-branch-r2 | – | codex:gpt-6-luna (medium) | 58f622ad | `codex exec -s read-only` on `git diff dbf1f170..58f622ad` (docs only) | APPROVED, 0 high/medium; F1 low rejected with evidence | docs/reviews/2026-11-11-fg-trash-paired-rm-code-branch-r2.md |
| pr | – | orchestrator | df59e93d | `git push -u origin feature/fg-trash-paired-rm`; `gh.ts pr create --draft` | 0 | PR #257 (draft); `pr checks`: no check runs (CI pending) |
| cleanup | – | orchestrator | df59e93d | `git worktree remove` be and fe; `git branch -d` both track branches (merged); `dropdb flamboyan_fgtrash_be`, `flamboyan_fgtrash_be_test`; `redis-cli -n 9/10 flushdb`; worktree env files removed | 0 | user go-ahead 2026-11-11 |
