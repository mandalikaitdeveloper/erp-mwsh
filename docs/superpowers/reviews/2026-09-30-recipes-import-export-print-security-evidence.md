# Recipes backend security review

Date: 2026-10-01. Scope limited to recipe feature changes, shared upload helper changes, queue/worker registration, checkpoint migration and their authorization/error dependencies. Review executed INLINE using backend-security-review and rbac-permissions against the approved feature permission contract (import lifecycle requires write; exports require read). Browser UIT is explicitly deferred; no runtime/browser security acceptance claimed.

```text
Scope: apps/api, apps/web
Skill: backend-security-review, frontend-security-review, rbac-permissions
Findings: S01 owner-isolation/error distinction before enqueue (medium); Q01 created counter mismatch recorded for later quality review
Remediation: S01 owned-session validation before lock/checkpoint; Q01 pre-import item count selects created
Re-review: owned cache/request marker verified before lock and rechecked after acquisition; 6 lifecycle tests pass; full recipe/RM suite 84 pass/250 assertions; API gate passes
Status: PASS
```

## Revision evidence

- Base main: `1126ad57725a872c45d90362fd19234ab45d18c6`
- Shared contract: `f73ca668697013d4fa08cf2363a57670429dadfb`
- Reviewed content HEAD: `98c67027955fcc3c16968b8c88bb2d059d5fd7a9`

| File | SHA256 of reviewed bytes |
| --- | --- |
| `apps/api/src/modules/application/forecast/recipe/recipe.route.ts` | `a54513707df3ebcf3d03f0e865211ffb400f79f7790f98cfd46c2dc8076074e5` |
| `apps/api/src/modules/application/forecast/recipe/import/import.route.ts` | `6d69bf707c2b4dd2b068b562f9527a57d4a651c96c01fc86ddad3c63926dcec6` |
| `apps/api/src/modules/application/forecast/recipe/import/import.service.ts` | `0c72d0ec91d92433579e5e0af2eba355738aa86567d195535b0cac4c45ce1544` |
| `apps/api/src/modules/application/forecast/recipe/import/bulk/bulk.upsert.ts` | `b76bdca57267570d1f5a24b996788559db4d9b871465bc4dad20882b28871ce6` |
| `apps/api/src/modules/application/forecast/recipe/import/queue/recipe-import.worker.ts` | `6ca0aa67ce14ebce0c5b455f3713fe65196ef027651326fbc73cc5348dd4b3f0` |
| `apps/api/src/modules/application/forecast/recipe/import/import-parse.shared.ts` | `af61f86388aa193736e8a1859ede934906ec34a6d331ebd3bef673815e3da42b` |
| `apps/api/src/modules/application/forecast/recipe/recipe-export.service.ts` | `861053ffaf35800fcb130c829e97ac1ce6eae379413eafe03a535b02d5cfd622` |
| `apps/api/src/lib/get.file.ts` | `8ef4339b0835081240f94fcb89df591ab591f6ba7684e3c6c93e8dc46888be50` |

## Findings

### S01 — medium — owner isolation / unknown session error contract

Rule: backend-security-review §1 authorization/owner isolation; approved spec and plan U17 require foreign preview/status/execute UUIDs to return 404 without exposing session existence.

Location: `apps/api/src/modules/application/forecast/recipe/import/import.service.ts:247–260`.

When a BullMQ job exists, retainedJobResponse checks its owner and returns404 for foreign actors. Before a job exists, execute acquires a UUID lock, checks checkpoints without an owner check, and then gets owner-filtered preview cache. A foreign actor's valid UUID therefore receives400 when no owned preview is returned. After queue eviction, any actor knowing a UUID with checkpoints gets409 “Sesi import telah berakhir”, while an unrelated UUID gets400. This reveals whether that operation has committed checkpoints and violates the uniform foreign/unknown404 contract. The lock-conflict path also occurs before owner validation. No ingredient mutation is authorized by these paths; the finding concerns isolation and lifecycle disclosure, not SQL injection or arbitrary writes.

Evidence: direct branch/path inspection; `ImportCacheService.get` returns null for foreign owners; checkpoint table intentionally has no owner field. Existing retained-job foreign-owner tests pass, but they do not cover pre-enqueue and evicted-job foreign actors. Missing-preview lifecycle test currently codifies400.

