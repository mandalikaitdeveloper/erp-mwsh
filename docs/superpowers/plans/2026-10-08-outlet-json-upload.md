# Outlet Sales and BARDAT JSON Upload Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` or `executing-plans` to implement this plan task-by-task after execution mode and executor are explicitly selected. Steps use checkbox syntax for tracking.

**Goal:** Upload, preview and atomically replace monthly Sales/BARDAT JSON files on persistent local VPS storage without inserting raw rows into PostgreSQL.

**Architecture:** One shared upload feature supports two permission-gated page/API mounts. Shared Zod contracts validate rows and wire responses; backend services batch-match existing master codes, keep owner-bound preview sessions in Redis and commit compact files with replacement checks. Existing master Outlet is reused; list/detail and Forecast calculation are outside this plan.

**Tech Stack:** Bun 1.3.14, Hono, Zod 4, existing Prisma/PostgreSQL and ioredis, local filesystem, TanStack Start/Query, React 19, Vitest, shadcn.

## Execution Context

- Execution mode: `FULL EXECUTION — user selected 1; applies to Codex frontend track`
- Executor: `Codex — frontend only; OpenCode — backend/shared prerequisite owner`
- Workspace preference: `Current checkout — explicitly selected by user; no additional worktree`.
- Branch: `feature/outlet-json-upload`; base/PR target: `main`.
- Base SHA: `af793349`; approved spec commit: `4ec8fb35`.
- Spec: `docs/superpowers/specs/2026-10-08-outlet-json-upload-design.md`.
- Shared contract commit: `611724ab`; fresh 11 upload schema tests and shared check passed before FE consumer implementation.
- Database prerequisite: existing Outlet/FinishGood code/deleted_at indexes inspected; no schema/migration change required for file-backed uploads.
- Test-resource owner: execution controller assigns one exclusive real test DB/Redis slot; record targets privately, command/session, environment verification and release.
- Current status: FE implementation and automated checks complete; user approved both FE review checkpoints and FE commit. OpenCode owns BE/shared work. Browser verification skipped without explicit yes; runtime visual/API acceptance and whole-branch readiness remain separate.

## Global Constraints

- Follow approved spec and `docs/ai-development-flow.md`; no new raw-data or metadata tables.
- Database reads for auth/master and existing activity-log writes remain allowed.
- Sales/BARDAT files contain only outlet_code, product_code, date, quantity; re-upload replaces one complete kind/month. Preserve zero; merge duplicate valid rows by sum.
- Invalid rows are skipped with source array index; malformed/root/empty/mixed-period/limit/all-invalid files reject entirely. Valid calendar dates from invalid rows also participate in mixed-period detection.
- Master availability = code matches `deleted_at: null`; do not invent status filtering.
- Shared schemas only; BE re-export, FE direct imports; no local wire mirrors, no `z.coerce`, no any/unchecked casts. Narrow parsed external JSON immediately.
- Functional typed services; Prisma access only service; batch code lookup, no N+1. Thin controllers, sendSuccess, explicit HTTP codes, audit successful POSTs. Route default export and specific mounts before `/:slug`.
- New permission registry entries and every BE/FE enforcement layer are required.
- Preview does not write active files. Execute verifies owner/kind, locks session/period, rechecks revision and master, writes temp + flush/close + same-filesystem atomic rename.
- Redis failure/lease loss cannot silently bypass coordination. Compare-token renewal/release; always release in finally. Do not treat filesystem and Redis as a single transaction.
- Only a single VPS shared disk deployment is supported; no public raw-file route. Production storage root must be absolute and outside deployment tree. No writes to `/Users/mandalika/Desktop/results` or actual VPS in tests.
- RED/GREEN for shared, BE and FE data/state logic. Presentation uses visual/browser evidence; existing UI/CI gates stay required. Ask browser verification only at execution per frontend-testing.
- Read full task skills before work; task ledger records owner, layer, mode, files, input/output gate, command/results and content SHA. Reviews inspect full diffs; fixes reopen affected verification.
- Missing DESIGN/reference/gotchas docs use the spec's documented operational fallback; do not create unrelated global docs or change workflow skills.

## File ownership and dependencies

