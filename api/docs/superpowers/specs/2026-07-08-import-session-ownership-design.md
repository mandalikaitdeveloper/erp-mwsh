# Import Session Ownership (Design Spec)

**Date:** 2026-07-08
**Status:** Design approved — ready for `writing-plans`
**Scope:** Bugfix across 4 existing import pipelines — no new endpoints, no schema migration.
- `src/lib/utils/import.cache.ts` (shared)
- `src/modules/application/inventory/rm/import/**`
- `src/modules/application/inventory/fg/import/**`
- `src/modules/application/suppliers/import/**`
- `src/modules/application/suppliers/fragrance/import/**`
**Author:** backend-security-review audit (finding #4/#5) + brainstorming + `backend-import-pipeline` + `backend-service`

---

## 1. Problem

Found during a repo-wide ID-exposure security audit (see conversation trace). All four CSV import pipelines share the same flow: `POST /preview` → `GET /preview/:import_id` → `POST /execute` → `GET /status/:import_id`. `import_id` is a `crypto.randomUUID()` used as both the Redis cache key (`ImportCacheService`, TTL 300s) and the BullMQ job ID.

None of the four pipelines bind `import_id` to the user who created it. Every read/write on an `import_id` is gated only by a flat permission string (`inventory:rm:read`, `supplier:read`, etc.), never by "does this session belong to me". Concretely:

- `getPreview(importId)` / `getStatus(importId)` in all 4 `*.service.ts` — lookup by id only, no requester check.
- `execute(importId, mode, ...)` — same; anyone holding the `:write`/`:create` permission can execute a preview session they never created or saw.
- **Concrete leak path**: `executeHandler` in every controller calls `logActivity(c, "CREATE", "Enqueued ... import ${import_id} ...")`, writing the UUID into `LoggingActivity`. Anyone with `activity_log:read` (a separate, lower-privilege permission) can read that log, obtain the `import_id`, and then call `GET /preview/:import_id` or `GET /status/:import_id` (needs only the base `:read` permission) to see the full parsed CSV content — names, barcodes, supplier codes, prices — of an import session that isn't theirs.
- 3 of the 4 job payloads (`fg`, `suppliers`, `suppliers/fragrance`) don't even carry `actorEmail` today — only `rm/import` does. So the worker side has no owner identity to check against, and `execute()` for suppliers/fragrance can't attribute who actually triggered the write.

This is confirmed by direct code reading, not just the earlier audit sub-agent claims (session cache payload, route/controller files, and `prisma/schema.prisma` FK/`onDelete` behavior for the unrelated outlet/warehouse finding were separately re-verified in this same conversation).

## 2. Goal

Bind every `import_id` to the account (by email) that created its preview. `getPreview`, `getStatus`, and `execute` must all reject requests from anyone other than that owner — indistinguishably from the `import_id` not existing at all (404, never 403), so a non-owner can't even confirm the session exists.

### Out of scope
- A "share/assign import session to another user" feature — no such workflow exists today, so locking to a single owner removes nothing that currently works (locked in via user confirmation during brainstorming).
- Changing `activity-log`'s own exposure characteristics (separate audit finding, separate fix).
- New endpoints, new Prisma models/migrations, new permissions.

## 3. Decisions (locked)

| Decision | Choice | Rationale |
|---|---|---|
| Owner identity | `RequestUser.email` (matches existing `actorEmail` param already threaded through `execute()` in `rm/import` and the project's actor-tracking convention — `updated_by` on business models is always an email, never an id) | Consistent with existing convention; no new identity concept introduced. |
| Where the check lives | Centralized in `ImportCacheService` (`src/lib/utils/import.cache.ts`), not duplicated per module | `save`/`get` become owner-aware: `save<T>(prefix, id, data, ownerEmail, ttl)` stores `{ owner, data }`; `get<T>(prefix, id, requesterEmail)` returns `null` if `owner !== requesterEmail` — indistinguishable from a missing/expired key. Any future import pipeline reusing this util is automatically protected; can't forget the check. |
| `execute()` ownership | Strict same-actor: the account calling `execute` must be the same account whose email is stored as the preview's owner | Confirmed with user — no handoff/share feature exists, so this closes the gap without removing supported behavior. |
| Mismatch / not-found response | Always `NotFoundError` ("Sesi import tidak ditemukan atau sudah kadaluwarsa") — same message whether the id truly doesn't exist or belongs to someone else | Prevents existence-confirmation side channel for a non-owner probing ids leaked via activity log. |
| Job payload | Add `actorEmail: z.string().email()` to `FGImportJobPayloadSchema` and `SupplierImportJobPayloadSchema` (already present on `RMImportJobPayloadSchema`); `suppliers/fragrance` reuses the supplier schema/type as it does today, so it's covered by the same change | Worker needs the owner identity to call `ImportCacheService.get(..., actorEmail)` during processing; keeps all 4 pipelines structurally identical. |
| `getStatus()` ownership after execute | Compare requester email against `job.data.actorEmail` (already present once the job payload carries it) | `getStatus` reads BullMQ, not the Redis cache, so it needs its own comparison — job payload is now guaranteed to carry the owner. |
| `preview()` signature | Add required `ownerEmail: string` param, threaded from `previewHandler` via `c.get('user').email` (none of the 4 handlers currently read the user for `preview`) | Owner must be captured at creation time, not inferred later. |

## 4. Changes by file

### `src/lib/utils/import.cache.ts` (shared — edit once)
```ts
async save<T>(prefix: string, id: string, data: T, owner: string, ttl = DEFAULT_TTL): Promise<void> {
    await redisClient.setex(this._key(prefix, id), ttl, JSON.stringify({ owner, data }));
},
async get<T>(prefix: string, id: string, requester: string): Promise<T | null> {
    const raw = await redisClient.get(this._key(prefix, id));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { owner: string; data: T };
    if (parsed.owner !== requester) return null;
    return parsed.data;
},
```
`extendTTL` and `remove` stay owner-agnostic (no data returned, low risk — TTL refresh / deletion by key only, called from worker context where the job is already validated).

### Per pipeline (×4: `rm/import`, `fg/import`, `suppliers/import`, `suppliers/fragrance/import`)

**`*.service.ts`**
- `preview(buffer, ownerEmail)` — passes `ownerEmail` to `ImportCacheService.save(...)`.
- `getPreview(importId, requesterEmail)` — passes `requesterEmail` to `ImportCacheService.get(...)`; unchanged `NotFoundError` if `null`.
- `execute(importId, mode, actorEmail)` — (already has `actorEmail` in `rm/import`; add to the other 3) reads the cache with `ImportCacheService.get(..., actorEmail)` **before** enqueueing — if `null`, throw `NotFoundError` instead of proceeding. Passes `actorEmail` into `enqueueXImport(...)` for all 4 (currently missing on `fg`/`suppliers`/`suppliers/fragrance`).
- `getStatus(importId, requesterEmail)` — after `queue.getJob(importId)`, compare `job.data.actorEmail !== requesterEmail` → `NotFoundError`.

**`*.controller.ts`**
- `previewHandler` — read `(c.get("user") as RequestUser).email`, pass to `preview()`.
- `getPreviewHandler` — pass requester email to `getPreview()`.
- `executeHandler` — already extracts `actorEmail` in `rm/import`; add the same 1-line extraction to the other 3 controllers.
- `getStatusHandler` — pass requester email to `getStatus()`.

**`*.schema.ts`** — add `actorEmail: z.string().email()` to `FGImportJobPayloadSchema` and `SupplierImportJobPayloadSchema` (`rm` already has it; `suppliers/fragrance` inherits from the supplier schema file, no separate edit needed).

**`queue/*.queue.ts`** (`enqueueFGImport`, `enqueueSupplierImport`, `enqueueSupplierFragranceImport`) — add `actorEmail: string` param, include in the job payload object (mirrors `enqueueRMImport`, which already does this).

**`queue/*.worker.ts`** (all 4) — destructure `actorEmail` from the parsed job payload (already done in `rm-import.worker.ts`; add to the other 3), pass it as the 3rd arg to `ImportCacheService.get(...)`.

## 5. Error handling

No new error types. `NotFoundError` (already imported in every `*.service.ts`) is reused for the ownership-mismatch path, and — critically — reuses the exact same message string already used for the genuine-miss case in the same function, so a non-owner can't distinguish "doesn't exist" from "not yours" by message content:

- `getPreview` / `execute` (cache lookup): mismatch throws with the same "Sesi import tidak ditemukan atau sudah kadaluwarsa" message already used when `ImportCacheService.get` returns `null` for a missing/expired key.
- `getStatus` (BullMQ lookup): mismatch throws with the same "Job import tidak ditemukan" message already used when `queue.getJob(importId)` returns `null` — the `job.data.actorEmail` comparison must reuse that identical throw, not a new string, otherwise the differing wording itself becomes the side channel this fix is meant to close.

## 6. Testing

- Unit (`*.service.test.ts`, all 4 modules — files already exist per `src/test/**/import/`):
  - `getPreview` / `getStatus` / `execute` return `NotFoundError` when called with a `requesterEmail` different from the email used in `preview()`.
  - Same operations succeed when `requesterEmail` matches.
- `ImportCacheService` itself: add/extend a unit test asserting `get()` returns `null` on owner mismatch even when the key exists and hasn't expired.
- Integration (`app.request()`): existing preview→execute→status happy-path tests must keep passing with the now-required actor threaded through (update test fixtures/mocks to pass a consistent `TEST_STAFF_ID`-derived email through the full flow).

## SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema 4-pair + Iron Law (R005) | N/A | No new Request/Response/Query/Param schema added. Only `*JobPayloadSchema` (internal BullMQ payload, not a client-facing 4-pair type) gains one field. |
| Mutation handler logActivity (R002) | Yes | `executeHandler` in all 4 modules already calls `logActivity`; unchanged by this fix — ownership check happens in the service layer before the mutation, handler behavior after success is untouched. |
| ≥2 mutations → $transaction (R003) | N/A | No Prisma mutations added/changed — this fix is Redis (`ImportCacheService`) + BullMQ job payload only. |
| Single mutation try/catch (R007) | N/A | No new Prisma `update`/`delete`/`upsert` introduced. |
| ApiResponse not c.json (R004) | Yes | No controller response-path changes; all handlers keep using `sendSuccess`. |
| Route default export (R006) | N/A | No route files touched — permission gates (`requirePerm`) and route shape are unchanged, only the service/controller functions gain a `requesterEmail`/`ownerEmail` param. |
| DB-isolation — only service touches prisma (D1) | Yes | Fix stays within `*.service.ts` (Redis/BullMQ) and `src/lib/utils/import.cache.ts` (`src/lib` — business-agnostic, no Prisma import added). No new Prisma access anywhere. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | All changes stay inside existing files at their existing layers (service/controller/schema/queue/worker). `import.cache.ts` remains `src/lib` and is shared via `lib`, not cross-imported between feature modules (S1) — each of the 4 modules already imports it independently, unchanged. |
| Index design (backend-database) | N/A | No Prisma model/column changes. |
| Raw SQL safety (backend-service §B) | N/A | No raw SQL involved. |
| HTTP status codes (backend-controller-routes) | Yes | Ownership-mismatch path reuses the existing `NotFoundError` → 404 mapping already wired for the expired-cache case; no new status code introduced. |
| Type safety — no any (backend-type-safety) | Yes | `ImportCacheService.save`/`get` stay generic (`<T>`); the cache envelope `{ owner: string; data: T }` is explicitly typed, no `any`/`unknown` introduced. |
| Testing — unit + integration (backend-testing) | Yes | See §6 — unit tests per service for ownership mismatch/match, plus `ImportCacheService` unit test, plus existing integration happy-path tests updated to thread a consistent actor email. |
| Import pipeline (backend-import-pipeline) | Yes | Fix operates entirely within the existing BullMQ + Redis-lock + chunked-worker pipeline shape for all 4 modules; no structural deviation — `SET NX` lock, worker registration, and chunked `$transaction` bulk-upsert logic in `bulk.upsert.ts` are untouched. |
| Export CSV (backend-export-csv) | N/A | Not an export endpoint. |
