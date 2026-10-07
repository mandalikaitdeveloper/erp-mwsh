# FG Issuance Multi-channel Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` for inline execution, or `subagent-driven-development` when delegation is selected. Complete tasks with checkbox tracking and retain verification evidence.

**Goal:** Import quantities for multiple FG channels in one wide CSV, preserving blank values and applying explicit zero.

**Architecture:** Extend the current preview/cache/BullMQ/worker pipeline. Normalize wide CSV cells into distinct FG/channel write entries and reuse guarded transactional bulk upserts. Keep legacy single-channel imports compatible; no DB migration.

**Tech Stack:** Bun 1.3.14, Zod, Hono, Prisma/PostgreSQL, Redis/BullMQ, TanStack Start/Query, React, Vitest.

## Execution Context

- Execution mode: `FULL EXECUTION` — user selected `1`, 21:15 WIB.
- Executor: root controller; BE/FE consumers delegated after shared contract commit per repository parallel rule.
- Branch: `feature/fg-issuance-multichannel`
- Base and PR target: `main`; inspected base `295e8d9d`.
- Approved spec: `docs/superpowers/specs/2026-10-07-fg-issuance-multichannel-design.md`, commit `91d920f3`; user approved continuation at 21:12 WIB.
- Workspace: current feature branch; user explicitly selected in-place work, 21:17 WIB. Preserve ignored env files and unrelated changes.
- Owner: root coordinates phase gates, evidence and test slots. Assign BE/FE owners only after user selects executor and contract is committed.
- Database/Redis slot: root exclusively owns `flamboyan_test` / Redis DB `1`; backups precede runners; agent runner requires controller handoff.
- Browser: skipped — explicit `no`, 21:17 WIB. Do not start servers/browser for this scope.

## Global Constraints and SOP Compliance

Carry both complete SOP tables from the approved spec as binding constraints:
R001–R009/CS1, D1, L1–L3, N1/N2, B1, C1/C2/S1 and F001–F007,
FS1, FL1–FL3, FN1. Shared schemas own wire DTOs; BE re-exports and FE imports
directly. No `any`, lazy `unknown`, unchecked casts, `z.coerce`, raw SQL string
interpolation, framework-aware services, per-row Prisma queries or unrelated
refactors. Controllers retain named `sendSuccess`, explicit statuses and
activity logs; routes retain validation/default export and import permission.
Existing DB indexes cover the queries. No new schema/migration/env/runtime or
registration requirement. Export endpoints are N/A; sample CSV uses BOM/CRLF.
UI uses semantic tokens, existing shadcn primitives, Form wrapper, responsive
bordered table, and components below 400 lines. Typed `useForm*` mutations use
shared DTOs and `ApiClientError`; reuse existing query factory and invalidation.

Dependency order: Task 1 DB/baseline → Task 2 tested shared contract commit →
Tasks 3–5 BE track and Tasks 6–7 FE track may proceed independently → Task 8
reviews → Task 9 docs/gates/artifact. FE does not wait for a running API.
Within tracks preserve service → controller/routes and transport → hooks → UI.
Shared files have one writer; DB/Redis tests have one controller-assigned owner.
Security/code review gates pause as required by the selected execution mode.

## File Boundaries

- Shared owner: `packages/shared/src/inventory/issuance/fg/import/import.schema.ts`
  and new adjacent `import.schema.test.ts`.
- BE owner: `apps/api/src/modules/application/inventory/issuance/fg/import/`
  `import.schema.ts`, `import.service.ts`, `import.controller.ts`,
  `queue/issuance-import.worker.ts`, `queue/issuance-import.queue.ts` only if needed;
  `bulk/bulk.upsert.ts` only for a demonstrated failing regression.
- BE tests: `apps/api/src/test/inventory/issuance/fg/import/`
  `import.service.test.ts`, `import.worker.test.ts`, `import.routes.test.ts`,
  `import.bulk.test.ts`.
