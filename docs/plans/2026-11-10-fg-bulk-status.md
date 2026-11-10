# Plan for bulk FG lifecycle status

Date 2026-11-10 · Branch `feature/fg-bulk-status` · Full tier

[Approved FG design](../modules/inventory/fg/README.md) · [API](../modules/inventory/fg/api.md) · [UI](../modules/inventory/fg/ui.md)

## Change brief

Add **Ubah Status** to the selection bar in Data Master → Daftar Produk. Send only the checked FG slugs, including checked rows on other pages.
Use the existing lifecycle choices and `inventory:fg:write`. Confirm one target status for up to 500 selected FG.
Apply the change in one transaction. Report unavailable or protected selections and let the user remove them before trying again.
Add a dedicated `PATCH /api/app/inventory/fg/bulk/status` endpoint and shared request, success, and blocked details schemas.
The existing `FinishGood` model already holds the unique slug, lifecycle status, actor, timestamps, and soft-delete state. Its existing relation supports the Prodev membership check.
The work covers the bulk FG status action in the current list and its API.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | shared contract | `packages/shared/src/inventory/fg/fg.schema.ts`, `packages/shared/src/inventory/fg/fg.schema.test.ts` | `backend-endpoint`, `backend-testing` | H01, H06, H07, S22 | RED → GREEN with `bun test src/inventory/fg/fg.schema.test.ts` from `packages/shared`. Check all five statuses, 1 and 500 slugs, rejection of 0 or 501, slug bounds, strict fields, and success and blocker response shapes (N1). Run the contract lock checks below. | – |
| T2 | be | service | `apps/api/src/modules/application/inventory/fg/fg.service.ts`, `apps/api/src/test/inventory/fg/fg.service.test.ts`, `apps/api/src/test/inventory/fg/prodev-guard.test.ts` | `backend-database`, `backend-testing` | D03, D04, D09, D12, D14, S10, T01, T04, T07 | RED → GREEN with `bun run --cwd apps/api test src/test/inventory/fg/fg.service.test.ts src/test/inventory/fg/prodev-guard.test.ts`. Check selected-only write, replay, blockers, metadata, and parallel writes (N2). | T1 |
| T3 | be | endpoint | `apps/api/src/modules/application/inventory/fg/fg.route.ts`, `apps/api/src/modules/application/inventory/fg/fg.controller.ts`, `apps/api/src/test/inventory/fg/fg.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, H02, H05, S01, S02, S06, T02, T11 | RED → GREEN with `bun run --cwd apps/api test src/test/inventory/fg/fg.routes.test.ts`. Test 200 and parse its data with the shared schema. Check 401, 403, 409, 413, and 422 and the activity entry (N3). | T2 |
| T4 | fe | api-client | `apps/web/src/features/inventory/fg/fg.service.ts`, `apps/web/src/features/inventory/fg/use.fg.ts`, `apps/web/src/features/inventory/fg/fg.labels.ts`, `apps/web/src/test/inventory/fg/fg.service.test.ts`, `apps/web/src/test/inventory/fg/use.fg-bulk-status.test.tsx` | `frontend-api-client`, `frontend-testing` | FA02, FD01, FD03, FD05, FD06, FD10, FU07, FQ01, FQ07 | RED → GREEN with `bun run --cwd apps/web test:logic src/test/inventory/fg/fg.service.test.ts src/test/inventory/fg/use.fg-bulk-status.test.tsx`. Assert one exact PATCH body, changed count and cache refresh, typed blockers, and safe fallback for other errors (N4). | T1 |
| T5 | fe | ui | `apps/web/src/features/inventory/fg/components/index.tsx`, `apps/web/src/features/inventory/fg/components/fg-bulk-status-dialog.tsx`, `apps/web/src/features/inventory/fg/components/table/columns.tsx`, `apps/web/src/hooks/use-table-report-selection.ts`, `apps/web/src/test/hooks/use-table-report-selection.test.tsx`, `apps/web/src/test/inventory/fg/fg-bulk-permissions.test.tsx` | `frontend-ui`, `frontend-auth`, `frontend-testing` | FT04, FD04, FU01, FU07, FS01, FQ01, DS-A02, DS-A04 | Run `bun run --cwd apps/web test:ui src/test/hooks/use-table-report-selection.test.tsx src/test/inventory/fg/fg-bulk-permissions.test.tsx`. Test stale completion and the selection behavior in N5. Visual review of the selection bar and dialog at desktop and mobile widths requires separate browser approval. | T4, T1 |
| T6 | docs | docs | `docs/modules/inventory/fg/`, `docs/modules/README.md`, `docs/testing/fg-bulk-status-fe-uit.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | H06, H07, T11 | Resolve links. Update module implementation statuses. Run `bun run --cwd apps/api postman:validate`. Record UIT results observed or mark cases as not run. | T3, T5 |

