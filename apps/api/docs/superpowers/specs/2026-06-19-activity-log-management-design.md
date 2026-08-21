# Activity Log Management (Design Spec)

**Date:** 2026-06-19
**Status:** Design approved — ready for `writing-plans`
**Scope:** Backend feature (`api/src/modules/application/activity-log/` + `src/queues/` + `src/worker.ts`). Frontend consumption is a separate cycle.
**Author:** brainstorming + `backend-dev-flow` + `backend-import-pipeline` (adapted) + `backend-code-review`

---

## 1. Problem

`LoggingActivity` rows are written today by `src/lib/activity-logger.ts` (`logActivity` / `logActivityFor`) but there is **no way to read them and no retention policy**:

1. **No read surface** — admins cannot list/filter the audit trail (by email, activity type, date range).
2. **Unbounded growth** — the table only ever grows. No manual cleanup, no scheduled pruning. It will degrade and bloat over time.

## 2. Goal

Add an **Activity Log Management** feature:

1. **List** — searchable, filterable, paginated read endpoint over `logging_activities`.
2. **Manual clean (async)** — admin triggers a prune (delete logs older than a cutoff) or a full purge; runs in the BullMQ worker, polled via a status endpoint.
3. **Scheduled wipe** — a cron job every 6 months that wipes the entire table (`TRUNCATE ... RESTART IDENTITY`).

### Out of scope

- Frontend implementation (separate cycle).
- Editing/creating log rows (logs are append-only, written only by `activity-logger.ts`).
- CSV export of logs (YAGNI; revisit if requested).
- Per-row delete / soft delete (the table has no `deleted_at`; logs are immutable except by clean/wipe).

## 3. Decisions (locked)

| Decision               | Choice                                                                                                                               | Rationale                                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Clean semantics        | **Prune-old**: delete rows `created_at < cutoff` (`cutoff = now − days`). Presets 7d/30d + custom days; plus `mode:"all"` full purge | Standard audit retention; matches "hapus dari 30/7 hari ke belakang" = remove older, keep recent.              |
| Manual clean execution | **Async via BullMQ worker** → `POST /clean` returns **202** `{ jobId }`; status polled via `GET /clean/:jobId`                       | Purge can delete many rows; avoid HTTP timeout, get retry/idempotency, mirror exchange-rate/import precedent.  |
| Manual purge impl      | `deleteMany` (returns count → surfaced in status)                                                                                    | Manual ops report how many rows were removed.                                                                  |
| 6-month cron scope     | **Wipe total** every 6 months                                                                                                        | "clean semua" = empty the table.                                                                               |
| Cron wipe impl         | `prisma.$executeRaw\`TRUNCATE TABLE "logging_activities" RESTART IDENTITY\``                                                         | Fastest full wipe; resets the autoincrement sequence. Fixed identifier, zero interpolation → SOP-safe raw SQL. |
| Module placement       | New top-level `modules/application/activity-log/` → `/api/app/activity-logs`                                                         | Audit/system concern, not master data. Sibling of `master`, `rbac`, `me`, `user`.                              |
| Concurrency guard      | Redis lock `SET activity-log:clean:lock 1 EX 600 NX` on enqueue; release on terminal job state                                       | Prevent overlapping clean jobs from racing/duplicating massive deletes.                                        |
| CLEAN audit log site   | In the **worker**, after the delete completes (`logActivityFor(actorEmail,"CLEAN",…)`); cron logs as `system@system.local`           | Log at the real mutation site with accurate count + actor. Handler is non-mutating (see R002 note §10).        |
| Permissions            | New group `ACTIVITY_LOG` → `activity_log:read`, `activity_log:clean`                                                                 | Top-level module gets its own permission group.                                                                |

## 4. Architecture & Placement

```
src/modules/application/activity-log/
├── activity-log.schema.ts       Query / Response / Request(clean) / Param(jobId) DTOs
├── activity-log.service.ts      listActivityLogs, pruneActivityLogs, wipeAllActivityLogs  (ONLY layer touching prisma)
├── activity-log.controller.ts   listHandler, enqueueCleanHandler, cleanStatusHandler (thin)
└── activity-log.route.ts        GET / · POST /clean · GET /clean/:jobId  (default-export Hono)

src/queues/activity-log.processor.ts   activityLogProcessor + bootstrapActivityLogCleanup()
src/worker.ts                          register queue + bootstrap (mirrors exchange-rate)
src/lib/permissions.ts                 + ACTIVITY_LOG group
prisma/schema.prisma                   + @@index([activity, created_at]) on LoggingActivity (+ migration)
```

