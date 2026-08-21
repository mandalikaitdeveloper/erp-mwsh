# Activity Log Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a read/list + async manual-clean + 6-month scheduled-wipe management surface over the existing `logging_activities` table.

**Architecture:** New top-level Hono module `modules/application/activity-log/` (schema→service→controller→route, functional, only service touches Prisma). Manual clean is async: controller enqueues a BullMQ job (Redis `SET NX` lock) and returns `202 { jobId }`; a worker in `src/queues/` runs the delete and writes the `CLEAN` audit log at the real mutation site; a repeatable cron job wipes the whole table every 6 months via `TRUNCATE … RESTART IDENTITY`. Queue/processor live in `src/queues/` (mirrors `exchange-rate`), not in `src/modules/**` (N1 forbids `queue`/`processor` suffixes there).

**Tech Stack:** Bun + Hono + Prisma 7.8 (PostgreSQL) + BullMQ + ioredis + Zod + `bun test`. Auth via PASETO + `requirePerm`. Spec: `docs/superpowers/specs/2026-06-19-activity-log-management-design.md`.

## Global Constraints

Carried from the spec's SOP Compliance table — every task implicitly includes these:

- **D1** — only `*.service.ts` (and `src/queues/**` workers) import `config/prisma`. Controller/route/schema MUST NOT import prisma. (Arch test `src/test/arch/layers.arch.test.ts`.)
- **N1/N2** — files under `src/modules/**` use only suffixes `schema|service|controller|route|routes|shared|utils|worker`. Queue + processor go in `src/queues/`.
- **L1-L3** — import direction route→controller→service→schema; lower never imports upper.
- **R004** — handlers return `sendSuccess(c, data, status)`, never raw `c.json`.
- **R006** — `*.route.ts` does `export default` the Hono instance.
- **R005** — schema exports base pairs only (`Query`/`Response`/`Request`/`Param` + DTO); NO derived `RequestCreate*`/`RequestUpdate*`. `z.infer` for Query/Response, `z.input` for Request/Param (equal to `z.infer` here — no coercion).
- **R002** — N/A-by-design: the clean handler is non-mutating (only enqueues); the `CLEAN` `logActivityFor` fires in the worker at the real mutation site.
- **Raw SQL safety** — `TRUNCATE` only via `$executeRaw` tagged template, fixed identifier, ZERO interpolation; never `$executeRawUnsafe`.
- **Type safety** — no explicit/implicit `any`; `job.returnvalue` narrowed via type guard; `where` typed `Prisma.LoggingActivityWhereInput`.
- **HTTP status** — 200 list / 202 enqueue / 200·404 status / 409 lock conflict / 403 perm / 422 validation. No manual 500.
- **Tests** — real test DB + Redis harness (`src/test/setup.ts`, `src/test/preload.ts`); auth tokens via `encryptAccess`; seeded `TEST_SUPERADMIN_ID` (all perms) / `TEST_STAFF_ID` (no perms). Route tests mock the cleanup-queue module to avoid a live BullMQ connection; Redis stays real for the lock test.

## File Structure

| File                                                                       | Responsibility                                                                     |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `prisma/schema.prisma` (modify)                                            | `@@index([activity, created_at])` on `LoggingActivity`                             |
| `src/lib/permissions.ts` (modify)                                          | `ACTIVITY_LOG` group: `activity_log:read`, `activity_log:clean`                    |
| `src/modules/application/activity-log/activity-log.schema.ts` (create)     | Query / Response / Request / Param Zod schemas + DTOs                              |
| `src/modules/application/activity-log/activity-log.service.ts` (create)    | `listActivityLogs`, `pruneActivityLogs`, `wipeAllActivityLogs` (only prisma layer) |
| `src/modules/application/activity-log/activity-log.controller.ts` (create) | `listActivityLogsHandler`, `enqueueCleanHandler`, `cleanStatusHandler`             |
| `src/modules/application/activity-log/activity-log.route.ts` (create)      | Hono routes, default export                                                        |
| `src/queues/activity-log.queue.ts` (create)                                | Queue name + lock key + `CleanJobData` type + lazy `getCleanupQueue()` singleton   |
| `src/queues/activity-log.processor.ts` (create)                            | `activityLogProcessor` + `bootstrapActivityLogCleanup()`                           |
| `src/worker.ts` (modify)                                                   | Register the worker (+ completed/failed lock release) + bootstrap cron             |
| `src/modules/application/app.routes.ts` (modify)                           | Mount `/activity-logs`                                                             |
| `src/test/activity-log/schema.test.ts` (create)                            | Schema parse unit tests                                                            |
| `src/test/activity-log/service.test.ts` (create)                           | Service unit tests (real DB)                                                       |
| `src/test/activity-log/processor.test.ts` (create)                         | Processor unit tests (real DB)                                                     |
| `src/test/activity-log/route.test.ts` (create)                             | Route integration tests (queue mocked)                                             |