### Contract lock checks

Run `bun run --cwd packages/shared gate`, `bun run check:parity`, and `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` after T1. Record the commit SHA.

### Verification notes

- **N1 — T1 (B1, B2, AB2).** Share the 500-entry limit with the web app. Accept duplicate slugs within the limit. Bound each slug by the existing 150-character field. Validate the target with the shared FG lifecycle enum. Lock the strict request, affected count, and both blocker reason shapes from the [API design](../modules/inventory/fg/api.md).
- **N2 — T2 (B1–B5, AC1, AC3, AB3–AB5).** Deduplicate slugs before the lock. Lock live FG rows in ID order, then use the existing batched Prodev guard for rows whose status would change. Collect missing and protected selections before a write. Reject the whole request with the blocker list. Use one Prisma `updateMany` for changed rows. Assert that unselected and same-status rows retain their status and metadata. Assert that changed rows get the actor and a new timestamp. Include duplicate input, replay, mixed blockers, two overlapping batches, and a race with Prodev adoption. Assert that a rejected batch updates zero rows.
- **N3 — T3 (AB1–AB4, AB6).** Gate the route with FG write permission and limit the request body to 512 KiB before JSON validation. Derive the actor from the session. Assert that 409 returns parseable details for requested blockers, 422 rejects invalid input and extra actor fields, and 413 rejects an oversized body. Check that 200 logs the status, changed count, and first changed slug when present.
- **N4 — T4 (AC3, AC5).** Reuse the existing status cache invalidation. Parse `FG_BULK_STATUS_BLOCKED` details with the shared schema and show other failures through the existing error handling. Test that blocked or failed mutations do not report success.
- **N5 — T5 (B1, B2, AC1–AC5, AB1).** Capture the exact checked selection when the dialog opens. Confirm only while that selection and the edit context are current. Guard the post-success clear against the current selection snapshot in the selection hook. Test permission and Trash gating, cancel, pending double submission, cross-page checked-only payload, the 500 limit, and removal of blocking slugs. Test that a late success preserves a newer selection. Keep tests focused on selection and mutation behavior.

### Review and verification

Run the backend and frontend security gates after their respective tracks. Record the evidence in `docs/reviews/` and stop at the required gates.
Run independent code reviews at the Full-tier checkpoints. Run `backend-verify` and `frontend-verify` after the reviews. Record the actual results.
Use a disposable worktree development database and an isolated `_test` database and Redis slot. Record their targets at execution preflight.

## Ownership

All tracks run in the separate `feature/fg-bulk-status` worktree.

| Track | Owner | May write | Must not write |
|---|---|---|---|
| contract | Codex, this session | T1 shared contract and test | Application sources |
| be | Codex, this session | T2–T3 FG service, controller, route, tests, and backend security evidence | Web sources and tests |
| fe | Codex, this session | T4–T5 FG features, selection hook, tests, and frontend security evidence | API and shared sources |
| docs | Codex, this session | T6 module docs, index, UIT, and Postman collection. Product status, plan ledger, and review records | Application sources |

## Execution Context

- Execution mode: `PENDING`
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `codex:this session`
- Doc reviewer: `claude:opus`, high effort
- Main executor (contract + be): `codex:this session`
- FE executor: `codex:this session`
- Parallel executors: `none`
- Code reviewer: `claude:opus`, high effort
- Review cap: `5` per stage
- Finish: `stop before push`
- GitHub tracking: `no`
- Team mode: `solo`
- Contract SHA: `PENDING`
- Fork SHA: `n/a`, one inline worktree
- Base commit: `PENDING`
- Environment per track: `PENDING`

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