Route registration: `src/modules/application/app.routes.ts` →
`appRoutes.route("/activity-logs", activityLogRoute)` → mounted at `/api/app` → `/api/app/activity-logs`.

**Async precedent** is `exchange-rate` (inline `connection`, `Queue` built inside a `bootstrap*()` fn, processor in `src/queues/`, registered in `src/worker.ts`). The repo has **no** `src/config/queue.ts`, no `ecosystem.config.cjs`/PM2, and no Redis-lock helper — so the lighter exchange-rate wiring is followed, borrowing only the status-endpoint + `SET NX` lock idioms from `backend-import-pipeline`.

## 5. Endpoints

| Method | Path                                  | Perm                 | Status    | Purpose                                                             |
| ------ | ------------------------------------- | -------------------- | --------- | ------------------------------------------------------------------- |
| GET    | `/api/app/activity-logs`              | `activity_log:read`  | 200       | List logs with filters + pagination                                 |
| POST   | `/api/app/activity-logs/clean`        | `activity_log:clean` | 202 / 409 | Enqueue clean job → `{ jobId }` (409 if a clean is already running) |
| GET    | `/api/app/activity-logs/clean/:jobId` | `activity_log:clean` | 200 / 404 | Poll job state + deleted count                                      |

`POST /clean` (not `DELETE` with body — proxies strip DELETE bodies; mirrors exchange-rate `POST /refresh`).

## 6. Schema (`activity-log.schema.ts`) — R005 4-pair + Iron Law

```ts
import { z } from "zod";
import { LogActivities } from "@prisma/client";

// ─── Query (list filters) ─────────────────────────────────────────
export const QueryActivityLogSchema = z.object({
    search: z.string().trim().optional(), // matches description (contains, insensitive)
    email: z.string().trim().optional(), // contains, insensitive
    activity: z.nativeEnum(LogActivities).optional(),
    date_from: z.date().optional(), // created_at >= date_from
    date_to: z.date().optional(), // created_at <= date_to
    page: z.number().int().min(1).default(1).optional(),
    take: z.number().int().min(1).max(100).default(20).optional(),
});
export type QueryActivityLogDTO = z.infer<typeof QueryActivityLogSchema>; // z.infer (not z.input): coerced query fields must surface as parsed types; matches master/user precedent

// ─── Response (one log row) ───────────────────────────────────────
export const ResponseActivityLogSchema = z.object({
    id: z.number().int(),
    email: z.string(),
    activity: z.nativeEnum(LogActivities),
    description: z.string(),
    created_at: z.date(),
});
export type ResponseActivityLogDTO = z.infer<typeof ResponseActivityLogSchema>;
// List response at consumer = Array<ResponseActivityLogDTO> (no separate list schema).

// ─── Request (clean criteria, discriminated union) ────────────────
export const RequestActivityLogSchema = z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("olderThan"), days: z.number().int().min(1) }), // JSON body → no coerce; z.input === z.infer
    z.object({ mode: z.literal("all") }),
]);
export type RequestActivityLogDTO = z.input<typeof RequestActivityLogSchema>;

// ─── Param (status route) ─────────────────────────────────────────
export const ParamActivityLogSchema = z.object({ jobId: z.string().min(1) });
export type ParamActivityLogDTO = z.input<typeof ParamActivityLogSchema>;
```

No derived `RequestCreate*`/`RequestUpdate*` exports (Iron Law). Presets 7d/30d are client-supplied `days` values; "custom" = any `days`; purge = `mode:"all"`.

## 7. Service (`activity-log.service.ts`) — D1, type-safe, raw-SQL-safe