**Task dependency order:** 1 → 2 → 3 → 4 → 5 (5 needs 2,3,4). Tasks are sequential (shared types chain). All commits use Conventional Commits.

---

### Task 1: Database index + permissions

**Files:**

- Modify: `prisma/schema.prisma` (model `LoggingActivity`, ~line 146-156)
- Modify: `src/lib/permissions.ts` (`_PERMISSIONS.MASTER` block, ~line 33 — add sibling group)
- Test: `src/test/activity-log/schema.test.ts` (permission-presence assertion lives here temporarily; schema tests added in Task 2)

**Interfaces:**

- Produces: permission keys `'activity_log:read'`, `'activity_log:clean'` (consumed by Task 4 routes & Task 5 tests); `@@index([activity, created_at])` (consumed by Task 3 list query).

- [ ] **Step 1: Write the failing test**

Create `src/test/activity-log/permissions.test.ts`:

```ts
import { test, expect } from "bun:test";
import {
    isValidPermissionKey,
    getAllPermissions,
} from "../../lib/permissions.js";

test("activity_log permission keys are registered", () => {
    expect(isValidPermissionKey("activity_log:read")).toBe(true);
    expect(isValidPermissionKey("activity_log:clean")).toBe(true);
    const modules = getAllPermissions().map((p) => p.module);
    expect(modules).toContain("ACTIVITY_LOG");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `ARCH_ONLY=1 bun test src/test/activity-log/permissions.test.ts`
Expected: FAIL — `isValidPermissionKey("activity_log:read")` returns `false`.
(`ARCH_ONLY=1` skips the DB/Redis preload — this test needs neither.)

- [ ] **Step 3: Add the permission group**

In `src/lib/permissions.ts`, add a new top-level group inside `_PERMISSIONS` (sibling of `MASTER`, after the `MASTER` block closes):

```ts
  ACTIVITY_LOG: {
    READ:  { key: 'activity_log:read',  description: 'Lihat log aktivitas' },
    CLEAN: { key: 'activity_log:clean', description: 'Bersihkan / hapus log aktivitas' },
  },
```

- [ ] **Step 4: Run test to verify it passes**

Run: `ARCH_ONLY=1 bun test src/test/activity-log/permissions.test.ts`
Expected: PASS.

- [ ] **Step 5: Add the index + run migration**

In `prisma/schema.prisma`, model `LoggingActivity`, add the index alongside the existing two:

```prisma
  @@index([email, activity])
  @@index([created_at])
  @@index([activity, created_at])
  @@map("logging_activities")
```

Run: `bunx prisma migrate dev --name add_activity_log_activity_created_at_idx`
Expected: creates `prisma/migrations/<ts>_add_activity_log_activity_created_at_idx/` and regenerates the client. Then `bunx prisma generate` (if not auto-run).

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations src/lib/permissions.ts src/test/activity-log/permissions.test.ts
git commit -m "feat(activity-log): add activity+created_at index and ACTIVITY_LOG perms"
```

---

### Task 2: Schema (`activity-log.schema.ts`)

**Files:**

- Create: `src/modules/application/activity-log/activity-log.schema.ts`
- Test: `src/test/activity-log/schema.test.ts`

**Interfaces:**

- Consumes: `LogActivities` enum from `@prisma/client`.
- Produces:
    - `QueryActivityLogSchema` / `QueryActivityLogDTO` = `{ search?, email?, activity?, date_from?: Date, date_to?: Date, page?: number, take?: number }`
    - `ResponseActivityLogSchema` / `ResponseActivityLogDTO` = `{ id: number, email: string, activity: LogActivities, description: string, created_at: Date }`
    - `RequestActivityLogSchema` / `RequestActivityLogDTO` = `{ mode: "olderThan", days: number } | { mode: "all" }`
    - `ParamActivityLogSchema` / `ParamActivityLogDTO` = `{ jobId: string }`

- [ ] **Step 1: Write the failing test**

Create `src/test/activity-log/schema.test.ts`:

```ts
import { test, expect } from "bun:test";
import {
    QueryActivityLogSchema,
    RequestActivityLogSchema,
    ParamActivityLogSchema,
} from "../../modules/application/activity-log/activity-log.schema.js";

test("Query applies defaults and coerces", () => {
    const parsed = QueryActivityLogSchema.parse({
        page: "2",
        take: "50",
        date_from: "2026-01-01",
    });
    expect(parsed.page).toBe(2);
    expect(parsed.take).toBe(50);
    expect(parsed.date_from).toBeInstanceOf(Date);
});

test("Query rejects take over 100", () => {
    expect(QueryActivityLogSchema.safeParse({ take: "999" }).success).toBe(
        false,
    );
});

test("Query rejects unknown activity enum", () => {
    expect(QueryActivityLogSchema.safeParse({ activity: "NOPE" }).success).toBe(
        false,
    );
});

test("Request accepts olderThan with positive days", () => {
    expect(
        RequestActivityLogSchema.safeParse({ mode: "olderThan", days: 30 })
            .success,
    ).toBe(true);
});

test("Request rejects olderThan with days < 1", () => {
    expect(
        RequestActivityLogSchema.safeParse({ mode: "olderThan", days: 0 })
            .success,
    ).toBe(false);
});

test("Request accepts all without days", () => {
    expect(RequestActivityLogSchema.safeParse({ mode: "all" }).success).toBe(
        true,
    );
});

test("Request rejects unknown mode", () => {
    expect(RequestActivityLogSchema.safeParse({ mode: "wipe" }).success).toBe(
        false,
    );
});

test("Param requires non-empty jobId", () => {
    expect(ParamActivityLogSchema.safeParse({ jobId: "" }).success).toBe(false);
    expect(ParamActivityLogSchema.safeParse({ jobId: "abc" }).success).toBe(
        true,
    );
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `ARCH_ONLY=1 bun test src/test/activity-log/schema.test.ts`
Expected: FAIL — module `activity-log.schema.js` not found.

- [ ] **Step 3: Write the schema**

Create `src/modules/application/activity-log/activity-log.schema.ts`:

```ts
import { z } from "zod";
import { LogActivities } from "@prisma/client";

// ─── Query (list filters) ─────────────────────────────────────────
export const QueryActivityLogSchema = z.object({
    search: z
        .string({ message: "Pencarian harus berupa teks" })
        .trim()
        .optional(),
    email: z.string({ message: "Email harus berupa teks" }).trim().optional(),
    activity: z
        .nativeEnum(LogActivities, { message: "Aktivitas tidak valid" })
        .optional(),
    date_from: z.date({ message: "Tanggal awal tidak valid" }).optional(),
    date_to: z.date({ message: "Tanggal akhir tidak valid" }).optional(),
    page: z
        .number({ message: "Halaman harus berupa angka" })
        .int()
        .min(1)
        .default(1)
        .optional(),
    take: z
        .number({ message: "Jumlah data harus berupa angka" })
        .int()
        .min(1)
        .max(100)
        .default(20)
        .optional(),
});
export type QueryActivityLogDTO = z.infer<typeof QueryActivityLogSchema>;

// ─── Response (one log row) ───────────────────────────────────────
export const ResponseActivityLogSchema = z.object({
    id: z.number().int(),
    email: z.string(),
    activity: z.nativeEnum(LogActivities),
    description: z.string(),
    created_at: z.date(),
});
export type ResponseActivityLogDTO = z.infer<typeof ResponseActivityLogSchema>;

// ─── Request (clean criteria) ─────────────────────────────────────
export const RequestActivityLogSchema = z.discriminatedUnion("mode", [
    z.object({
        mode: z.literal("olderThan"),
        days: z
            .number({ message: "days harus berupa angka" })
            .int()
            .min(1, "days minimal 1"),
    }),
    z.object({ mode: z.literal("all") }),
]);
export type RequestActivityLogDTO = z.input<typeof RequestActivityLogSchema>;

// ─── Param (status route) ─────────────────────────────────────────
export const ParamActivityLogSchema = z.object({
    jobId: z.string().min(1, "jobId wajib"),
});
export type ParamActivityLogDTO = z.input<typeof ParamActivityLogSchema>;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `ARCH_ONLY=1 bun test src/test/activity-log/schema.test.ts`
Expected: PASS (8 tests).

- [ ] **Step 5: Commit**

```bash
git add src/modules/application/activity-log/activity-log.schema.ts src/test/activity-log/schema.test.ts
git commit -m "feat(activity-log): add zod schemas and DTOs"
```

---

### Task 3: Service (`activity-log.service.ts`)

**Files:**

- Create: `src/modules/application/activity-log/activity-log.service.ts`
- Test: `src/test/activity-log/service.test.ts`

**Interfaces:**

- Consumes: `QueryActivityLogDTO`, `RequestActivityLogDTO`, `ResponseActivityLogDTO` (Task 2); `prisma` from `config/prisma`.
- Produces:
    - `listActivityLogs(query: QueryActivityLogDTO): Promise<{ items: ResponseActivityLogDTO[]; total: number; page: number; take: number }>`
    - `pruneActivityLogs(input: { mode: "olderThan"; days: number } | { mode: "all" }): Promise<{ deleted: number }>`
    - `wipeAllActivityLogs(): Promise<void>`