Proposed remediation after approval: validate ownership through retained job/cache/request marker before disclosing lock/checkpoint conflicts; normalize inaccessible/unknown/expired lifecycle responses to404 per the approved contract, while preserving409 for an authenticated owner reusing an ended operation and preserving the no-replay guarantee when owner evidence has expired. Add scoped HTTP/service regressions for foreign pre-enqueue, retained, evicted and locked sessions. Do not add an owner column or job-state table without a separately justified contract/schema decision.

### Q01 — quality follow-up — created outcomes never emitted

Location: `apps/api/src/modules/application/forecast/recipe/import/bulk/bulk.upsert.ts:158–167`.

Every valid group checkpoint is assigned replaced/appended based on selected mode, including newly created recipes. Summary/UI expose created, but it always remains zero for worker-created recipes. This is an approved result-contract mismatch; record for remediation/quality review with new/empty/populated regression cases. It is not classified as an authorization vulnerability.

## Per-route authorization and validation audit

Application router `apps/api/src/modules/application/app.routes.ts:16` applies authenticate and requireActive. Each recipe route explicitly applies requirePerm; the parent app middleware is not used as a substitute for endpoint permission checks.

| Method/path | Permission | Boundary |
| --- | --- | --- |
| GET /forecast/recipe | read | QueryFGRecipeSchema |
| GET /forecast/recipe/:fg_slug | read | ParamFGRecipeSchema |
| PUT /forecast/recipe/:fg_slug | write | param + shared JSON |
| DELETE /forecast/recipe/:fg_slug | write | param |
| GET /forecast/recipe/lookup/materials | write | query |
| GET /forecast/recipe/export/csv | read | shared export query |
| GET /forecast/recipe/export/print | read | shared export query |
| POST /forecast/recipe/import/preview | write | multipart helper + bounded CSV/shared row schemas |
| GET /forecast/recipe/import/preview/:import_id | write | UUID + cached owner |
| POST /forecast/recipe/import/execute | write | UUID/mode JSON; S01 exception before job |
| GET /forecast/recipe/import/status/:import_id | write | UUID + job owner |

## SQL / data integrity audit

- Raw queries use Prisma.sql/tagged templates and Prisma.join parameters. Sort columns/directions are static branches from shared enums. No user input concatenated into SQL identifiers or clauses.
- Advisory lock hashes a parameterized UUID. Same-import replay checks checkpoints while holding that transaction lock. Ingredient mutations and checkpoints share one transaction; unique composite PK prevents duplicates. Queue eviction does not bypass existing checkpoints.
- FG locks are sorted FOR UPDATE; RM locks sorted FOR SHARE and validate cached ID+code/barcode/eligibility. Manual upsert/delete locks same FG row. Concurrent rename/soft-delete before lock is detected by exact identity checks. Race-specific runtime evidence remains limited to existing scoped tests; browser crash harness deferred.
- Export cap is counted within read-only repeatable-read before materialization; null barcode and duplicate item rows preserved.

## Upload / parser / queue audit

- Recipe preview Hono bodyLimit11MiB handles multipart before formData allocation. Shared file helper checks allowed CSV MIME,10MiB before arrayBuffer. Parser repeats byte check, max_record_size102400,50k nonempty rows and header validation. No file-derived S3 key, eval or dynamic loading.
- Job payload is Zod parsed in worker, preview cache and checkpoint JSON parsed against shared schemas. UUID validated before public Redis key construction. Redis envelope's generic cast is existing infrastructure; owner equality is checked and feature payload subsequently parsed. No new cache-deserialization bypass identified.
- NX EX60 execute lock uses random token and compare/delete Lua. Request marker freezes mode/hash; jobId import UUID; retries use checkpoints. Lifecycle source is BullMQ, with no checkpoint-based fake completed job fallback.
- Failed status exposes a fixed sanitized message, not BullMQ failedReason/stack. Error handler returns generic500 for non-AppError exceptions; logs may retain stack outside production but responses do not. No token/password logging added.
- CSV formula-leading text uses reversible shared marker before RFC4180 encoding; UTF8 BOM/CRLF. Headers are static. Print HTML escaping is frontend scope and will be reviewed at its own gate.