| Unit | Files | Responsibility |
| --- | --- | --- |
| OpenCode | packages/shared/src/outlet/upload/upload.schema.ts + tests; enums.ts; rbac/permissions.ts | File row/wire contracts, limits, two upload permission keys |
| OpenCode | apps/api/src/modules/application/outlet/upload/* | Parsing/validation/session/orchestration, controller/route |
| OpenCode | apps/api/src/lib/atomic-json-file.ts + tests | Generic path-safe file hash/atomic replacement, no master/business imports |
| OpenCode | apps/api/src/config/env.ts, .env.example, outlet.route.ts | Storage setting and mounts |
| Codex | apps/web/src/features/outlet/upload/* + two page routes | Transport/query/hooks/shared upload UI |
| Codex | apps/web/src/components/layout/sidebar.config.ts | Upload menu entries without changing master permission |
| OpenCode BE docs / Codex FE UIT and evidence | module docs/Postman/UIT/review report | Respect separate document ownership; serialize shared plan/ledger edits |

Task 0 → Task 1 → consumer fork: Tasks 2–4 backend and Tasks 5–6 frontend.
Task 3 depends on Task 2 validation/session contract; Task 4 depends on Tasks 2–3.
Task 6 depends on Task 5, not a running API. Task 7 waits for both tracks.
Task 8 integrates verified tasks/docs. Only parallelize when explicitly selected executor
and host capabilities permit; serialize shared-file edits and real DB/Redis runners.

### TASK 0: Inspect prerequisite and establish bounded baseline

**REQUIRED SKILL:** `feature-context-load`, `backend-database`, `using-git-worktrees`, `verification-before-completion`.

**Owner:** Controller. **Files:** Read spec; `apps/api/prisma/schema.prisma`, existing Outlet route/shared schema, upload neighbor and package scripts. No schema migration.

**Verification:** `git status --short`, `bun --version`, root `bun run check:bun`; inspect unique code and deleted_at indexes. Run root `bun run check:parity` and `bun run check:workflow`; all exit 0. Record baseline and known missing reference docs.

- [ ] Read approved spec and plan fully; resolve workspace preference and allowed branch. Record chosen mode/executor before writing implementation files.
- [ ] Inspect full `Outlet` and `FinishGood` models, unique code indexes and existing RBAC/auth/logger. Record no-model/no-migration decision with paths and commit.
- [ ] Confirm installed Bun supports package runner flags. Inspect `.env.test` targets without printing secrets; authorize exclusive isolated PostgreSQL/Redis slot before any backend tests that reset them.
- [ ] Establish affected existing regression baseline after targeting is verified: from `apps/api`, `NODE_ENV=test bun test --serial --timeout 60000 src/test/outlet/outlet.schema.test.ts src/test/outlet/outlet.service.test.ts src/test/outlet/outlet.routes.test.ts`. Known sandbox-localhost restrictions use established escalation path without first retrying a blocked sandbox.
- [ ] Record command/exit/result and release test slot after runner exits. Diagnose baseline failures before implementation.

### TASK 1: Author and commit shared upload contracts and permissions

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `backend-testing`, `rbac-permissions`.

**Owner:** Contract owner. **Files:** Create `packages/shared/src/outlet/upload/upload.schema.ts` and `upload.schema.test.ts`; modify `packages/shared/src/enums.ts` and `packages/shared/src/rbac/permissions.ts`.

**Verification:** From shared: `bun test src/outlet/upload/upload.schema.test.ts`, `bun run check`. Root `bun run check:parity`; response fields and exported Schema/DTO pairs pass conventions. Record contract commit.

- [ ] Add failing strict row tests before implementing schema:

```ts
import { expect, test } from "bun:test";
import { OutletUploadRowSchema, RequestOutletUploadSchema } from "./upload.schema";
const row = { outlet_code: "PMS", product_code: "15GL-GOR", date: "2026-04-07", quantity: 1 };
test("strict quantity and calendar date", () => {
  expect(OutletUploadRowSchema.safeParse(row).success).toBe(true);
  for (const quantity of [-1, "1", null, true, Infinity])
    expect(OutletUploadRowSchema.safeParse({ ...row, quantity }).success).toBe(false);
  expect(OutletUploadRowSchema.safeParse({ ...row, date: "2026-02-30" }).success).toBe(false);
});
test("legacy extras are discarded", () => {
  expect(OutletUploadRowSchema.parse({ ...row, product_id: 42, outlet_id: null, errors: [] })).toEqual(row);
  expect(RequestOutletUploadSchema.safeParse({ upload_id: "../sales/2026-04.json" }).success).toBe(false);
});
```

- [ ] Observe RED, then implement strict row validation using trim/max50/max100 codes and validated YYYY-MM-DD/year2000–2100. Use plain `z.object` stripping extras, strict finite nonnegative quantity. Introduce `OUTLET_UPLOAD_KIND = ["SALES", "BARDAT"] as const` in shared enums and limits 10 MiB, 50_000 rows, 1800-second preview TTL.
- [ ] Implement matching Schema/DTO pairs named in spec. Lock detailed shapes:

```ts
// These properties form the shared wire contract; exported types derive from Zod.
// Preview summary:
{ total_rows: 0, valid_rows: 0, invalid_rows: 0, stored_rows: 0,
  outlet_count: 0, product_count: 0, total_quantity: 0 }
// Preview:
{ upload_id: "b6c7e081-22e1-4dc0-98a6-6b8c312ba5cc", kind: "SALES", month: 4, year: 2026,
  expires_at: "2026-10-08T06:30:00.000Z", original_filename: "sales.json", replaces_existing: false,
  current_revision: null, summary: { total_rows: 1, valid_rows: 1, invalid_rows: 0,
    stored_rows: 1, outlet_count: 1, product_count: 1, total_quantity: 1 } }
// Invalid item: row_number integer >=1, optional sanitized codes/date, reasons string[].
// GET preview: { preview: PreviewDTO, invalid: PaginatedResponse<InvalidDTO, QueryDTO> }.
// Execute result:
{ upload_id: "b6c7e081-22e1-4dc0-98a6-6b8c312ba5cc", kind: "SALES", month: 4, year: 2026, stored_rows: 1,
  invalid_rows: 0, replaced: false, revision: "a".repeat(64), saved_at: "2026-10-08T06:05:00.000Z" }
```

Use `zDate` for timestamps, shared URL helpers for page/take, UUID upload_id,
64-hex revision/null, strict month/year/count constraints. Define and test a shared
`ResponseOutletUploadDetailSchema/DTO` for the GET composite; reuse canonical
pagination shape rather than creating a differently shaped wrapper. Add response
serialization and URL boundary tests; no dead schemas or named create/update derivatives.

- [ ] Add `salesUpload`/`bardatUpload` under `CATALOG.outlet` with keys
  `outlet:sales:upload` and `outlet:bardat:upload`, descriptions in Indonesian.
  Check derived `PERMISSIONS.outlet.salesUpload/bardatUpload` and ALL_PERM_KEYS;
  do not seed/grant non-system positions automatically.
- [ ] Run GREEN/check/parity, commit `feat(outlet): define JSON upload contracts`, record SHA and hand it to both consumer tracks.

### TASK 2: Build JSON validation and owner-bound preview sessions

**REQUIRED SKILL:** `backend-service`, `backend-schema-dto`, `backend-type-safety`, `backend-testing`.

**Owner:** Backend. **Files:** Create `apps/api/src/modules/application/outlet/upload/upload.schema.ts`, `upload.utils.ts`, `upload.shared.ts`, `upload.service.ts`; tests `apps/api/src/test/outlet/upload/upload.validation.test.ts` and `upload.preview.test.ts`.

**Verification:** API `NODE_ENV=test bun test --serial --timeout 60000 src/test/outlet/upload/upload.validation.test.ts src/test/outlet/upload/upload.preview.test.ts`; exact summary/row/error invariants; real Redis/DB. `bun run check` after stabilized backend integration.

- [ ] BE schema re-exports shared. Internal-only cache schema in `upload.shared.ts` narrows Redis JSON with Zod, including kind, owner, preview, sanitized rows, invalid items and output hash. Do not reuse unchecked generic `ImportCacheService.get<T>` for external/cache payloads.
- [ ] Write failing cases: root primitive/object/empty, mixed months even when one month's row has invalid quantity, 0, string quantity, impossible dates, extra fields, duplicates, aggregate Infinity, source row_number and limits. Fixtures use two existing master codes via unique test prefix and cleanup by prefix only.
- [ ] Implement pure structural validation into candidate rows and invalid reports. Detect periods from valid date fields independently of remaining row validity. Parse malformed JSON to BadRequestError; over-limit PayloadTooLargeError; never silently choose first month.
- [ ] In preview service, batch-read unique codes through `prisma.outlet.findMany` and `prisma.finishGood.findMany`, both deleted_at:null and minimal code selection. Use Sets for code validation; no per-row query. Add missing-code reasons, then merge only valid rows:

```ts
const merged = new Map<string, OutletUploadRowDTO>();
for (const row of validRows) {
  const key = JSON.stringify([row.outlet_code, row.product_code, row.date]);
  const existing = merged.get(key);
  const quantity = (existing?.quantity ?? 0) + row.quantity;
  if (!Number.isFinite(quantity)) throw new BadRequestError("Total quantity tidak valid");
  merged.set(key, { ...row, quantity });
}
const rows = [...merged.values()].sort((a, b) =>
  a.outlet_code.localeCompare(b.outlet_code) ||
  a.product_code.localeCompare(b.product_code) || a.date.localeCompare(b.date));
```

Import DTO/errors in the implementing file; retain source valid/invalid counts before
merge. If validRows is empty, 400. Hash exact compact bytes once and record output hash.

- [ ] Implement `prepareUpload(kind, file: File): Promise<PreparedUpload>` with
  internal Zod-derived PreparedUpload containing kind/month/year, source filename,
  sanitized rows, invalid reports, summary and output_hash. Implement typed session
  save/read/pagination functions in upload.shared.ts. Public service orchestration
  preview/getPreview/execute is composed in Task 3 when file hashing is available;
  Task 2 validation/session tests do not depend on Task 3 filesystem helper.
- [ ] Persist session Redis prefix `outlet:json:preview:<upload_id>` TTL1800,
  owner/kind inside validated payload. GET missing/wrong owner/wrong kind =404.
  Paginate invalid with GetPagination; GET contains no full valid rows.
- [ ] Test real active/soft-deleted Outlet/FinishGood, both kinds, ownership, expiry,
  duplicates and invalid pagination/total through preparation/session functions.
  Public preview-no-file-write integration belongs to Task 3. Run RED/GREEN,
  record evidence; commit `feat(outlet): validate JSON rows and preview sessions`.

### TASK 3: Implement persistent file storage and safe execute

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`, `rbac-permissions`.

**Owner:** Backend. **Files:** Create `apps/api/src/lib/atomic-json-file.ts`,
`apps/api/src/test/lib/atomic-json-file.test.ts`,
`apps/api/src/test/outlet/upload/upload.execute.test.ts`;
extend `upload.service.ts`, `upload.shared.ts`; modify env config and `apps/api/.env.example`.

**Verification:** API `NODE_ENV=test bun test --serial --timeout 60000 src/test/lib/atomic-json-file.test.ts src/test/outlet/upload/upload.execute.test.ts src/test/outlet/upload/upload.preview.test.ts`. Assert exact bytes on failed replacement and defined concurrency/replay outcomes.

- [ ] Test generic helper with temporary directories (`mkdtemp`, os.tmpdir) and
  `finally` cleanup of only that directory. Cover absent hash, existing hash,
  first-write/replacement, failure before rename, path escape rejection and reader
  consistency. Use scoped spies/fault-injection on filesystem boundary, never Prisma mocks.
- [ ] Implement `readRevision(path): Promise<string|null>` (ENOENT only -> null,
  other I/O -> StorageError) and `replaceJsonFile(path, bytes, assertLease)` generic
  primitive: create unique temp with exclusive creation in dirname(path), write,
  fsync, close, await lease guard, atomic rename, sync directory if supported,
  cleanup temp in finally. Do not suppress unexpected read/write errors or expose
  absolute paths to clients. Distinguish pre-rename failure from post-commit error.
- [ ] Add `OUTLET_JSON_STORAGE_DIR` server-only configuration. Production missing/
  relative root rejects feature operations with a clear storage configuration error;
  development documented absolute path; tests inject own absolute temp root before
  importing env-dependent service. Root may not resolve inside app source/static dirs.
  Server generates `sales|bardat/YYYY-MM.json`; original filename is display-only.
- [ ] Implement Redis compare-token lease helpers using Lua and SET NX PX:

```lua
-- renew: only the owning token extends the lease
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('PEXPIRE', KEYS[1], ARGV[2])
end
return 0
```

```lua
-- release: stale owner must not delete a newer owner's lock
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
```

Use unique random tokens, 120-second lease and awaited renewal every 30 seconds
while execute runs. Acquire session then period in fixed order, release both in
finally, stop/await heartbeat before return. No unobserved background renewal failures.

- [ ] Execute algorithm: load+narrow owner/kind session; return existing receipt
  without rewrite; acquire locks; reload session; recover committed output hash if
  current file equals expected sanitized hash; otherwise compare preview revision;
  revalidate unique master codes and reject 409 on changed master; assert lease;
  commit temp bytes; record minimal receipt and delete bulky row/report payload.
  Receipt keeps original result for TTL remainder. If receipt write fails after
  rename, retry recognizes committed hash; never rewrite over a newer revision.
- [ ] Compose public typed functions in upload.service.ts:
  `preview(kind, file: File, actorEmail): Promise<ResponseOutletUploadPreviewDTO>`;
  `getPreview(kind, uploadId, query: QueryOutletUploadDTO, actorEmail): Promise<ResponseOutletUploadDetailDTO>`;
  `execute(kind, body: RequestOutletUploadDTO, actorEmail): Promise<ResponseOutletUploadDTO>`.
  Preview calls prepareUpload, reads existing file hash, then saves owner-bound
  session with UUID/TTL. GET paginates validated session reports; execute follows
  the commit algorithm above. Test public preview does not create/replace active file.
- [ ] Concurrency tests: two executions same period cannot both commit stale
  revisions; conflicting kind/month remain independent; stale preview 409;
  ownership/kind mismatch 404; repeat execute returns same receipt and file bytes;
  failed receipt write after rename recovers; lost lease before commit preserves
  old file; old lock token cannot release/renew a newer lease.
- [ ] Prevent pause-after-lease-check overwrite with an additional non-expiring
  filesystem mutex in atomic-json-file.ts, path `<root>/.locks/<kind>-YYYY-MM.lock`.
  Acquire by atomic exclusive create; write PID and random ownership token, retain
  exclusivity from revision check through rename/receipt. Existing lock returns409
  while owner lives; do not expire/delete it on Redis TTL. Under a separate exclusive
  recovery lock, only reclaim an orphan when owner PID is proven dead; EPERM/unknown
  owner/unreadable metadata remains fail-closed, requiring operator inspection after
  stopping API processes. Compare stored token before unlink on normal release.
  Use same-host PID checks and never reclaim by age alone. Test lost Redis lease
  plus paused live owner: second process cannot enter rename; PID reuse conservatively
  blocks instead of permitting overwrite. Missing metadata after crash fails closed.
- [ ] Stale-temp cleanup only considers known server-generated temp pattern,
  age >24h and no live period lease; never deletes active JSON/unknown files.
  Test current temp preserved and aged orphan removed. Document filesystem backup,
  one-VPS limitation and inability to promise power-loss durability without host evidence.
- [ ] Run GREEN; commit `feat(outlet): persist validated monthly JSON uploads`.

### TASK 4: Wire protected API routes, upload boundary and audit

**REQUIRED SKILL:** `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`.

**Owner:** Backend. **Files:** Create `upload.controller.ts`, `upload.route.ts`,
`apps/api/src/test/outlet/upload/upload.routes.test.ts`; modify
`apps/api/src/modules/application/outlet/outlet.route.ts`.

**Verification:** API `NODE_ENV=test bun test --serial --timeout 60000 src/test/outlet/upload/upload.routes.test.ts src/test/outlet/outlet.routes.test.ts`; `bun run gate` once backend stable.

- [ ] Add route tests before route implementation for six endpoints with real
  fixtures/session/temp storage. Assert HTTP status, standard response envelope,
  `Response*Schema.safeParse(serialized.data)` and active-file bytes.
- [ ] Add a JSON-specific multipart boundary without altering the CSV helper's
  behavior. Accept file extension .json case-insensitively and MIME application/json,
  text/plain, application/octet-stream or empty; parse content as JSON regardless
  of MIME. Enforce file actual size and root row limit. Missing file/nonmultipart/
  unsupported extension/malformed =400; file/body/row limit =413.
- [ ] Route builder accepts validated kind, maps registry permission, guards each
  operation, bodyLimit(maxFile+1MiB) on preview, validate param/query on GET and JSON
  body on execute. Both mounts share implementation:

```ts
outletRoute.route("/sales/upload", createUploadRoute("SALES"));
outletRoute.route("/bardat/upload", createUploadRoute("BARDAT"));
// Place both before all master /:slug routes; upload.route.ts default-exports builder.
```

- [ ] Controllers get validated values and actor email, call service, audit POST
  successes with session/kind/period/count; `sendSuccess` 201 preview/200 GET/execute.
  No audit GET, no DB call/business validation in controller.
- [ ] Test 401 every endpoint; 403 with `is_system:false` and stripped permission;
  system bypass and positive key; wrong actor/kind, 422 body/param/query, 409 busy/
  stale/master change, replacement and filename traversal string treated only as
  display. Existing master /:slug tests ensure mount ordering has no regression.
- [ ] Run GREEN/gate, inspect audit entries, commit `feat(outlet): expose JSON upload endpoints`.

### TASK 5: Build typed frontend transport, queries and upload state

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-schema-dto`, `frontend-type-safety`, `frontend-testing`.

**Owner:** Frontend. **Files:** Create `apps/web/src/features/outlet/upload/upload.service.ts`,
`upload.queries.ts`, `use.upload.ts`, `upload-state.ts`; tests under
`apps/web/src/test/outlet/upload/{upload.service,upload.queries,use.upload,upload-state}.test.ts`.

**Verification:** Web `bun run test src/test/outlet/upload/`; `bun run typecheck`.
Can run against shared DTO mocks before backend endpoints exist.

- [ ] Write RED service tests intercepting apiFetch: correct kind/path,
  multipart field file, execute JSON upload_id, query page/take, response Zod parsing,
  malformed response ->ApiClientError502, API errors propagated.
- [ ] Implement functional typed preview/getPreview/execute; BASE(kind) returns
  `/outlet/sales/upload` or `/outlet/bardat/upload`; use shared schemas directly and
  parse untrusted API values before returning:

```ts
export const preview = async (kind: OutletUploadKindDTO, file: File): Promise<ResponseOutletUploadPreviewDTO> => {
  const formData = new FormData(); formData.append("file", file);
  const raw = await apiFetch<unknown>(`${base(kind)}/preview`, { method: "POST", formData });
  const parsed = ResponseOutletUploadPreviewSchema.safeParse(raw);
  if (!parsed.success) throw new ApiClientError(502, "Respons preview tidak valid");
  return parsed.data;
};
```

Implement `base` privately with exhaustive kind mapping. GET uses
ResponseOutletUploadDetailSchema; execute uses ResponseOutletUploadSchema;
no CSRF, axios or new auth storage.

- [ ] Query factory keys `['outlet-upload', kind, 'preview', uploadId, query]`;
  functions call getPreview. Test kind, session and page isolation; skipToken if
  no preview ID, no polling. Successful execute removes consumed preview queries
  for that session; do not invalidate unrelated master/Forecast queries.
- [ ] Hooks: `useFormOutletUpload(kind)` (File->PreviewDTO),
  `useActionOutletUpload(kind)` (RequestDTO->ResultDTO),
  `useOutletUploadPreview(kind, uploadId, query)` (GET factory), and
  `useOutletUploadState` for UI states. Explicit ResponseDTO/ApiClientError/Input
  generics; successful save notification and reset on new file; handle field/API
  errors in component. No dead 5-way list/detail hooks for nonexistent endpoints.
- [ ] Test pure state transitions selection→preview→saving→saved; changed file
  clears preview/result; save failure retains retryable preview, 404/expiry/409
  requires new preview; pending double-submit disallowed. Expiry computed from
  server expires_at + injectable clock; UI countdown does not invent server validity.
- [ ] GREEN/typecheck; commit `feat(outlet): add JSON upload frontend data flow`.

### TASK 6: Add Sales/BARDAT upload pages and navigation

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-ui-design`, `frontend-type-safety`, `rbac-permissions`, `frontend-testing`.

**Owner:** Frontend. **Files:** Create shared components
`apps/web/src/features/outlet/upload/components/{index,upload-panel,preview-summary,invalid-table,save-result}.tsx`;
routes `apps/web/src/app/(application)/outlet/sales/upload.tsx` and
`apps/web/src/app/(application)/outlet/bardat/upload.tsx`; modify sidebar.config.ts;
generated routeTree.gen.ts through existing router generator.

**Verification:** Web `bun run check`, affected data tests; UIT matrix Task 7.
No mandatory new component TDD for markup/style/standard button wiring.

- [ ] Route entries import shared component and permission key; example Sales:

```tsx
export const Route = createFileRoute("/(application)/outlet/sales/upload")({
  beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.outlet.salesUpload),
  component: () => <OutletJsonUpload kind="SALES" />,
});
```

Use same route shape with bardatUpload/"BARDAT". Selection initially has no query
to prefetch; do not request preview with empty ID. Regenerate route types using
existing TanStack tooling, not manual fabricated route declarations.

- [ ] Shared page assembles Form wrapper, .json input/dropzone and size UX guard,
  preview action and pending/error, summary (kind/month/source counts/stored count,
  outlets/products), replacement warning, paginated invalid table, expiry, save
  and cancel/new file. Use hooks Task 5; no parsing or master decisions in JSX.
- [ ] Wrap upload/save actions with matching `<Can>`; missing permission redirects
  via beforeLoad. Add separate gated sidebar links for Sales/BARDAT Upload; leave
  master `/outlet` and its `outlet:read` unchanged. No dead list links.
- [ ] Save success displays saved period/stored/invalid and Upload berikutnya;
  409 clearly directs preview ulang, 404/expiry disables save, failure does not
  display success. Double-submit disabled during mutation, keyboard focus restored
  on return to selection; render filename/code/error strings as text.
- [ ] Semantic palette/shadcn, Poppins, full-width mobile-first, table borders,
  accessible labels/focus/live error; each component <=400 lines. No token/raw
  rows localStorage, no public path/secret/config in client bundle.
- [ ] Run checks and meaningful state tests; commit `feat(outlet): add Sales and BARDAT JSON upload pages`.

### TASK 7: Contract docs, UIT, security and code review

**REQUIRED SKILL:** `module-documentation`, `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `requesting-code-review`, `receiving-code-review`, `frontend-testing`.

**Owner:** Controller and selected reviewers. **Files:** Create
`apps/api/docs/application/outlet/upload/{README,frontend-integration}.md`,
`docs/testing/outlet-json-upload-fe-uit.md`,
`docs/superpowers/reviews/2026-10-08-outlet-json-upload-verification.md`,
BE/FE security evidence documents using repository required marker format;
modify existing Postman collection by upserting scope folder only.

**Verification:** API `bun run postman:validate`; root `bun run check:security`,
`bun run check:workflow`, `bun run check:parity`, `git diff --check`.
Reviews and required evidence apply to final production diff.

- [ ] Write docs from actual shared schema/controllers/services: full endpoint,
  field/status/permission/error tables, limits, TTL/ownership/replacement semantics,
  no migration reason, env storage permissions/backup/restart and one-VPS deployment.
  Include verbatim implemented schema only, links to shared source, actual
  service/hook interface and diagrams; no fabricated controls or wire fields.
- [ ] Upsert six Postman requests with Bearer auth and multipart file; valid GET
  invalid pagination and execute bodies. No live sync/push to Postman account.
- [ ] UIT matrix covers both types, valid/invalid/all-invalid/mixed/oversize,
  replacement, stale/expired/conflict, read-only/non-system missing permission,
  system, selection/cancel/save/retry, mobile/desktop/keyboard/error console and
  API network proof. Record fixtures, mutation scope and cleanup before browser.
- [ ] Ask required browser yes/no once during execution; only open/start servers
  on explicit authorization. If unavailable/skipped record honest limitation,
  never count Vitest as browser evidence. Scope mutations to disposable test files
  and fixtures, not user's production JSON; cleanup only task-owned evidence/cache.
- [ ] Run BE security review: authorization on all endpoints, row/path traversal,
  ownership/session/limits, Redis narrowing, lock token/TTL/renewal/fencing windows,
  stale revision and master mutation races, crash/retry and storage failure.
  Run FE security review: route/Can/sidebar, XSS text, auth flow and no client secrets.
  Present findings at mode's fixed gates and obtain explicit go-ahead per dev-flow
  before fixes/next layer. Fix through receiving-code-review, then re-review.
- [ ] Close track code reviews after security/testing; whole-branch reviewer
  inspects base-to-HEAD actual files/contracts/commands and spec coverage rather
  than trusting owner summaries. Record open risks and evidence, not readiness
  assertions unsupported by host/CI.
- [ ] Commit `docs(outlet): document JSON upload contract and verification` with hooks.

### TASK 8: Stabilize verification and deliver reviewable branch

**REQUIRED SKILL:** `verification-before-completion`, `backend-testing`, `frontend-testing`, `finishing-a-development-branch`.

**Owner:** Controller. **Files:** Final plan checkboxes/ledger and verification report;
affected implementation only if verified review findings require corrections.

**Verification:** Required stable-scope commands below; log exact content/environment,
exit/status and cache hits. Do not repeat unchanged successful suites after docs-only edits.

- [ ] Focused API: `NODE_ENV=test bun test --serial --timeout 60000 src/test/lib/atomic-json-file.test.ts src/test/outlet/upload/ src/test/outlet/outlet.routes.test.ts`.
  Own isolated test-resource slot; ensure children exited and cleanup before release.
- [ ] Shared `bun run gate`; API `bun run gate` and required integration gate
  `bun run test`; Web `bun run gate`, `bun run test:ui`, `bun run build`.
  Serialize memory-heavy gates/DB resources; build separately because gate is not build.
  No migration tests (no migration). Record runtime/target before any runner.
- [ ] Root workflow/parity/security, Postman validate and diff-check must pass;
  fresh scope-specific browser/manual evidence or explicit unavailable report.
  Do not claim ready-for-PR if required verification/review is unresolved.
- [ ] Commit final evidence, preserve hooks. Follow finishing-a-development-branch
  for integration choice; no automatic deployment or protected main push. If PR
  delivery chosen, inspect current CI and required review state before merge claims.

## Frontend prerequisite preparation — Codex

- User selected FULL EXECUTION and current checkout; branch remains feature/outlet-json-upload.
- No files under apps/api or packages/shared changed by Codex.
- Installed Bun 1.3.14; root `bun run check:bun` PASS.
- Web baseline: `bun run test src/test/outlet/outlet.service.test.ts src/test/outlet/outlet.schema.test.ts` PASS, 2 files / 26 tests. No DB/Redis runner launched.
- One initial `bun run check:bun` invocation from apps/web had no matching package script; rerun from repository root passed. This was a command-location error, not an application test failure.
- Initial preparation awaited the shared contract; handoff `611724ab` was subsequently verified before Tasks 5–6. No FE DTO mirrors or speculative API contracts were authored.
- Codex owns `docs/testing/outlet-json-upload-fe-uit.md`; OpenCode owns BE module/Postman docs. Serialise edits to this shared plan.
- Tasks 5–6: FE service/query/hooks/state, both upload routes, shared components and gated sidebar implemented; 24 focused tests passed with recorded RED/GREEN.
- FE portions of Tasks 7–8: security and code reviews found no actionable issue; user approved security with "continue" and code-review/commit with "lanjut". Final gate passed 989 logic tests/9 architecture tests; UI suite passed 862 tests; production build passed.
- Full FE evidence: `docs/superpowers/reviews/2026-10-08-outlet-json-upload-fe-verification.md`. Browser matrix prepared but not executed. No BE runner/data mutation or deployment performed by Codex.

## Spec coverage and verification ledger

| Spec sections / acceptance | Tasks |
| --- | --- |
| Scope, no DB ledger, existing master | 0, 1, 2, 7 |
| Strict rows, invalid skip, periods, duplicates, zero, limits | 1, 2, 4 |
| Redis owner/kind/expiry, preview pagination | 1, 2, 4, 5 |
| Atomic replace, concurrency, replay, persistent disk | 3, 4, 7 |
| API/permissions/audit/errors | 1, 4, 6, 7 |
| UI state/navigation/accessibility | 5, 6, 7 |
| Shared response parsing and auth integration | 1, 4, 5 |
| Docs, Postman, security, SOP, verification | 7, 8 |

Append ledger rows during execution using columns: task/layer/owner/mode, input
base/contract SHA, files, required skills/SOP mapping, RED command/result, GREEN
command/result, tested SHA/environment, evidence path, review/fix/checkpoint,
resource-slot release, pending checks. Plan approval and track ownership are confirmed;
Codex frontend execution mode is FULL EXECUTION as explicitly selected. Codex does not
modify apps/api or packages/shared; FE implementation waits for OpenCode's verified
no-migration result and tested/committed shared contract, not endpoint completion.