- [ ] **Step 1: Write the failing test**

Create `src/test/activity-log/service.test.ts`:

```ts
import { describe, test, expect, beforeEach } from "bun:test";
import prisma from "../../config/prisma.js";
import {
    listActivityLogs,
    pruneActivityLogs,
    wipeAllActivityLogs,
} from "../../modules/application/activity-log/activity-log.service.js";

const DAY = 24 * 60 * 60 * 1000;
const EMAIL = "svc-actlog@test.local";

async function seed() {
    await prisma.loggingActivity.deleteMany({ where: { email: EMAIL } });
    await prisma.loggingActivity.createMany({
        data: [
            {
                email: EMAIL,
                activity: "LOGIN",
                description: "recent login",
                created_at: new Date(Date.now() - 1 * DAY),
            },
            {
                email: EMAIL,
                activity: "UPDATE",
                description: "mid update",
                created_at: new Date(Date.now() - 10 * DAY),
            },
            {
                email: EMAIL,
                activity: "DELETE",
                description: "old delete",
                created_at: new Date(Date.now() - 40 * DAY),
            },
        ],
    });
}

describe("listActivityLogs", () => {
    beforeEach(seed);

    test("filters by activity and returns newest first", async () => {
        const res = await listActivityLogs({
            email: EMAIL,
            activity: "DELETE",
        });
        expect(res.items.every((i) => i.activity === "DELETE")).toBe(true);
        expect(res.items[0]?.description).toBe("old delete");
    });

    test("paginates with page/take and reports total", async () => {
        const res = await listActivityLogs({ email: EMAIL, page: 1, take: 2 });
        expect(res.items.length).toBe(2);
        expect(res.total).toBeGreaterThanOrEqual(3);
        expect(res.page).toBe(1);
        expect(res.take).toBe(2);
    });
});

describe("pruneActivityLogs", () => {
    beforeEach(seed);

    test("olderThan deletes only rows older than the cutoff", async () => {
        const { deleted } = await pruneActivityLogs({
            mode: "olderThan",
            days: 30,
        });
        expect(deleted).toBe(1); // only the 40-day-old row
        const remaining = await prisma.loggingActivity.count({
            where: { email: EMAIL },
        });
        expect(remaining).toBe(2);
    });

    test("all deletes everything and returns count", async () => {
        const before = await prisma.loggingActivity.count();
        const { deleted } = await pruneActivityLogs({ mode: "all" });
        expect(deleted).toBe(before);
        expect(await prisma.loggingActivity.count()).toBe(0);
    });
});

describe("wipeAllActivityLogs", () => {
    beforeEach(seed);

    test("truncates the table", async () => {
        await wipeAllActivityLogs();
        expect(await prisma.loggingActivity.count()).toBe(0);
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test src/test/activity-log/service.test.ts`
Expected: FAIL — module `activity-log.service.js` not found.

- [ ] **Step 3: Write the service**

Create `src/modules/application/activity-log/activity-log.service.ts`:

```ts
import prisma from "../../../../config/prisma.js";
import type { Prisma } from "@prisma/client";
import type {
    QueryActivityLogDTO,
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

// Single bulk delete; deleteMany never raises P2025/P2002 → no try/catch (R007 N/A).
export async function pruneActivityLogs(
    input: { mode: "olderThan"; days: number } | { mode: "all" },
): Promise<{ deleted: number }> {
    if (input.mode === "olderThan") {
        const cutoff = new Date(Date.now() - input.days * 24 * 60 * 60 * 1000);
        const { count } = await prisma.loggingActivity.deleteMany({
            where: { created_at: { lt: cutoff } },
        });
        return { deleted: count };
    }
    const { count } = await prisma.loggingActivity.deleteMany({});
    return { deleted: count };
}

// Full wipe + id reset. Fixed identifier, zero interpolation → raw-SQL-safe.
export async function wipeAllActivityLogs(): Promise<void> {
    await prisma.$executeRaw`TRUNCATE TABLE "logging_activities" RESTART IDENTITY`;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test src/test/activity-log/service.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/modules/application/activity-log/activity-log.service.ts src/test/activity-log/service.test.ts
git commit -m "feat(activity-log): add list/prune/wipe service functions"
```

---

### Task 4: Queue + processor + worker registration

**Files:**

- Create: `src/queues/activity-log.queue.ts`
- Create: `src/queues/activity-log.processor.ts`
- Modify: `src/worker.ts`
- Test: `src/test/activity-log/processor.test.ts`

**Interfaces:**