- FE owner: `apps/web/src/features/inventory/issuance/fg/import/`
  `import.service.ts`, `use.import.ts`, `components/upload-panel.tsx`,
  `components/preview-table.tsx`, `components/progress-panel.tsx`.
- FE tests: `apps/web/src/test/inventory/issuance/fg/import/`
  `import.service.test.ts`, `use.import.test.tsx`, `components/index.test.tsx`.
- Root owns this plan, `CHANGELOG.md`, API guide
  `apps/api/docs/fg-issuance-import.md`, verification report
  `docs/superpowers/reviews/2026-10-07-fg-issuance-multichannel-verification.md`,
  and Downloads template. Plan checklist serves as task-specific TODO because
  root `TODO.md` and `docs/TODO.md` do not exist.

### TASK 1: Context, DB no-change gate and focused baseline

**REQUIRED SKILL:** `feature-context-load`, `backend-database`, `backend-testing`, `frontend-testing`, `using-git-worktrees`.

- [x] Load approved spec, execution prompt, relevant layer references and current import files. `codegraph explore` is unsupported locally; use supported tool if found, otherwise document direct-file fallback.
- [x] Inspect `IssuanceChannel` and `FGIssuance` in `apps/api/prisma/schema.prisma`; record existing unique/index coverage and no migration/generation change.
- [x] Confirm `bun --version` is 1.3.14 and commands below match package scripts. Resolve `.env.test` DB/Redis identities without printing credentials; stop on unexpected target.
- [x] Back up/validate shared test DB before reset-capable preload; root records exclusive slot owner, target, runner and cleanup/restore procedure in verification report.
- [x] Run baseline in each package; BE requires approved host access for localhost services:

```sh
# packages/shared
bun test src/inventory/issuance/issuance.schema.test.ts
# apps/api — exclusive test slot
bun test --serial --timeout 60000 src/test/inventory/issuance/fg/import/
# apps/web
bun run test src/test/inventory/issuance/fg/import/
```

Expected: all existing scoped tests pass. A failure is investigated before edits.
Release slot after runner exits/cleanup; preserve backups until all dependent
tests finish. Do not run app suites for plan-only changes.

### TASK 2: Shared contract and internal job compatibility

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `backend-testing`, `backend-import-pipeline`.

Files: shared schema/new shared test; BE `import.schema.ts`.

- [x] Write contract tests for multi-channel entries, invalid metadata, qty boundaries, legacy preview/result acceptance, and strict execute body. Run the new test to observe RED.
- [x] Add typed metadata to preview/result: optional `mode: "single" | "multi"`, `source_rows`, `empty_cells`, `channels: {code,name}[]`; preview entries add `source_row` and optional `channel_code`. Retain legacy fields. Require all metadata/channel fields for multi mode through schema refinement. Absent mode means legacy single; do not silently treat malformed multi as legacy.
- [x] Keep execute `channel_code` optional at JSON schema; service validates it against cached mode. Result `channel_code` becomes optional for multi, remains required for legacy/single through refinement; add ordered `channel_codes` for multi summaries. Job schema accepts missing mode as legacy and requires single-channel code for single jobs; multi jobs derive channels from validated owner cache.
- [x] Set finite/nonnegative/int32 qty constraints in the existing row and response schemas; parse nonblank CSV qty through current validated CSV boundary. Blank detection happens before numeric preprocessing.

```ts
const qty = z.number().finite().int().min(0).max(2_147_483_647);
// Inside the shared preview refinement:
if (data.mode === "multi") {
  // Require metadata, distinct non-ALL channel codes, and entry membership.
  // Add path-specific Indonesian validation issues rather than forced casts.
}
```

- [x] Test that no valid multi preview can contain `ALL`, missing channel metadata, duplicate channel codes, unknown entry channel, or missing source-row index. Negative counts, inconsistent total/valid/invalid, and corrupt cached rows must fail validation.
- [x] Run GREEN: `bun test src/inventory/issuance/fg/import/import.schema.test.ts src/inventory/issuance/issuance.schema.test.ts` in shared, then `bun run check` and `bun run typecheck`. Repair additive DTO fixture impact without weakening assertions.
- [x] Commit shared/internal contract with passing tests; record commit SHA. Consumer work starts only after this gate.

