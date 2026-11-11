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
| T5 | fe | hooks | `apps/web/src/hooks/use-table-report-selection.ts`, `apps/web/src/test/hooks/use-table-report-selection.test.tsx` (rename to `use.table-report-selection.test.tsx` in the same directory) | `frontend-api-client`, `frontend-testing` | FT04, FQ01 | RED → GREEN with `bun run --cwd apps/web test:logic src/test/hooks/use.table-report-selection.test.tsx`. Fail first when a late completion clears a newer selection. Verify the guarded clear and the existing pagination and context-reset tests (N5). | T1 |
| T6 | fe | form and UI | `apps/web/src/features/inventory/fg/components/index.tsx`, `apps/web/src/features/inventory/fg/components/fg-bulk-status-dialog.tsx`, `apps/web/src/features/inventory/fg/components/table/columns.tsx`, `apps/web/src/test/inventory/fg/fg-bulk-permissions.test.tsx` | `frontend-forms`, `frontend-ui`, `frontend-auth`, `frontend-testing` | FF01, FF05, FF06, FF07, FU01, FU07, FS01, DS-A02, DS-A04 | Run `bun run --cwd apps/web test:ui src/test/inventory/fg/fg-bulk-permissions.test.tsx`. Check the submit, cancel, and recovery paths in N6. Review the selection bar and dialog at desktop and mobile widths after browser approval. | T4, T5, T1 |
| T7 | docs | docs | `docs/modules/inventory/fg/`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/testing/fg-bulk-status-fe-uit.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | H06, H07, T11 | Run `bun .agents/skills/design-board/scripts/render-board.ts --module docs/modules/inventory/fg --plan docs/plans/2026-11-10-fg-bulk-status.md`. Check that the plan, module, and UIT links resolve. Update module and product statuses before the last CODE review. Run `bun run --cwd apps/api postman:validate`. Record observed UIT results. | T3, T6 |

### Contract lock checks

Run `bun run --cwd packages/shared gate`, `bun run check:parity`, and `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` after T1. Record the commit SHA.

### Verification notes

- **N1 — T1 (B1, B2, AB2).** Share the 500-entry limit with the web app. Accept duplicate slugs within the limit. Bound each slug by the existing 150-character field. Validate the target with the shared FG lifecycle enum. Lock request fields `slugs` and `status` and success field `changed_count`. Lock the shared `FG_BULK_STATUS_BLOCKED` code and its `blocked` entries with `slug`, `code`, and `reason`. Follow the [API design](../modules/inventory/fg/api.md).
- **N2 — T2 (B1–B5, AC1, AC3, AB3–AB5).** Deduplicate slugs before the lock. Lock live FG rows in ID order, then use the existing batched Prodev guard for rows whose status would change. Collect missing and protected selections before a write. Reject the whole request with the blocker list. Use one Prisma `updateMany` for changed rows. Assert that unselected and same-status rows retain their status and metadata. Assert that changed rows get the actor and a new timestamp. Include duplicate input, replay, mixed blockers, two overlapping batches, and a race with Prodev adoption. Assert that a rejected batch updates zero rows. Route transaction failures through the existing error envelope.
- **N3 — T3 (AB1–AB4, AB6).** Gate the route with FG write permission and limit the request body to 512 KiB before JSON validation. Derive the actor from the session. Assert that 409 returns parseable details for requested blockers, 422 rejects invalid input and extra actor fields, and 413 rejects an oversized body. Check that 200 logs the status, changed count, and first changed slug when present.
- **N4 — T4 (AC3, AC5).** Reuse the existing status cache invalidation. Use the shared error code and schema to parse blocked details. Surface other failures to the submit handler for standard form errors. Test that blocked or failed mutations do not report success.
- **N5 — T5 (B1, AC1).** Add an opt-in clear that compares the submitted selection with the current state inside the state updater. Check both the context and the selection snapshot. Keep the existing hook methods for forecast, issuance, RM, and supplier callers. Test that late success preserves a newer selection and that the current snapshot can clear.
- **N6 — T6 (B1, B2, AC1–AC5, AB1).** Capture the checked slugs when the dialog opens and submit only while the edit context and selection are current. Build the form with the shared request schema, React Hook Form, and `SelectForm`. Use the captured slugs as form defaults and show only the status field. Send through the mutation hook. Map 400 and 422 through `handleApiFormError` and show unmapped issues as a form message. Show structured blockers in the dialog and other errors through the existing toast. Test permissions, Trash, cancel, pending double submission, cross-page checked-only payload, the 500 limit, and blocker removal. For a 5xx response, assert that the toast appears and the checked selection stays.