```ts
import prisma from "../../../../config/prisma.js";
import type { Prisma } from "@prisma/client";
import type {
    QueryActivityLogDTO,
    RequestActivityLogDTO,
    ResponseActivityLogDTO,
} from "./activity-log.schema.js";

export async function listActivityLogs(query: QueryActivityLogDTO): Promise<{
    items: ResponseActivityLogDTO[];
    total: number;
    page: number;
    take: number;
}> {
    const {
        page = 1,
        take = 20,
        search,
        email,
        activity,
        date_from,
        date_to,
    } = query;
    const where: Prisma.LoggingActivityWhereInput = {
        ...(activity ? { activity } : {}),
        ...(email ? { email: { contains: email, mode: "insensitive" } } : {}),
        ...(search
            ? { description: { contains: search, mode: "insensitive" } }
            : {}),
        ...(date_from || date_to
            ? {
                  created_at: {
                      ...(date_from ? { gte: date_from } : {}),
                      ...(date_to ? { lte: date_to } : {}),
                  },
              }
            : {}),
    };
    const [items, total] = await Promise.all([
        prisma.loggingActivity.findMany({
            where,
            orderBy: { created_at: "desc" },
            skip: (page - 1) * take,
            take,
        }),
        prisma.loggingActivity.count({ where }),
    ]);
    return { items, total, page, take };
}

// Manual clean — single bulk delete, returns count.
export async function pruneActivityLogs(
    input: RequestActivityLogDTO,
): Promise<{ deleted: number }> {
    if (input.mode === "olderThan") {
        const cutoff = new Date(Date.now() - input.days * 24 * 60 * 60 * 1000);
        const { count } = await prisma.loggingActivity.deleteMany({
            where: { created_at: { lt: cutoff } },
        });
        return { deleted: count };
    }
    const { count } = await prisma.loggingActivity.deleteMany({}); // mode === "all"
    return { deleted: count };
}

// Cron wipe — TRUNCATE, resets id sequence. Fixed identifier, zero interpolation.
export async function wipeAllActivityLogs(): Promise<void> {
    await prisma.$executeRaw`TRUNCATE TABLE "logging_activities" RESTART IDENTITY`;
}
```

- Only layer importing `config/prisma` (D1). Each fn is a **single** mutation → no `$transaction` (R003 N/A); `deleteMany`/`TRUNCATE` don't raise P2025/P2002 → no try/catch wrap (R007 N/A).
- `where` typed `Prisma.LoggingActivityWhereInput`; no `any`.

## 8. Queue / Worker (`src/queues/activity-log.processor.ts`)

```ts
// Queue name: "activity-log-cleanup"
// Job names: "clean" (manual) | "wipe" (cron). returnvalue narrowed via type guard.

type CleanJobData =
    | { mode: "olderThan"; days: number; actorEmail: string }
    | { mode: "all"; actorEmail: string };

export const activityLogProcessor = async (
    job,
): Promise<{ deleted: number } | void> => {
    if (job.name === "wipe") {
        await wipeAllActivityLogs();
        await logActivityFor(
            "system@system.local",
            "CLEAN",
            "Auto-wipe 6-bulanan: semua log aktivitas dihapus",
        );
        return;
    }
    // job.name === "clean"
    const data = job.data as CleanJobData;
    const { deleted } = await pruneActivityLogs(
        data.mode === "olderThan"
            ? { mode: "olderThan", days: data.days }
            : { mode: "all" },
    );
    const scope =
        data.mode === "olderThan"
            ? `lebih tua dari ${data.days} hari`
            : "semua";
    await logActivityFor(
        data.actorEmail,
        "CLEAN",
        `Bersihkan ${deleted} log aktivitas (${scope})`,
    );
    return { deleted };
};

export async function bootstrapActivityLogCleanup(): Promise<void> {
    const queue = new Queue("activity-log-cleanup", { connection });
    await queue.add(
        "wipe",
        {},
        {
            repeat: { pattern: "0 3 1 1,7 *", tz: "Asia/Jakarta" }, // 03:00 WIB, 1 Jan & 1 Jul (every 6 months)
            jobId: "activity-log-cleanup-cron",
        },
    );
}
```

- **D1**: processor imports **service fns + `logActivityFor` only** — it does **not** import `config/prisma` (unlike `exchange-rate.processor.ts`). All prisma access stays in the service.
- Lock cleanup: `worker.on("completed"|"failed")` releases `activity-log:clean:lock` for `clean` jobs.
- `src/worker.ts`: `registerQueue("activity-log-cleanup", activityLogProcessor)` + `bootstrapActivityLogCleanup().catch(…)` (mirrors `bootstrapExchangeRate`).