### TASK 3: Preview parsing and execute channel resolution

**REQUIRED SKILL:** `backend-service`, `backend-import-pipeline`, `backend-type-safety`, `backend-testing`.

Files: BE import service and service tests. Depends on Task 2.

- [x] Add service fixtures for two eligible FG codes and two active channels; create them in real test DB with unique prefixes and scoped cleanup.
- [x] Add RED tests: wide preview, zero vs blank, header normalization, duplicate SKU, structural/header/channel failures, invalid qty, malformed width, all-empty file, 5,000 source-row and 50,000 expanded-entry caps. Keep 10 MB route limit.

```ts
const csv = Buffer.from("SKU,ISS_MULTI_A,ISS_MULTI_B\nISS-MULTI-FG,0,\n");
const result = await importService.preview(csv, ACTOR);
expect(result.rows).toEqual([
  expect.objectContaining({ code: "ISS-MULTI-FG", channel_code: "ISS_MULTI_A", qty: 0 }),
]);
expect(result).toMatchObject({ mode: "multi", total: 1, empty_cells: 1 });
```

- [x] Detect mode, validate headers, batch-load master channels and FG, then expand only nonblank channel cells. Reject mixed `SKU`/`CODE`/`QTY`, duplicate/empty/ALL/unknown/inactive headers. Resolve normalized master codes without hard-coding seed list; reject normalization collisions. Count duplicate source SKUs before expansion so every corresponding nonblank entry is invalid.
- [x] Enforce source-row/entry bounds before cache allocation; keep partial-valid behavior. Cache a schema-validated owner preview with entry/source/empty counts and ordered channel metadata.
- [x] Add execute RED tests: multi ignores no selector and rejects supplied selector; rechecks active channels; legacy default `ALL`; no cache, expired/foreign/corrupt cache, future period, concurrent lock, enqueue error cleanup.
- [x] Execute parses cache, validates mode/channels, acquires/releases existing lock correctly, preserves deterministic jobId/retry behavior, and queues typed multi or legacy job. Use batched master reads, not one query per channel.
- [x] Run `bun test --serial --timeout 60000 src/test/inventory/issuance/fg/import/import.service.test.ts` in API; inspect exit and cleanup. Commit focused service change and evidence.

### TASK 4: Worker normalization and guarded writes

**REQUIRED SKILL:** `backend-import-pipeline`, `backend-service`, `backend-type-safety`, `backend-testing`.

Files: worker, worker tests, bulk tests; bulk service only if necessary. Depends on Task 3.

- [x] Add RED worker tests for two SKUs/two channels, legacy cached job, missing/inactive channel after preview, deleted/pending FG, corrupt cache, and duplicate pair payload rejection.
- [x] Schema-parse job/cache; derive write channel for single from payload and for multi from each entry. Batch FG and channel reads. Validate all referenced channels before invoking any bulk write. Keep pair identity, not a SKU-only Map:

```ts
const key = JSON.stringify([row.code, row.channel_code]);
// A repeated pair in a validated cache is rejected, never last-row-wins.
```

- [x] Preserve removed-FG warnings, lock skips, ownership/TTL, progress `[10,50,100]`, worker registration and retry cleanup. Return mode/channel codes and source/entry/empty counts; never synthetic `ALL` for multi.
- [x] Add real DB bulk assertions: existing qty remains for blank/omitted cells, zero replaces nonzero, another period remains intact, retry produces same quantities, locked rows/raced locks remain unchanged. Existing `ALL` rows remain unchanged.
- [x] Preserve parameterized 500-entry chunk transactions and `WHERE fg_issuances.locked_at IS NULL`; do not claim file-wide atomicity. Test >500 entries to prove channel identity across chunks.
- [x] Run worker+bulk tests, then full scoped import directory in API with exclusive slot. Record GREEN and release slot. Commit worker change.