- Consumes: `pruneActivityLogs`, `wipeAllActivityLogs` (Task 3); `logActivityFor` (`src/lib/activity-logger.ts`); `redisClient` (`src/config/redis.ts`); `env` (`src/config/env.ts`).
- Produces:
    - `ACTIVITY_LOG_QUEUE: string`, `CLEAN_LOCK_KEY: string`
    - `type CleanJobData = { mode: "olderThan"; days: number; actorEmail: string } | { mode: "all"; actorEmail: string }`
    - `getCleanupQueue(): Queue<CleanJobData>` (lazy singleton — consumed by Task 5 controller)
    - `activityLogProcessor(job): Promise<{ deleted: number } | void>`
    - `bootstrapActivityLogCleanup(): Promise<void>`

- [ ] **Step 1: Write the failing test**

Create `src/test/activity-log/processor.test.ts`. It invokes the processor directly with a hand-built job object (no live BullMQ):

```ts
import { describe, test, expect, beforeEach } from "bun:test";
import prisma from "../../config/prisma.js";
import { activityLogProcessor } from "../../queues/activity-log.processor.js";
import type { CleanJobData } from "../../queues/activity-log.queue.js";

const DAY = 24 * 60 * 60 * 1000;
const EMAIL = "proc-actlog@test.local";

type FakeJob = {
    name: string;
    data: CleanJobData | Record<string, never>;
    returnvalue?: unknown;
};
const fakeJob = (
    name: string,
    data: CleanJobData | Record<string, never>,
): FakeJob => ({ name, data });

async function seedOld() {
    await prisma.loggingActivity.deleteMany({ where: { email: EMAIL } });
    await prisma.loggingActivity.createMany({
        data: [
            {
                email: EMAIL,
                activity: "LOGIN",
                description: "recent",
                created_at: new Date(Date.now() - 1 * DAY),
            },
            {
                email: EMAIL,
                activity: "DELETE",
                description: "old",
                created_at: new Date(Date.now() - 40 * DAY),
            },
        ],
    });
}

describe("activityLogProcessor", () => {
    beforeEach(seedOld);

    test("clean/olderThan deletes old rows and writes one CLEAN audit log", async () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const result = await activityLogProcessor(
            fakeJob("clean", {
                mode: "olderThan",
                days: 30,
                actorEmail: EMAIL,
            }) as any,
        );
        expect(result).toEqual({ deleted: 1 });
        const cleanLogs = await prisma.loggingActivity.findMany({
            where: { email: EMAIL, activity: "CLEAN" },
        });
        expect(cleanLogs.length).toBe(1);
        expect(cleanLogs[0]?.description).toContain("Bersihkan 1");
    });

    test("wipe truncates everything and writes a system CLEAN log", async () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await activityLogProcessor(fakeJob("wipe", {}) as any);
        const all = await prisma.loggingActivity.findMany();
        expect(all.length).toBe(1); // only the system CLEAN breadcrumb written after truncate
        expect(all[0]?.email).toBe("system@system.local");
        expect(all[0]?.activity).toBe("CLEAN");
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test src/test/activity-log/processor.test.ts`
Expected: FAIL — module `activity-log.processor.js` not found.

- [ ] **Step 3: Write the queue config**

Create `src/queues/activity-log.queue.ts`:

```ts
import { Queue } from "bullmq";
import type { RedisOptions } from "ioredis";
import { env } from "../config/env.js";

export const ACTIVITY_LOG_QUEUE =
    env.NODE_ENV === "test"
        ? "test-activity-log-cleanup"
        : "activity-log-cleanup";
export const CLEAN_LOCK_KEY = "activity-log:clean:lock";

export type CleanJobData =
    | { mode: "olderThan"; days: number; actorEmail: string }
    | { mode: "all"; actorEmail: string };

const connection: RedisOptions = {
    host: env.REDIS_HOST,
    port: env.REDIS_PORT,
    password: env.REDIS_PASSWORD || undefined,
    db: env.REDIS_DB,
};

let _queue: Queue<CleanJobData> | undefined;

// Lazy: building the Queue opens a Redis connection, so defer it until a
// handler actually needs it (importing app.ts must NOT open a BullMQ socket).
export function getCleanupQueue(): Queue<CleanJobData> {
    if (!_queue)
        _queue = new Queue<CleanJobData>(ACTIVITY_LOG_QUEUE, { connection });
    return _queue;
}
```

(Confirm `env` exposes `NODE_ENV`, `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_DB` — it does; same fields used by `src/queues/exchange-rate.processor.ts`.)

- [ ] **Step 4: Write the processor + bootstrap**

Create `src/queues/activity-log.processor.ts`:

```ts
import type { Job } from "bullmq";
import { logActivityFor } from "../lib/activity-logger.js";
import {
    pruneActivityLogs,
    wipeAllActivityLogs,
} from "../modules/application/activity-log/activity-log.service.js";
import { getCleanupQueue, type CleanJobData } from "./activity-log.queue.js";

export const activityLogProcessor = async (
    job: Job<CleanJobData | Record<string, never>>,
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
    const queue = getCleanupQueue();
    await queue.add(
        "wipe",
        {},
        {
            repeat: { pattern: "0 3 1 1,7 *", tz: "Asia/Jakarta" }, // 03:00 WIB, 1 Jan & 1 Jul
            jobId: "activity-log-cleanup-cron",
        },
    );
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `bun test src/test/activity-log/processor.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 6: Register the worker + cron in `src/worker.ts`**

Add imports near the top of `src/worker.ts`:

```ts
import { redisClient } from "./config/redis.js";
import {
    activityLogProcessor,
    bootstrapActivityLogCleanup,
} from "./queues/activity-log.processor.js";
import {
    ACTIVITY_LOG_QUEUE,
    CLEAN_LOCK_KEY,
} from "./queues/activity-log.queue.js";
```

After the existing `registerQueue('fx-rate-refresh', …)` / `bootstrapExchangeRate()` block, add a dedicated registration (the generic `registerQueue` only wires `error`; this worker also needs lock release on terminal states):

```ts
const activityLogWorker = new Worker(ACTIVITY_LOG_QUEUE, activityLogProcessor, {
    connection,
});
activityLogWorker.on("error", (err) =>
    logger.error(`Worker error on queue '${ACTIVITY_LOG_QUEUE}'`, {
        error: err.message,
    }),
);
activityLogWorker.on("completed", async (job) => {
    if (job.name === "clean") await redisClient.del(CLEAN_LOCK_KEY);
});
activityLogWorker.on("failed", async (job) => {
    if (job?.name === "clean") await redisClient.del(CLEAN_LOCK_KEY);
});
workers.push(activityLogWorker);
bootstrapActivityLogCleanup().catch((err) =>
    logger.error("Activity log cleanup bootstrap failed", {
        error: err.message,
    }),
);
```

- [ ] **Step 7: Verify worker still type-checks / boots**

Run: `bunx tsc --noEmit`
Expected: no new errors. (Do not start the worker process here — it requires Redis; type-check is the gate.)

- [ ] **Step 8: Commit**

```bash
git add src/queues/activity-log.queue.ts src/queues/activity-log.processor.ts src/worker.ts src/test/activity-log/processor.test.ts
git commit -m "feat(activity-log): add cleanup queue, worker processor, and 6-month cron"
```

---

### Task 5: Controller + routes + registration

**Files:**

- Create: `src/modules/application/activity-log/activity-log.controller.ts`
- Create: `src/modules/application/activity-log/activity-log.route.ts`
- Modify: `src/modules/application/app.routes.ts`
- Test: `src/test/activity-log/route.test.ts`

**Interfaces:**

- Consumes: `listActivityLogs` (Task 3); `getCleanupQueue`, `CLEAN_LOCK_KEY` (Task 4); schemas/DTOs (Task 2); `sendSuccess`, `getValidated`, `validate`, `requirePerm`, `redisClient`, `ConflictError`, `NotFoundError`.
- Produces: `activityLogRoute` (default export) mounted at `/api/app/activity-logs`.

- [ ] **Step 1: Write the failing test**

Create `src/test/activity-log/route.test.ts`. Mock the cleanup-queue module so no live BullMQ connection opens; keep Redis real for the lock test.