## Runtime evidence and limitations

HTTP integration latest run: four tests/24 assertions pass using existing `.env.test` (real DB/Redis). Serialized shared contracts, read/write permissions, retained owner checks, mode conflict,413 and report schemas verified. Existing lifecycle/bulk/worker evidence recorded in implementation plan. No new DB configured or provisioned.

Initial review found S01 before approval. S01 is now CLOSED with regression tests and remediation below. Browser UIT remains deferred; Excel opening remains unavailable. Full migration suite retains two Purchase URL-guard failures; scoped security PASS does not imply full-suite or visual acceptance.

## Approval checkpoint

Historical Task16 checkpoint: findings were presented before user approval. Approval, remediation and re-review are recorded below; no approval remains pending.

## Approved remediation and re-review (2026-10-01)

User explicitly approved “Setuju lanjutkan”. S01 fixed with parsed owner request marker/cache checks before lock and again inside critical section. Inaccessible/missing preview404; legitimate owner sees checkpoint409; once owner evidence expires404 with no enqueue. Lifecycle RED2 failures -> GREEN6 pass/21 assertions. Q01: zero previous material rows -> created for either mode; populated rows -> replaced/appended. New/empty/populated tests RED2 -> full suite GREEN84/250. Worker expectations for new recipes updated intentionally; retry result remains stable. API gate0. HTTP regression for foreign prequeue/locked UUID also added. Migration14 pass/2 preexisting Purchase URL guard errors, recipe migration passes. No schema/database/env changes.

## Frontend security closure — Task18

INLINE review and approved F01 remediation are documented in frontend-security-evidence.md. Polling stops on ApiClientError401/403/429 (RED3 -> GREEN6). Route/Can permissions, credential handling, apiFetch, fixed navigation, React text and escaped canonical print HTML re-reviewed. Popup throwing now resets busy in finally. Helper moved unchanged from components/recipe-print.ts to recipe-print.ts. This PASS covers code inspection and automated tests; browser UIT is explicitly excluded and is not claimed passed.

### Current content hashes

- `apps/web/src/features/forecast/recipe/import/import.queries.ts`: `d54201b18b7e2a2cd0da34139165182e2a939dac0ab5b16d8a0ec24ab164b3a0`
- `apps/web/src/features/forecast/recipe/use.recipe.ts`: `2af3dd6e71537274ff5f6c042121e5b48330a15728ab23ee4ba894a7608ecccc`
- `apps/web/src/features/forecast/recipe/recipe-print.ts`: `c0b89f2670bad668fe373db7445bf1caf2cda6c41209cb192ef01f050cc08fdb`
- `apps/api/src/modules/application/forecast/recipe/import/import.service.ts`: `fd24c1b0147b2b4cb0189a19373153fc0fc9fb83d075f4a5182fc596abe73849`
- `apps/api/src/modules/application/forecast/recipe/import/bulk/bulk.upsert.ts`: `8ee67bda6fd5003e4e5275807dfb85282b80b2261b313366c80bf2b413d9dcf0`
- `apps/api/src/modules/application/forecast/recipe/import/queue/recipe-import.worker.ts`: `43b8d21fb54e65d303a3c5a271e0542288d38a0a83fdb6bb20e96267c6c20cdd`

## DeepSeek follow-up re-review — 2026-10-01

Shared/public preview no longer exposes fg_id/rm_id; backend-only snapshot schemas retain master identity for locking and realtime checks. Owned Redis snapshot uses gzip-base64; decompression accepts server-generated cache only, validates snapshot shape, and never changes upload/file/row caps or owner checks. Full rows remain available for retry/preview; compression mitigates Redis storage but does not introduce a global/session memory quota. Legacy uncompressed snapshots remain readable during their short TTL. Status builds every result from durable checkpoints; completed with incomplete checkpoints gives domain409. PUT audit action is computed inside the FG-lock transaction. Frontend CRUD/material list responses are parsed with shared schemas; no new credential storage, redirects, HTML injection or RBAC changes. Polling test uses actual typed Query objects. Scoped automated final results recorded in verification report. Browser UIT remains excluded.
