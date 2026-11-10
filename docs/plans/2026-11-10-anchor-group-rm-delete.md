# Plan: anchor group item removal on RM soft delete

Date: 2026-11-10 · Branch: `hotfix/anchor-group-rm-delete` (flow §2.0) · Tier: Standard
Modules: [forecast/anchor-group](../modules/forecast/anchor-group/README.md)

## Change brief

- **Symptom (production).** The Kertas Tester rows are missing from the Forecast RM `TESTER` tab.
  An RM of an anchor group was soft deleted. Its `rm_anchor_group_items` row stayed, so the whole
  group is invalid on read (BR6a) and every RM of the group left `TESTER`.
- **Change.** A soft delete of an RM also deletes its anchor group item, in one transaction. The
  group row stays. This applies to an anchor item and to a member item (user decision 2026-11-10).
- **Consequence.** A stored group can now have no anchor or no member. Such a group is invalid on
  read, with a reason, until the planner completes it in the form. BR1 stays a save rule.
- **Escalation.** The job started on the Bug tier. It moved to Standard: cross-module write,
  destructive data change, and a business rule change (`bug-fix` §6). The user chose a Standard
  plan. The write to the forecast table is one statement in the inventory service.
- **Permissions.** None new. `softDelete` keeps its route and `requirePerm`.
- **Data change.** None. No Prisma schema or migration. Inspected models: `RmAnchorGroupItem`
  (`rm_id @unique`, FK `RawMaterial` `onDelete: Restrict`), `RmAnchorGroup`.
- **Contract change.** None. `ResponseRmAnchorGroupSchema.items` has no minimum length.
- **Non-goals.** No repair of the production rows (the user repairs them by hand). No item
  restore when the RM is restored (user decision 2026-11-10). No frontend change. No change to
  `forceDelete` or `clean`. The read rule "RM … sudah dihapus" stays for rows that exist already.

### Codebase findings

| Finding | Evidence |
|---|---|
| `softDelete` writes only `deleted_at`, outside a transaction | `apps/api/src/modules/application/inventory/rm/rm.service.ts:284` |
| A deleted RM adds a reason; one reason makes the group invalid | `anchor-group.read.shared.ts:28` |
| An invalid group is left out of the planning read | `anchor-group.read.shared.ts:242` |
| A group without an anchor has no reason today, so the list shows it as valid | `anchor-group.read.shared.ts:23-62` |
| The preview reads the anchor with a non-null assertion | `anchor-group.service.ts:169` |
| The group save locks the item RM rows `FOR SHARE`, then reads `deleted_at` | `anchor-group.service.ts:223-239` |
| The design keeps the item on a soft delete (the rule this plan replaces) | `docs/modules/forecast/anchor-group/data.md:97`, `flow.md:93` |
| The list and the form already accept a group without an anchor item | `anchor-group-section.tsx:85`, `anchor-group-form-dialog.tsx:73` |

Risks:
- **[Certain]** An RM soft delete that removes the anchor item does not bring the `TESTER` rows
  of that group back. The group stays inactive until the planner picks a new anchor.
- **[Certain]** The removed item does not return on RM restore. The yield of a member is lost.
- **[Likely]** The anchor group list in an open browser tab stays stale until its next fetch. The
  RM delete hook does not invalidate the anchor group query key. Not in scope.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be-forecast | service | `apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.read.shared.ts`, `apps/api/src/test/forecast/rm/anchor-group/anchor-group.read.shared.test.ts`, `apps/api/src/test/forecast/rm/anchor-group/anchor-group.routes.test.ts` | `backend-endpoint`, `backend-testing` | A04, T01, T03, T05 | `bun run --cwd apps/api test src/test/forecast/rm/anchor-group/` (fails first): a group without an anchor and a group without a member each return one reason; the list returns `is_valid: false`; the preview of a group without an anchor returns 409, not 500 | – |
| T2 | be | service | `apps/api/src/modules/application/inventory/rm/rm.service.ts`, `apps/api/src/test/inventory/rm/rm.service.test.ts`, `apps/api/src/test/forecast/rm/anchor-group/anchor-group.read.test.ts` | `backend-database`, `backend-testing` | A02, D03, D09, D14, T01, T03, T04, T07 | `bun run --cwd apps/api test src/test/inventory/rm/rm.service.test.ts src/test/forecast/rm/anchor-group/` (fails first): see N2 | T1 |
| T3 | docs | docs | `docs/modules/forecast/anchor-group/README.md`, `data.md`, `flow.md`, `ui.md` | `module-documentation` | – | links resolve; BR1, BR6, BR6a, and the delete strategy row state the new rule; a new BR and AC for the soft delete; status `implemented`; runs before the last CODE review | T2 |

Notes (only decisions a skill template cannot show):
- N1: `softDelete` runs one transaction: lock the RM row `FOR UPDATE`, check `deleted_at`, write
  `deleted_at`, then delete the item by `rm_id`. The group save takes `FOR SHARE` on the same RM
  row first, so the two writers serialize on the RM row. Save first: the delete removes the new
  item. Delete first: the save reads `deleted_at` and returns 404. The service writes the item
  through `tx.rmAnchorGroupItem`; it imports no forecast service (A02).