### TASK 5: HTTP boundary regression

**REQUIRED SKILL:** `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`.

Files: controller only as needed, existing route tests. Depends on Tasks 3–4.

- [x] Add RED route tests using existing app/token fixtures: wide multipart preview 201, multi execute without channel 202, supplied override 400, unknown/ALL headers 400, future-period rejection, cross-owner 404, lock 409, file/source/expanded limit 413, no auth 401, missing import permission 403.
- [x] Retain existing paths/registration, `getValidated`, permission middleware, thin controller and awaited activity logging. Controller forwards optional `channel_code` without inserting `ALL` before service has inspected mode.
- [x] Assert persisted period/channel values by processing the queued job through the existing worker test boundary; ensure HTTP-to-worker metadata matches shared contract.
- [x] Run `bun test --serial --timeout 60000 src/test/inventory/issuance/fg/import/import.routes.test.ts`; commit route/controller regression and evidence.

### TASK 6: Frontend transport, hooks and mode-aware request

**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`.

Files: FE service/hooks/tests. Depends only on Task 2 contract commit.

- [x] Add RED transport/hook regressions for multi request `{import_id,year,month}` with no selector, legacy request with channel, typed preview/channel metadata and safe result parsing. Preserve SSR-safe apiFetch/envelope handling, `ApiClientError` and polling/invalidation regressions.

```ts
const body = { import_id: preview.import_id, year: 2026, month: 10 };
await execute(body);
expect(apiFetchMock).toHaveBeenCalledWith(
  "/inventory/issuance/fg/import/execute", { method: "POST", json: body },
);
```

- [x] Import canonical response schemas directly and validate external preview/status data if needed for new mode discrimination. Do not add FE wire mirrors or edit global apiFetch.
- [x] Keep hook mutation generics and existing queryOptions; completion invalidates list and rekap exactly once per import. Use optional mode as single when reading pre-change compatible response.
- [x] Run `bun run test src/test/inventory/issuance/fg/import/import.service.test.ts src/test/inventory/issuance/fg/import/use.import.test.tsx` in web.
- [x] Commit focused logic and evidence after review checkpoint closure.

### TASK 7: Upload/preview/result UX

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`.

Files: three import panels, existing components/index.test.tsx. Depends on Task 6.

- [x] Update upload guidance with `SKU,<kode channel>...`, blank/zero semantics, active-channel header requirement and excluded ALL. Keep legacy format visible.
- [x] Preview labels `SKU`, `Channel`, `QTY`, `Baris CSV`, `Status`, `Error`; distinguish source-row count, write-entry count and empty-cell count. Preserve invalid entries and partial-import warning. Hide channel selector for multi and omit it from submitted body; legacy form retains default/channel picker.

```tsx
{preview.mode !== "multi" && (
  <SelectForm control={form.control} name="channel_code" label="Channel" options={channels} />
)}
```

- [x] Build execute body from validated form without channel when multi; do not spread a hidden default `ALL` into requests. Use existing Form/error helpers and standard controls. Disable execution when zero valid entries or while submitting.
- [x] Result shows period, channel list and applied/skipped/empty summaries without one fabricated channel. Keep loading/failed/no-result/unknown states and retry/back actions.
- [x] Update existing UI tests and add focused conditional-submit integration coverage because hidden selector/default leakage is a concrete behavior risk. Presentation-only styling needs no new snapshot tests.
- [x] Run `bun run test src/test/inventory/issuance/fg/import/components/index.test.tsx`. Browser declined; planned case matrix recorded without execution.
- [x] Commit UI/evidence after review checkpoint closure.

### TASK 8: Security and code reviews

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `requesting-code-review`, `receiving-code-review`.