## 9. Controller / Routes

```ts
// controller — thin
export async function listActivityLogsHandler(c) {
    const query = getValidated<QueryActivityLogDTO>(c, "query");
    return sendSuccess(c, await listActivityLogs(query));
}

export async function enqueueCleanHandler(c) {
    const body = getValidated<RequestActivityLogDTO>(c, "json");
    const actorEmail = c.get("user")?.email ?? "system@system.local";
    const locked = await redisClient.set(
        "activity-log:clean:lock",
        "1",
        "EX",
        600,
        "NX",
    );
    if (!locked) throw new ConflictError("Pembersihan log sedang berjalan"); // → 409
    try {
        const jobId = randomUUID();
        await queue.add("clean", { ...body, actorEmail }, { jobId });
        return sendSuccess(c, { jobId }, 202);
    } catch (e) {
        await redisClient.del("activity-log:clean:lock"); // release on enqueue failure
        throw e;
    }
}

export async function cleanStatusHandler(c) {
    const { jobId } = getValidated<ParamActivityLogDTO>(c, "param");
    const job = await queue.getJob(jobId);
    if (!job) throw new NotFoundError("Job tidak ditemукан"); // → 404
    const state = await job.getState();
    const deleted = isCleanResult(job.returnvalue)
        ? job.returnvalue.deleted
        : undefined;
    return sendSuccess(c, { jobId, status: state, deleted });
}
```

```ts
// route — default export, validate middleware before each handler
const activityLogRoute = new Hono();
activityLogRoute.get(
    "/",
    requirePerm("activity_log:read"),
    validate("query", QueryActivityLogSchema),
    listActivityLogsHandler,
);
activityLogRoute.post(
    "/clean",
    requirePerm("activity_log:clean"),
    validate("json", RequestActivityLogSchema),
    enqueueCleanHandler,
);
activityLogRoute.get(
    "/clean/:jobId",
    requirePerm("activity_log:clean"),
    validate("param", ParamActivityLogSchema),
    cleanStatusHandler,
);
export default activityLogRoute;
```

- All handlers `sendSuccess` (R004), never raw `c.json`. `export default` route (R006).
- `isCleanResult` is a type guard narrowing `job.returnvalue` (no `any`). Reuse existing `ConflictError`/`NotFoundError` from `src/lib/errors.ts` (verify exact names at impl).

## 10. Database

Add to `LoggingActivity` in `prisma/schema.prisma` + migration:

```prisma
@@index([activity, created_at])
```