```ts
import { describe, test, expect, beforeAll, afterEach, mock } from "bun:test";

// Mock the queue module BEFORE importing app (controller imports it transitively).
const addMock = mock(
    async (_name: string, _data: unknown, opts: { jobId: string }) => ({
        id: opts.jobId,
    }),
);
const getJobMock = mock(async (id: string) =>
    id === "known-job"
        ? { id, getState: async () => "completed", returnvalue: { deleted: 7 } }
        : null,
);
mock.module("../../queues/activity-log.queue.js", () => ({
    ACTIVITY_LOG_QUEUE: "test-activity-log-cleanup",
    CLEAN_LOCK_KEY: "activity-log:clean:lock",
    getCleanupQueue: () => ({ add: addMock, getJob: getJobMock }),
}));

const app = (await import("../../app.js")).default;
const { encryptAccess } = await import("../../lib/paseto.js");
const { getAllPermissions } = await import("../../lib/permissions.js");
const { redisClient } = await import("../../config/redis.js");
const { TEST_SUPERADMIN_ID, TEST_STAFF_ID } = await import("../../setup.js");

const ALL_PERMS = getAllPermissions().map((p) => p.key);
let superToken: string;
let noPermToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID,
        role: "superadmin",
        perms: ALL_PERMS,
        is_system: true,
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: [],
        is_system: false,
    });
});

afterEach(async () => {
    await redisClient.del("activity-log:clean:lock");
    addMock.mockClear();
});

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

describe("GET /api/app/activity-logs", () => {
    test("401 without token", async () => {
        expect((await app.request("/api/app/activity-logs")).status).toBe(401);
    });
    test("403 without activity_log:read", async () => {
        expect(
            (
                await app.request("/api/app/activity-logs", {
                    headers: auth(noPermToken),
                })
            ).status,
        ).toBe(403);
    });
    test("200 returns paginated shape", async () => {
        const res = await app.request("/api/app/activity-logs", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
            data: {
                items: unknown[];
                total: number;
                page: number;
                take: number;
            };
        };
        expect(Array.isArray(body.data.items)).toBe(true);
        expect(typeof body.data.total).toBe("number");
    });
    test("422 on take over 100", async () => {
        expect(
            (
                await app.request("/api/app/activity-logs?take=999", {
                    headers: auth(superToken),
                })
            ).status,
        ).toBe(422);
    });
});

describe("POST /api/app/activity-logs/clean", () => {
    test("202 enqueues and returns jobId", async () => {
        const res = await app.request("/api/app/activity-logs/clean", {
            method: "POST",
            headers: {
                ...auth(superToken),
                "content-type": "application/json",
            },
            body: JSON.stringify({ mode: "olderThan", days: 30 }),
        });
        expect(res.status).toBe(202);
        const body = (await res.json()) as { data: { jobId: string } };
        expect(typeof body.data.jobId).toBe("string");
        expect(addMock).toHaveBeenCalledTimes(1);
    });

    test("409 when a clean is already running (lock held)", async () => {
        await redisClient.set("activity-log:clean:lock", "1", "EX", 600, "NX");
        const res = await app.request("/api/app/activity-logs/clean", {
            method: "POST",
            headers: {
                ...auth(superToken),
                "content-type": "application/json",
            },
            body: JSON.stringify({ mode: "all" }),
        });
        expect(res.status).toBe(409);
    });

    test("422 on invalid mode", async () => {
        const res = await app.request("/api/app/activity-logs/clean", {
            method: "POST",
            headers: {
                ...auth(superToken),
                "content-type": "application/json",
            },
            body: JSON.stringify({ mode: "nope" }),
        });
        expect(res.status).toBe(422);
    });

    test("403 without activity_log:clean", async () => {
        const res = await app.request("/api/app/activity-logs/clean", {
            method: "POST",
            headers: {
                ...auth(noPermToken),
                "content-type": "application/json",
            },
            body: JSON.stringify({ mode: "all" }),
        });
        expect(res.status).toBe(403);
    });
});

describe("GET /api/app/activity-logs/clean/:jobId", () => {
    test("404 for unknown job", async () => {
        const res = await app.request("/api/app/activity-logs/clean/missing", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(404);
    });
    test("200 returns status and deleted count for known job", async () => {
        const res = await app.request(
            "/api/app/activity-logs/clean/known-job",
            { headers: auth(superToken) },
        );
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
            data: { jobId: string; status: string; deleted?: number };
        };
        expect(body.data.status).toBe("completed");
        expect(body.data.deleted).toBe(7);
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test src/test/activity-log/route.test.ts`
Expected: FAIL — controller/route modules not found (and route not mounted).

- [ ] **Step 3: Write the controller**

Create `src/modules/application/activity-log/activity-log.controller.ts`:

```ts
import type { Context } from "hono";
import { randomUUID } from "node:crypto";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { redisClient } from "../../../../config/redis.js";
import { ConflictError, NotFoundError } from "../../../../lib/errors.js";
import { listActivityLogs } from "./activity-log.service.js";
import {
    getCleanupQueue,
    CLEAN_LOCK_KEY,
} from "../../../../queues/activity-log.queue.js";
import type {
    QueryActivityLogDTO,
    RequestActivityLogDTO,
    ParamActivityLogDTO,
} from "./activity-log.schema.js";

export const listActivityLogsHandler = async (c: Context) => {
    const query = getValidated<QueryActivityLogDTO>(c, "query");
    return sendSuccess(c, await listActivityLogs(query), 200);
};

function isCleanResult(v: unknown): v is { deleted: number } {
    return (
        typeof v === "object" &&
        v !== null &&
        typeof (v as { deleted?: unknown }).deleted === "number"
    );
}

export const enqueueCleanHandler = async (c: Context) => {
    const body = getValidated<RequestActivityLogDTO>(c, "json");
    const user = c.get("user");
    const actorEmail = user?.email ?? "system@system.local";

    const locked = await redisClient.set(CLEAN_LOCK_KEY, "1", "EX", 600, "NX");
    if (!locked) throw new ConflictError("Pembersihan log sedang berjalan");

    try {
        const jobId = randomUUID();
        await getCleanupQueue().add(
            "clean",
            { ...body, actorEmail },
            { jobId },
        );
        return sendSuccess(c, { jobId }, 202);
    } catch (e) {
        await redisClient.del(CLEAN_LOCK_KEY); // release on enqueue failure
        throw e;
    }
};

export const cleanStatusHandler = async (c: Context) => {
    const { jobId } = getValidated<ParamActivityLogDTO>(c, "param");
    const job = await getCleanupQueue().getJob(jobId);
    if (!job) throw new NotFoundError("Job pembersihan tidak ditemukan");
    const status = await job.getState();
    const deleted = isCleanResult(job.returnvalue)
        ? job.returnvalue.deleted
        : undefined;
    return sendSuccess(c, { jobId, status, deleted }, 200);
};
```