- [x] Inspect full change against approved spec and both SOP tables; verify owner/auth/permissions, cache schema/version compatibility, entry caps, numeric boundaries, channel mapping, lock/retry guards, safe SQL, untrusted strings and no secrets.
- [x] Run BE/FE security reviews and record mandatory evidence markers in verification report. Present findings and wait for explicit go-ahead at repository fixed gates; do not silently infer review approval from FULL mode.
- [x] Run track/whole-branch quality reviews; verify spec coverage before code quality. Apply approved fixes through receiving-code-review; rerun affected evidence only.
- [x] Record base SHA, shared contract SHA, reviewed files, findings/resolution and remaining checks. No new unrelated work.

### TASK 9: Documentation, final gates and CSV delivery

**REQUIRED SKILL:** `verification-before-completion`, `xlsx`; `backend-export-csv` only if an export endpoint is added (outside approved scope).

- [x] Update CHANGELOG and task checkboxes. Write `apps/api/docs/fg-issuance-import.md` with exact path/auth/body/response/error matrix, legacy and wide CSV, counts, channel and blank/zero rules, ALL behavior, bounds and chunk-level commit/retry semantics. Inspect existing Postman collection; update affected request examples if applicable, validate locally without cloud push. No README/env change unless implementation adds an actual script/env requirement; no architecture change because pipeline is retained.
- [x] Complete required gates after fixes stabilize, serialized for heavy processes:

```sh
# packages/shared
bun run gate
# apps/api — check/typecheck then real test slot
bun run gate
bun run test
bun run build
# apps/web
bun run gate
bun run test:ui
bun run build
# repository root
bun run check:workflow
bun run check:parity
bun run check:security
git diff --check
```

Expected: all commands exit 0, tests pass, builds succeed. Migration suite N/A
because no migration changed. Root test/build N/A because shared/API/web gates
cover affected production packages; run additional root tooling tests only if
tooling changes. Required remote CI remains separate from local evidence.

- [x] Confirm test runner/children exited, release exclusive slot and restore verified test backup after dependent tests finish. Record restoration evidence without credentials.
- [x] Verify current active master channel codes using existing authenticated read boundary or approved DB read; exclude ALL. If live verification unavailable, deliver a clearly labeled seed-based example and disclose lack of live master verification.
- [x] Replace `/Users/mikaeladityan/Downloads/template-import-issuance-fg.csv` with wide header and placeholder SKU, UTF-8 BOM, comma separator and CRLF. Preserve other three templates. Read back CSV and validate header against verified codes; the artifact uses no production quantities. Downloads write requires host escalation.
- [x] Final evidence states implementation/test/build/browser/template status separately. Commit intended files with hooks; push/PR only if requested. Never claim remote CI, merge or deployment without corresponding evidence.

## Plan Self-review

Spec coverage: CSV rules/limits → Tasks 2–3; mode/legacy cache/job compatibility →
Tasks 2,4,6; atomic locks/retries/channel identity → Tasks 3–5; frontend and
template → Tasks 6–7,9; security/SOP/gates/docs → Tasks 8–9. No migration,
Forecast engine change, historical ALL cleanup, RM change, or Stock import change.
All code tasks name file owners, dependencies, skills and focused commands.
Execution mode FULL EXECUTION and controller/delegated consumer ownership are
recorded above after explicit user selection.

## Verification Ledger

| Phase | Owner | Evidence | Status |
| --- | --- | --- | --- |
| Spec | Root | `91d920f3`, user approval 21:12 WIB | Approved |
| Plan | Root | Workflow/diff/reference checks, commit `3f5017ec` | Approved; FULL execution |
| DB/baseline | Root | API22/shared24/FE27; backups validated | Complete |
| Contract | Root | `b1b7de9a`, RED/GREEN30, shared gate521 | Complete |
| BE | backend_impl | Scoped44 + root full2813, check/typecheck/build PASS | Complete |
| FE | frontend_impl | Scoped38, logic956/UI862, check/build PASS | Complete |
| Reviews/gates/CSV | Root | BE/FE independent review and all final local gates PASS; go-ahead21:41 | Complete; final commit follows |