- N2: T2 test cases. (a) Soft delete of a member RM removes its item; the group stays valid; the
  other members stay in the planning read (the production symptom). (b) Soft delete of the anchor
  RM removes its item; the group stays stored and is invalid with the T1 reason. (c) Soft delete
  of the last member keeps the group with the anchor item only; invalid with the T1 reason.
  (d) An RM outside every group: soft delete works as before. (e) Restore does not recreate the
  item. (f) Race: a group save that adds the RM, held on its lock, against the soft delete; no
  item of a deleted RM remains (L042 for the lock wait).
- N3: T1 reason texts (UI text, Indonesian): "Grup belum punya RM anchor", "Grup belum punya
  anggota".
- N4 (execution, user confirmed 2026-11-10): the two reasons run on the read path only
  (`evaluateStoredGroups`), not in `evaluateGroupItems`. The save path keeps BR1 through the
  request schema (one anchor, 1–200 members). In `evaluateGroupItems` the new reason turned the
  422 of `anchor-group.minimum.test.ts:188` into a 409; that test file is outside every task.
- N5 (security gate, user go-ahead 2026-11-10): the fixes of security findings 1 and 2 add
  `apps/api/src/modules/application/inventory/rm/rm.controller.ts` and
  `apps/api/src/test/inventory/rm/rm.routes.test.ts` to the `be` track.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be-forecast | this session | `hotfix/anchor-group-rm-delete` | `apps/api/src/modules/application/forecast/rm/anchor-group/`, `apps/api/src/test/forecast/rm/anchor-group/` (T1 files) | `apps/web/`, `packages/`, `apps/api/prisma/` |
| be | this session | `hotfix/anchor-group-rm-delete` | `apps/api/src/modules/application/inventory/rm/rm.service.ts`, `apps/api/src/test/inventory/rm/rm.service.test.ts`, `apps/api/src/test/forecast/rm/anchor-group/anchor-group.read.test.ts` | `apps/web/`, `packages/`, `apps/api/prisma/` |
| docs | plan owner (this session) | `hotfix/anchor-group-rm-delete`, after T2 | `docs/modules/forecast/anchor-group/`, the plan's ledger, `docs/reviews/` | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `1` (Full execution), user approval 2026-11-10
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:fable-5` (this session)
- Doc reviewer: `agy:gemini-3.8-flash-high` (user choice 2026-11-10)
- Main executor (contract + be): `claude:fable-5` (this session)
- Parallel executors (fe, be-<module>, or `none`): `none`
- Code reviewer: `agy:gemini-3.8-flash-high` effort `high` (user choice 2026-11-10; write probes repeat first, AGY 1.5.3, L070)
- Review cap: `2` (hotfix)
- Finish: `push + draft PR + CI check`
- GitHub tracking: `no`
- Team mode: `solo`
- Contract SHA: `n/a`
- Fork SHA (track worktrees start here): `n/a`
- Base commit: `f958e27a` (main)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): main checkout: dev `flamboyan`, test `flamboyan_test`, `REDIS_DB` 2 (test); no API or Vite server needed

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| review-PLAN-r1 | plan | agy:gemini-3.8-flash-high | 6e7d1748 | `agy --mode plan --sandbox` (probe pass on AGY 1.5.3 first) | 0 | APPROVED, F1 low accepted: `docs/reviews/2026-11-10-anchor-group-rm-delete-plan-r1.md`; no lesson |
| task | T1 | claude:fable-5 | 93f15aa2 → d482a29d | `bun run --cwd apps/api test src/test/forecast/rm/anchor-group/` | 1, then 0 | RED: 5 fail (3 unit, 2 route). GREEN: 118 pass. Reasons moved to the read path (N4); no lesson |
| task | T2 | claude:fable-5 | d482a29d → b68b089b | `bun run --cwd apps/api test src/test/inventory/rm/rm.service.test.ts src/test/forecast/rm/anchor-group/` | 1, then 0 | RED: 5 service tests and the planning-read test "BR18: a soft delete of one member RM…" fail (production symptom reproduced). GREEN: 185 pass. Race test fails with the lock and the order removed (L036). The anchor-delete read test passed before the fix: it pins behavior; no lesson |
| task | T3 | claude:fable-5 | b68b089b → a57bf2bf | links checked by path | 0 | README BR1, BR6a, BR18, AC15; `data.md` delete strategy; `flow.md`; `ui.md`. PRD row stays `implemented` |
| security | be | claude:fable-5 | a57bf2bf → a91eefe9 | `backend-security-review`; `bun run --cwd apps/api test src/test/inventory/rm/ src/test/forecast/rm/anchor-group/`; `bun run --cwd apps/api gate` | 0 | 3 low findings, user go-ahead 2026-11-10: F1 and F2 fixed, F3 accepted (AB7): `docs/reviews/2026-11-10-anchor-group-rm-delete-be-security.md`; 471 pass; no lesson |
| review-CODE-r1 | branch | agy:gemini-3.8-flash-high | c8cb4682 | `agy --mode plan --sandbox` on the saved diff `f958e27a..c8cb4682` | 0 | APPROVED, no finding: `docs/reviews/2026-11-10-anchor-group-rm-delete-code-branch-r1.md`; no lesson |
| verify | finish | claude:fable-5 | b4c2d16e | check:bun; `bun run --cwd apps/api gate` (at a91eefe9, no source change after it); `bun run --cwd apps/api test`; `check-parity --strict`; check:security; check-protected-branch; check-commit-msg; lessons check | 0 each | API 4896 pass / 0 fail (362 files); parity 0 error; security PASS. Not run: shared gate (no contract change), `test:migration` (no migration). Lessons: none — one-step slip caught by the T1 Verification (N4) |