(Verify `ConflictError` maps to 409 and `NotFoundError` to 404 in `src/lib/errors.ts` — they do, per the class list.)

- [ ] **Step 4: Write the route**

Create `src/modules/application/activity-log/activity-log.route.ts`:

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import {
    QueryActivityLogSchema,
    RequestActivityLogSchema,
    ParamActivityLogSchema,
} from "./activity-log.schema.js";
import {
    listActivityLogsHandler,
    enqueueCleanHandler,
    cleanStatusHandler,
} from "./activity-log.controller.js";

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

- [ ] **Step 5: Mount the route in `src/modules/application/app.routes.ts`**

Add the import next to the others and register it:

```ts
import activityLogRoute from "./activity-log/activity-log.route.js";
// …
appRoutes.route("/activity-logs", activityLogRoute);
```

- [ ] **Step 6: Run test to verify it passes**

Run: `bun test src/test/activity-log/route.test.ts`
Expected: PASS (10 tests).

- [ ] **Step 7: Run the full feature suite + type-check + conventions gate**

Run:

```bash
bun test src/test/activity-log/
bunx tsc --noEmit
ARCH_ONLY=1 bun test src/test/arch/ src/test/conventions/
```

Expected: all green (arch/naming/D1/L1-L3 + R002/R004/R005/R006/R007 conventions pass for the new files).

- [ ] **Step 8: Commit**

```bash
git add src/modules/application/activity-log/activity-log.controller.ts \
        src/modules/application/activity-log/activity-log.route.ts \
        src/modules/application/app.routes.ts \
        src/test/activity-log/route.test.ts
git commit -m "feat(activity-log): add controller, routes, and mount /activity-logs"
```

---

## Self-Review

**Spec coverage:**

- List w/ filters + pagination → Task 2 (schema) + Task 3 (`listActivityLogs`) + Task 5 (GET route). ✓
- Async manual clean (202 + jobId, prune-old / purge) → Task 2 (Request schema) + Task 3 (`pruneActivityLogs`) + Task 4 (queue/processor/lock release) + Task 5 (`enqueueCleanHandler`, POST). ✓
- Clean status endpoint → Task 2 (Param) + Task 5 (`cleanStatusHandler`, GET). ✓
- Redis `SET NX` lock + 409 → Task 5 controller + Task 4 lock release on terminal. ✓
- 6-month cron wipe (TRUNCATE) → Task 3 (`wipeAllActivityLogs`) + Task 4 (`bootstrapActivityLogCleanup`, worker registration). ✓
- CLEAN audit at worker mutation site (R002 N/A) → Task 4 processor. ✓
- `@@index([activity, created_at])` + migration → Task 1. ✓
- Permissions `activity_log:read`/`:clean` → Task 1. ✓
- Tests unit (service, processor, schema) + integration (route) → Tasks 2-5. ✓

**Placeholder scan:** no TBD/TODO; every code step shows full code; every run step shows command + expected. ✓

**Type consistency:** `listActivityLogs`/`pruneActivityLogs`/`wipeAllActivityLogs` signatures identical across Task 3 def, Task 4 consumer, and tests. `CleanJobData`, `getCleanupQueue`, `CLEAN_LOCK_KEY`, `ACTIVITY_LOG_QUEUE` identical across Task 4 def and Task 5 consumer/mock. `isCleanResult` guard narrows `job.returnvalue` (no `any`). DTO names match Task 2 exports. ✓

---

## Execution Handoff

After the plan is approved, the user also requested (separate follow-on cycle, NOT part of these 5 coding tasks): run `/module-documentation` to produce the BE→FE contract docs + frontend-integration doc, and update the Postman collection.