### Review and verification

Run the backend and frontend security gates after their respective tracks. Record the evidence in `docs/reviews/` and stop at the required gates.
Run independent code reviews at the Full-tier checkpoints. Run `backend-verify` and `frontend-verify` after the reviews. Record the actual results.
Before opening the PR, fetch `origin/main` and merge its latest commit into the feature branch. Record the merge SHA in a ledger row.
If Prisma files change, run `prisma migrate deploy` from `apps/api` with each isolated worktree database URL. Regenerate the Prisma client.
Run `backend-verify` and `frontend-verify` on the merge head. If the reviewed feature diff changes, send that head through review under `POLICY.md`.
Repeat this check if `origin/main` advances before the PR opens.

Use a disposable worktree development database and an isolated `_test` database and Redis slot. Record their targets at execution preflight.

## Ownership

All tracks run in the separate `feature/fg-bulk-status` worktree.

| Track | Owner | May write | Must not write |
|---|---|---|---|
| contract | Codex, this session | T1 shared contract and test | Application sources |
| be | Codex, this session | T2–T3 FG service, controller, route, tests, and backend security evidence | Web sources and tests |
| fe | Codex, this session | T4–T6 FG features, selection hook, tests, and frontend security evidence | API and shared sources |
| docs | Codex, this session | T7 module docs, index, UIT, and Postman collection. Product status, plan ledger, and review records | Application sources |

## Execution Context