- Serves list filtered by `activity` ordered by `created_at` (the existing `[email, activity]` is email-leftmost → won't serve activity-only filter; `[created_at]` already serves date-range/order).
- `email`/`description` `contains` filters = sequential scan, acceptable at ERP log volume (YAGNI on `pg_trgm` GIN; revisit if slow).

## 11. Error Handling & HTTP Status

| Condition                         | Status | Source                         |
| --------------------------------- | ------ | ------------------------------ |
| List / status OK                  | 200    | `sendSuccess`                  |
| Clean enqueued                    | 202    | `sendSuccess(c, {jobId}, 202)` |
| Clean already running (lock held) | 409    | `ConflictError`                |
| Status jobId not found            | 404    | `NotFoundError`                |
| Missing permission                | 403    | `requirePerm`                  |
| Invalid query/body/param          | 422    | `validate`                     |

No manual 500. Worker job failure surfaces via `GET /clean/:jobId` → `status:"failed"`.

## 12. Testing (`bun test`)

- **Unit (service):** `pruneActivityLogs` cutoff math for `olderThan` (correct `lt` boundary), `mode:"all"` deletes everything + returns count, `wipeAllActivityLogs` issues TRUNCATE; `listActivityLogs` builds `where` from each filter + pagination shape.
- **Integration (routes):** list filter/pagination shape; `POST /clean` happy → 202 `{jobId}`; second concurrent clean → 409 (lock); `GET /clean/:jobId` unknown → 404, known → 200 `{status, deleted?}`; missing perm → 403; invalid body → 422.
- **Processor (unit):** `clean` job calls prune + writes one `CLEAN` log with actor email; `wipe` job calls TRUNCATE + writes system `CLEAN` log.
- Global mocks (prisma/redis/queue/logger) in `src/test/setup.ts`; queue name auto-prefixed `test-` in `NODE_ENV==="test"`.

## 13. Permissions (`src/lib/permissions.ts`)

```ts
ACTIVITY_LOG: {
  READ:  { key: 'activity_log:read',  description: 'Lihat log aktivitas' },
  CLEAN: { key: 'activity_log:clean', description: 'Bersihkan / hapus log aktivitas' },
},
```

## 14. Operational prerequisite

The 6-month cron requires `src/worker.ts` to run as a **long-lived process** (same prerequisite exchange-rate's cron already relies on). `bootstrapActivityLogCleanup` registers the repeatable job idempotently (`jobId: "activity-log-cleanup-cron"`) on each worker start. No PM2/`ecosystem.config.cjs` exists in the repo → out of scope; document as a run requirement.

---

## SOP Compliance

| Rule (ID)                                                        | Applies?        | How the design satisfies it                                                                                                                                                                                                     |
| ---------------------------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema 4-pair + Iron Law (R005)                                  | yes             | Query/Response/Request/Param pairs (§6). Request = clean discriminated union; no `RequestCreate/Update` derived. `z.input` for Query/Request/Param, `z.infer` for Response; list = `Array<ResponseActivityLogDTO>` at consumer. |
| Mutation handler logActivity (R002)                              | N/A-by-design   | `enqueueCleanHandler` is non-mutating (only enqueues). The real DB mutation + `logActivityFor(actor,"CLEAN",…)` happen at the mutation site in the worker (§8). Documented gate exemption.                                      |
| ≥2 mutations → $transaction (R003)                               | N/A             | Each service fn = a single `deleteMany`/`TRUNCATE`; no function performs ≥2 mutations.                                                                                                                                          |
| Single mutation try/catch (R007)                                 | N/A             | Bulk `deleteMany`/`TRUNCATE` don't raise P2025 (no record-not-found) or P2002; no by-id single update/delete.                                                                                                                   |
| ApiResponse not c.json (R004)                                    | yes             | All three handlers return `sendSuccess` (§9).                                                                                                                                                                                   |
| Route default export (R006)                                      | yes             | `export default activityLogRoute` (§9).                                                                                                                                                                                         |
| DB-isolation — only service touches prisma (D1)                  | yes             | list/prune/wipe in service; processor imports service fns + `logActivityFor` only (no `config/prisma`); controller/route never touch prisma.                                                                                    |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes             | route→controller→service→schema; approved suffixes; processor lives in `src/queues` (outside modules, exchange-rate precedent); no cross-feature service import; no cycles.                                                     |
| Index design (backend-database)                                  | yes             | Add `@@index([activity, created_at])` + migration (§10); `[created_at]` serves date range, `[email,activity]` email-leftmost.                                                                                                   |
| Raw SQL safety (backend-service §B)                              | yes             | `TRUNCATE` via `$executeRaw` tagged template, fixed identifier, zero interpolation; never `$executeRawUnsafe`.                                                                                                                  |
| HTTP status codes (backend-controller-routes)                    | yes             | 200 list / 202 enqueue / 200·404 status / 409 lock / 403 perm / 422 validation (§11).                                                                                                                                           |
| Type safety — no any (backend-type-safety)                       | yes             | `LogActivities` enum typed; `job.returnvalue` narrowed via `isCleanResult` guard; `Prisma.LoggingActivityWhereInput`; no `any`.                                                                                                 |
| Testing — unit + integration (backend-testing)                   | yes             | unit service + integration routes + processor unit (§12).                                                                                                                                                                       |
| Import pipeline (backend-import-pipeline)                        | partial/adapted | Async BullMQ + Redis lock (`SET NX`) + status endpoint applied; preview/bulk-upsert/PM2 N/A (no file import, no rows cache, no `ecosystem.config.cjs`; `worker.ts` single entry per exchange-rate).                             |
| Export CSV (backend-export-csv)                                  | N/A             | No export in scope (§2 out-of-scope).                                                                                                                                                                                           |
