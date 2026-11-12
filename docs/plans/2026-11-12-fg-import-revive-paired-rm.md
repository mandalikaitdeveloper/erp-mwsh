# Plan: fg-import-revive-paired-rm

Date: 2026-11-12 · Branch: `bugfix/fg-import-revive-paired-rm` (flow §2.0) · Tier: Standard
Modules: [inventory/fg](../modules/inventory/fg/README.md) · Issue [#255](https://github.com/mandalikaitdeveloper/erp-flamboyan/issues/255)

Tier: Standard, because the change touches a transaction and data integrity (`docs/ai-development-flow.md` §2).
One backend track. No frontend track.

## Change brief

An FG import in `update` mode sets `finish_goods.deleted_at = NULL` on each FG that it matches
(`bulk.upsert.ts:132`, `:189`). Since plan [2026-11-11-fg-trash-paired-rm](2026-11-11-fg-trash-paired-rm.md),
an FG soft delete also trashes its paired RM. The FG restore endpoint restores that RM (FG README T4).
The import does not. After the import revives the FG, the paired RM stays in trash. It does not show in the
RM list or the purchase recommendation.

User decision (2026-11-12): an FG import that revives a trashed FG also restores its trashed paired RM,
whoever trashed it, the same as T4. New business rule T7 in the FG README (T6 is taken).

Non-goals: no change to `skip` mode (it never revives an FG). No change to an FG that was live before the
import: its trashed paired RM stays in trash (FG README D3). No change to the RM import. No new response
field: the job result `warnings` names the restored RM.

Design note:
- Approach: in `update` mode, read `deleted_at` of the matched FG rows under the existing FG row lock.
  After the FG upsert, restore the trashed paired RM of each FG that was in trash before (`see N1`).
  Restore them with one batch write per chunk, not `restoreRawMaterial` per RM (D09, `see N1`). Return the
  restored RM and the revived FG to the worker. The worker counts `restored` and writes the FG warning from
  the revived FG, not from its read before the lock (PLAN r2 F1, `see N2`). The worker enqueues the RM sheet upsert after the commit (J02) and adds one warning per RM.
- Permissions: no change. The import keeps its route permission.
- Data: no Prisma change. Inspected models: `FinishGood.deleted_at`, `RawMaterial.deleted_at`,
  `RawMaterial.paired_fg_id` (relation `FGPairedRM`).
- Contract: no `@erp/shared` change. The job result shape stays the same.

Codebase findings (`docs/conventions/discovery.md` §5):
- Revive: `apps/api/src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts:132` (slug path) and
  `:189` (code path, `ON CONFLICT (code) DO UPDATE`). Both run only in `update` mode.
- FG row lock: `splitOpenProdevMembers` (`bulk.upsert.ts:38`) locks every matched FG row `FOR UPDATE`
  in id order in `update` mode. It does not read `deleted_at` today.
- RM row lock: `splitPairUnitChanges` → `lockPairsForImport` (`inventory/shared/pair-invariant.shared.ts:92`)
  locks the paired RM rows after the FG rows, live and trashed (FG README P13). So the lock order FG → RM
  already holds before the restore.
- Reuse: `enqueueRawMaterialTrashSync` (`inventory/shared/rm-trash.shared.ts:67`), the same call as
  `fg.service.ts:702`. `restoreRawMaterial` (`:54`) restores one RM with a lock and an update, so a batch
  would run 2 queries per RM (PLAN r1 F1).
- Worker: `import.worker.ts:131-170` counts `restored` from a read before the lock and adds
  `FG <code> dipulihkan dari trash`. It enqueues the FG sheet resync-all after the loop, but no RM sync.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | jobs (import execute) | `apps/api/src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts`, `apps/api/src/modules/application/inventory/fg/import/queue/import.worker.ts`, `apps/api/src/test/inventory/fg/import/import.worker.test.ts` | `import-pipeline`, `backend-jobs`, `backend-database`, `backend-testing` | A02, D03, D14, J02, T01 | `bun run --cwd apps/api test src/test/inventory/fg/import/import.worker.test.ts` fails first: (a) `update` mode revives a trashed FG with a trashed paired RM → the RM is live, a warning names the RM, `enqueueRMSheetSync` gets one `upsert` after commit; (b) a live FG whose paired RM is in trash → the RM stays in trash (`see N2`); (c) `skip` mode → FG and RM stay in trash; (d) a row skipped by the pair unit guard → its RM stays in trash; (e) two revived FG in one chunk → both RM live, one sheet job each; (f) a trashed FG row skipped by a guard does not count in `restored` and has no `dipulihkan dari trash` warning. Then `src/test/inventory/fg/` and `src/test/inventory/pair-invariant.imports.test.ts` pass | – |
| T2 | docs | docs | `docs/modules/inventory/fg/README.md`, `docs/modules/inventory/fg/flow.md`, this plan's ledger | `module-documentation` | – | README scope no longer lists #255 as out of scope; new rule T7 and acceptance row AC23 with status `implemented`; `flow.md` trash section names the import revive path; links resolve; runs before the CODE review | T1 |

No contract lock: no Prisma change and no `@erp/shared` change (inspected models above).

Notes (only decisions a skill template cannot show):
- N1: Add `deleted_at` to the lock query in `splitOpenProdevMembers` and return the ids of the locked FG rows
  that were in trash. After the upsert, take the revived ids that are in `upserted`. Read their paired RM with
  `deleted_at IS NOT NULL` (one `findMany`), then restore them with one `updateMany` (D09). The RM rows are
  already locked by `lockPairsForImport` (`pair-invariant.shared.ts:104-105`) in `splitPairUnitChanges`, so the
  restore takes no new lock. No RM anchor group change: a restore does not put the RM back (T5).
- N3: Lock order is unchanged. Before this change the `update` mode import already locks FG → RM; PO submit and
  approve lock RM → FG (README D14). The new write touches only RM rows that this transaction already holds, so
  it adds no new deadlock path. A deadlock there fails the chunk as before; no new race test (PLAN r1 F2).
- N2: The revive set comes from the locked read, not from the worker's `preExisting` read. That read runs
  before the lock, so a parallel FG delete or restore could change `deleted_at` after it. The worker keeps
  `preExisting` only for the created and updated counters. No held-lock race test: the revive set is the
  `deleted_at` value of the rows that this transaction holds `FOR UPDATE`, so no other writer can change it
  before the upsert; case (f) shows the counter no longer reads `preExisting`.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | claude:opus-5.5 (this session) | `bugfix/fg-import-revive-paired-rm` | `apps/api/src/modules/application/inventory/fg/import/`, `apps/api/src/test/inventory/fg/import/` | `apps/web/`, `packages/`, `apps/api/prisma/` |
| docs | claude:opus-5.5 (plan owner) | `bugfix/fg-import-revive-paired-rm`, after T1 | `docs/modules/inventory/fg/`, this plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `1` (Full execution; plan approved by the user 2026-11-12 after PLAN r2, cap 2 reached)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:opus-5.5`
- Doc reviewer: `codex:gpt-6-luna` effort `medium`
- Main executor (contract + be): `claude:opus-5.5`
- Parallel executors (fe, be-<module>, or `none`): `none`
- Code reviewer: `codex:gpt-6-luna` effort `medium`
- Review cap: `2`
- Finish: `push + draft PR + CI check`
- GitHub tracking: `no` (no milestone; progress comments and task ticks on the existing issue #255 only)
- Team mode: `solo`
- Contract SHA: `n/a`
- Fork SHA (track worktrees start here): `n/a`
- Base commit: `4e59151b`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): be: `flamboyan_fgimprm`, `flamboyan_fgimprm_test`, `REDIS_DB` 11 (dev) / 12 (test), no server started

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| plan-review | – | codex:gpt-6-luna | 68380522 | `codex exec -s read-only` PLAN r1 | 0 | REVISE; `docs/reviews/2026-11-12-fg-import-revive-paired-rm-plan-r1.md` (F1 accepted, F2 rejected) |
| plan-review | – | codex:gpt-6-luna | 415774e7 | `codex exec -s read-only` PLAN r2 | 0 | REVISE; `docs/reviews/2026-11-12-fg-import-revive-paired-rm-plan-r2.md` (F1, F2 accepted); cap 2 reached; user approved, mode 1 |
| T1 | T1 | claude:opus-5.5 | 91064ed2 → 55453d7f | `bun run --cwd apps/api test src/test/inventory/fg/import/import.worker.test.ts` RED, then `test src/test/inventory/fg/ src/test/inventory/pair-invariant.imports.test.ts` | 1 → 0 | RED: 2 fail (RM `deleted_at` not null), then case (f) 1 fail (`restored` 1); GREEN: 592 pass, 0 fail; `tsc` 0. Lessons L145, L146 |
| security | – | claude:opus-5.5 | 55453d7f | `backend-security-review`; `bun run check:security` | 0 | `docs/reviews/2026-11-12-fg-import-revive-paired-rm-be-security.md`: 1 low accepted, Status PASS |
| T2 | T2 | claude:opus-5.5 | → this commit | link check `rg` on the new plan path | 0 | README scope, T7, AC23; flow.md trash section. no lesson |
| code-review | – | codex:gpt-6-luna | ab4e8da7a5f1fa5fce2de26c76f02de3b3329279 | `codex exec -s read-only` CODE r1 | 0 | APPROVED, no findings; `docs/reviews/2026-11-12-fg-import-revive-paired-rm-code-branch-r1.md` |
| verify | – | claude:opus-5.5 | 889f8de5 | `bun run --cwd apps/api test` (full); `backend-verify.ts --skip test,shared` | 0; 1 → 0 | 5341 pass, 0 fail; bun, prisma, migrate, conventions (0 error, 1 old R007 warn), arch, typecheck, parity, web ✅; security ❌ with base `main` (main moved, two-dot diff), ✅ with `--base $(git merge-base origin/main HEAD)`. Lesson L147. shared skipped: no `packages/` change |