- Execution mode: `1` (full execution), user approval 2026-11-11
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `codex:this session`
- Doc reviewer: `claude:opus`, high effort
- Main executor (contract + be): `codex:this session`
- FE executor: `codex:this session`
- Parallel executors: `none`
- Code reviewer: `claude:opus`, high effort
- Review cap: `5` per stage
- Finish: `push + draft PR + CI check` after passing verification, user approval 2026-11-11
- GitHub tracking: `no`
- Team mode: `solo`
- Contract SHA: `e59399f2512342df8eb95e2b7a73d172d7b605e6`
- Fork SHA: `n/a`, one inline worktree
- Base commit: `4366abd2` before implementation
- Environment per track: one local worktree. Dev database `flamboyan_fg_bulk_status`, Redis 14. Test database `flamboyan_fg_bulk_status_test`, Redis 15. Test owner Codex, this session. No app server for automated suites.

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| review-PLAN-r1 | plan | claude:opus (high) | 6bed3dad → 6bed3dad | Claude Code read-only plan review | REVISE, 2 medium | `docs/reviews/2026-11-10-fg-bulk-status-plan-r1.md` |
| review-PLAN-r2 | plan | claude:opus (high) | 4bfdcc74 → 4bfdcc74 | Claude Code scoped plan review | APPROVED, 0 high or medium | `docs/reviews/2026-11-10-fg-bulk-status-plan-r2.md` |
| review-PLAN-r3 | plan | claude:opus (high) | 9820c0a1 → 9820c0a1 | Claude Code scoped plan review | APPROVED, 0 high or medium | `docs/reviews/2026-11-10-fg-bulk-status-plan-r3.md` |
| launch | baseline | codex:this session | 4366abd2 → 4366abd2 | baseline suites in the isolated local worktree | pending | PostgreSQL and Redis test slot recorded above |
| verify | baseline | codex:this session | fc584ae2 → fc584ae2 | migrations, API build and gate, FG integration, shared gate, web gate and FG UI, parity | 0 after runtime retry | 1140 shared, 23 API architecture, 462 FG API, 2374 web logic, 102 FG UI. Prisma and Vitest child runtime setup recovered under L079. |
| task | T1 | codex:this session | fc584ae2 → e59399f2 | FG schema tests, shared gate, parity, API and web typecheck | 1 RED → 0 | 86 focused, 1151 shared, 0 parity findings, 3 type/build tasks green. No migration. |
| task | T2 | codex:this session | 5300a179 → b8bb5e65 | FG service and Prodev guard tests | 1 RED → 0 | 69 tests passed, including overlap and adoption races. |
| task | T3 | codex:this session | b8bb5e65 → b5c84670 | FG route tests | 1 RED → 0 | 45 tests passed. Auth, strict JSON, body limit, conflict details, and audit verified. |
| security | be | codex:this session | b5c84670 → b5c84670 | backend security checklist | PASS | `docs/reviews/2026-11-11-fg-bulk-status-be-security.md` |
| review-CODE-r1 | be | claude:opus (high) | 9fe0dd2a → 9fe0dd2a | backend CODE review | APPROVED, 0 high or medium | `docs/reviews/2026-11-11-fg-bulk-status-code-be-r1.md` |
| review-CODE-r2 | be | claude:opus (high) | 53c00445 → 53c00445 | scoped backend fix review | APPROVED | `docs/reviews/2026-11-11-fg-bulk-status-code-be-r2.md`. Affected API tests: 114 pass. |
| task | T4 | codex:this session | 4e33c9ef → 69e9c43e | FG client, mutation and related cache tests | 1 RED → 0 | 22 tests passed. |
| task | T5 | codex:this session | 69e9c43e → a4bf5a95 | selection hook test | 1 RED → 0 | 3 tests passed, including new-selection and changed-context races. |
| task | T6 | codex:this session | a4bf5a95 → b4080689 | FG and reports UI tests, conventions, architecture, typecheck, added-line checks | 1 RED → 0 | 152 related UI tests, 9 focused UI tests after test-option fix, typecheck passed. User selected automated testing. |
| security | fe | codex:this session | b4080689 → b4080689 | frontend security checklist | PASS | `docs/reviews/2026-11-11-fg-bulk-status-fe-security.md` |
| task | T7 | codex:this session | 36244ea6 → 93ea7628 | Postman validation, plan rendering, and links | 0 | Docs implemented. Browser UIT not run by user choice. |
| merge | origin/main | codex:this session | d7f517eb → 70401aff | fetch and merge origin/main at 1886f392 | 0 after conflict resolution | Preserved both FG permission and refetch test groups. Prisma paths unchanged. |
| verify | merge integration | codex:this session | 70401aff → 90821a05 | FG logic and UI tests | 1 RED → 0 | 23 logic and 11 UI tests passed. Forwarded exclude_status and preserved the refetch test selector. |
| review-CODE-r1 | fe | claude:opus (high) | 0f48218c → 0f48218c | frontend CODE review | APPROVED, 0 high or medium | `docs/reviews/2026-11-11-fg-bulk-status-code-fe-r1.md` |
| review-CODE-r1 | whole branch | claude:opus (high) | afa9a212 → afa9a212 | whole-branch integration review | APPROVED, 0 high or medium | `docs/reviews/2026-11-11-fg-bulk-status-code-branch-r1.md` |
| verify | final backend | codex:this session | 7016c71b → 7016c71b | backend-verify, PostgreSQL 16 retry | 1 timeout → 0 | Bun pin, Prisma validate and generate, both migration statuses, API conventions, architecture and types passed. Shared: 1151 pass. PostgreSQL 14: 4935 pass, 1 timeout in the existing Purchase Order candidate test. PostgreSQL 16: 4936 pass. L065. |
| verify | final frontend | codex:this session | 7016c71b → 7016c71b | contract build and typecheck, web check, logic and UI, route tree, added-line checks | 0 | Architecture: 10 pass. Logic: 2383 pass. UI: 1561 pass. No added-line hits or route tree changes. Automated verification only. L079. |
| verify | CI fallback | codex:this session | 7016c71b → 7016c71b | architecture without env files and migration suite on PostgreSQL 16 | 0 | 23 architecture and 195 migration tests passed. GitHub Actions could not start on main at 1886f392 due to billing or a spending limit. L065. |
| verify | finish | codex:this session | 7016c71b → 7016c71b | security, strict parity, Postman, workflow, root tooling, and lessons check | 0 | Security PASS for both scopes. Parity: 0 errors, 0 warnings. Postman valid. Root tooling: 115 tests passed and types passed. Lessons check passed. L065 and L079 cover the local retries. No lesson for intentional RED tests or low review dispositions. |
