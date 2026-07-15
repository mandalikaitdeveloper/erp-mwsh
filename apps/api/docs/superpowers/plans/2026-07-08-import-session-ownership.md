# Import Session Ownership Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bind every import `import_id` (preview/status/execute) across all 4 CSV import pipelines (rm, fg, suppliers, suppliers/fragrance) to the account email that created it, so a non-owner holding only the base `:read`/`:write` permission can no longer read or execute someone else's import session.

**Architecture:** Centralize the ownership check in the shared `ImportCacheService` (`src/lib/utils/import.cache.ts`) so `save`/`get` become owner-aware — any mismatch returns `null`, indistinguishable from a missing/expired key. Thread an `ownerEmail`/`requesterEmail` param through each pipeline's `preview`/`getPreview`/`execute` (already flows through the existing cache lookup, so no new branching needed there). `getStatus` reads BullMQ directly (not the cache), so it gets its own explicit comparison against `job.data.actorEmail`, which requires adding `actorEmail` to 3 of the 4 job payload schemas (rm already has it).

**Tech Stack:** Bun, Hono, BullMQ, Redis (`ImportCacheService`), Zod, `bun test`.

## Global Constraints

- Owner identity is `RequestUser.email` (from `c.get("user")` in controllers, or `job.data.actorEmail` in workers) — never an account id. Matches the project's existing actor-tracking convention.
- Ownership mismatch and "doesn't exist" MUST throw with the exact same message the function already uses for the missing-key/missing-job case — never a new/different string, and never `ForbiddenError` (403). This is load-bearing: differing messages or status codes reopen the existence-confirmation side channel this fix closes.
    - Cache-backed functions (`getPreview`, `execute`): reuse `"Sesi import tidak ditemukan atau sudah kadaluwarsa"`.
    - `getStatus`: reuse `"Job import tidak ditemukan"`.
- `execute()` requires the same actor who called `preview()` — no cross-user handoff (locked design decision, no share/assign feature exists).
- No new Prisma models, migrations, permissions, or endpoints. No `any`/`unknown` introduced — the cache envelope `{ owner: string; data: T }` stays fully typed.
- Only `src/lib/utils/import.cache.ts` changes in `src/lib` (business-agnostic, no Prisma import). All other changes stay inside each pipeline's existing `*.schema.ts` / `*.service.ts` / `*.controller.ts` / `queue/*.queue.ts` / `queue/*.worker.ts` — no new files, no cross-feature imports.
- Route files (`*.route.ts`) and `requirePerm(...)` gates are unchanged — this fix only threads a param through existing functions, it does not change permission requirements.
- Run `bun scripts/check-conventions.ts` and `NODE_ENV=test ARCH_ONLY=1 bun test src/test/arch/` before considering the branch done (same gate the pre-commit hook already runs).

---

### Task 1: `ImportCacheService` — owner-aware save/get

**Files:**

- Modify: `src/lib/utils/import.cache.ts` (whole file, 24 lines)
- Test: `src/test/lib/import.cache.test.ts` (new)

**Interfaces:**

- Produces: `ImportCacheService.save<T>(prefix: string, id: string, data: T, owner: string, ttl?: number): Promise<void>` — signature change, `owner` is a new required 4th positional param (ttl shifts to 5th, still optional).
- Produces: `ImportCacheService.get<T>(prefix: string, id: string, requester: string): Promise<T | null>` — signature change, `requester` is a new required 3rd param; returns `null` on missing key OR owner mismatch.
- `extendTTL` and `remove` signatures are unchanged (owner-agnostic).

- [ ] **Step 1: Write the failing test**

Create `src/test/lib/import.cache.test.ts`:

```ts
import { describe, expect, test, beforeEach } from "bun:test";
import { ImportCacheService } from "../../lib/utils/import.cache.js";
import { redisClient } from "../../config/redis.js";

const PREFIX = "test:import-cache";

describe("ImportCacheService — owner-aware save/get", () => {
    beforeEach(async () => {
        const keys = await redisClient.keys(`${PREFIX}:*`);
        if (keys.length > 0) await redisClient.del(...keys);
    });

    test("get returns the data when requester matches the owner", async () => {
        await ImportCacheService.save(
            PREFIX,
            "id-1",
            { total: 5 },
            "owner@test.local",
        );
        const result = await ImportCacheService.get<{ total: number }>(
            PREFIX,
            "id-1",
            "owner@test.local",
        );
        expect(result).toEqual({ total: 5 });
    });

    test("get returns null when requester is not the owner", async () => {
        await ImportCacheService.save(
            PREFIX,
            "id-2",
            { total: 7 },
            "owner@test.local",
        );
        const result = await ImportCacheService.get<{ total: number }>(
            PREFIX,
            "id-2",
            "attacker@test.local",
        );
        expect(result).toBeNull();
    });

    test("get returns null when the key does not exist, same as owner mismatch", async () => {
        const result = await ImportCacheService.get<{ total: number }>(
            PREFIX,
            "does-not-exist",
            "anyone@test.local",
        );
        expect(result).toBeNull();
    });

    test("extendTTL and remove stay owner-agnostic", async () => {
        await ImportCacheService.save(
            PREFIX,
            "id-3",
            { total: 1 },
            "owner@test.local",
        );
        await ImportCacheService.extendTTL(PREFIX, "id-3", 60);
        const stillThere = await ImportCacheService.get<{ total: number }>(
            PREFIX,
            "id-3",
            "owner@test.local",
        );
        expect(stillThere).toEqual({ total: 1 });

        await ImportCacheService.remove(PREFIX, "id-3");
        const afterRemove = await ImportCacheService.get<{ total: number }>(
            PREFIX,
            "id-3",
            "owner@test.local",
        );
        expect(afterRemove).toBeNull();
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test src/test/lib/import.cache.test.ts`
Expected: FAIL — `save`/`get` currently take fewer args; TypeScript will refuse to compile the 4th/3rd arg, or (if run loosely) the owner check doesn't exist so the "not the owner" test returns the data instead of `null`.

- [ ] **Step 3: Implement owner-aware save/get**

Replace `src/lib/utils/import.cache.ts` in full:

```ts
import { redisClient } from "../../config/redis.js";

const DEFAULT_TTL = 300;

type CacheEnvelope<T> = {
    owner: string;
    data: T;
};

export const ImportCacheService = {
    _key(prefix: string, id: string): string {
        return `${prefix}:${id}`;
    },
    async save<T>(
        prefix: string,
        id: string,
        data: T,
        owner: string,
        ttl = DEFAULT_TTL,
    ): Promise<void> {
        const envelope: CacheEnvelope<T> = { owner, data };
        await redisClient.setex(
            this._key(prefix, id),
            ttl,
            JSON.stringify(envelope),
        );
    },
    async get<T>(
        prefix: string,
        id: string,
        requester: string,
    ): Promise<T | null> {
        const raw = await redisClient.get(this._key(prefix, id));
        if (!raw) return null;
        const parsed = JSON.parse(raw) as CacheEnvelope<T>;
        if (parsed.owner !== requester) return null;
        return parsed.data;
    },
    async remove(prefix: string, id: string): Promise<void> {
        await redisClient.del(this._key(prefix, id));
    },
    async extendTTL(prefix: string, id: string, ttl: number): Promise<void> {
        await redisClient.expire(this._key(prefix, id), ttl);
    },
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test src/test/lib/import.cache.test.ts`
Expected: PASS — 4 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/utils/import.cache.ts src/test/lib/import.cache.test.ts
git commit -m "fix(import): make ImportCacheService owner-aware to prevent cross-user session access"
```

---

### Task 2: RM import pipeline ownership binding

**Files:**

- Modify: `src/modules/application/inventory/rm/import/import.service.ts:25-297`
- Modify: `src/modules/application/inventory/rm/import/import.controller.ts` (whole file, 39 lines)
- Modify: `src/modules/application/inventory/rm/import/queue/rm-import.worker.ts:26-38`
- Test: `src/test/inventory/rm/import/import.service.test.ts`

**Interfaces:**

- Consumes: `ImportCacheService.save<T>(prefix, id, data, owner, ttl?)` / `ImportCacheService.get<T>(prefix, id, requester)` from Task 1.
- Produces: `preview(buffer: Buffer, ownerEmail: string)`, `getPreview(importId: string, requesterEmail: string)`, `execute(importId: string, mode: "skip"|"update", actorEmail: string)` (signature unchanged, semantics changed), `getStatus(importId: string, requesterEmail: string)`.
- `RMImportJobPayloadSchema` / `enqueueRMImport` already carry `actorEmail` — no schema or queue change in this task.

- [ ] **Step 1: Update the failing/changed tests**

In `src/test/inventory/rm/import/import.service.test.ts`, update every call site to pass an owner/requester email, and add 2 new ownership tests. Apply these changes:

Replace line 2 import (unchanged) — no edit needed there.

Update every `preview(Buffer.from("dummy"))` call (lines 30, 50, 155, 170, 192, 207, 231, 245, 262, 279, 312, 328, 342, 364 — 14 call sites) to `preview(Buffer.from("dummy"), "owner@test.local")`.

Update `getPreview(IMPORT_ID)` call sites (lines 85, 91) to `getPreview(IMPORT_ID, "owner@test.local")`.

Update `getStatus(IMPORT_ID)` call sites (lines 130, 139) to `getStatus(IMPORT_ID, "owner@test.local")`.

`execute(IMPORT_ID, "update", "test@example.com")` call sites (lines 99, 107, 115) stay as-is — signature unchanged.

Add these 2 new tests right after the existing `"execute throws BadRequestError..."` test (after line 117):

```ts
test("execute throws NotFoundError when actorEmail does not match the preview owner", async () => {
    spyOn(redisClient, "set").mockResolvedValueOnce("OK");
    // ImportCacheService.get is owner-aware — a mismatched actorEmail resolves to null, same as missing cache
    spyOn(ImportCacheService, "get").mockResolvedValueOnce(null);
    const delSpy = spyOn(redisClient, "del").mockResolvedValueOnce(1);

    await expect(
        execute(IMPORT_ID, "update", "attacker@example.com"),
    ).rejects.toThrow(/tidak valid/i);
    expect(delSpy).toHaveBeenCalled();
});
```

Add this test right after the existing `"getStatus throws NotFoundError (404) status not found"` test:

```ts
test("getStatus throws NotFoundError when requesterEmail does not match job.data.actorEmail", async () => {
    const mockJob = {
        data: {
            import_id: IMPORT_ID,
            mode: "update",
            actorEmail: "owner@test.local",
        },
        getState: () => Promise.resolve("completed"),
        progress: 100,
        returnvalue: undefined,
        failedReason: undefined,
        attemptsMade: 1,
    } as any;
    spyOn(rmImportQueue, "getJob").mockResolvedValueOnce(mockJob);

    await expect(getStatus(IMPORT_ID, "attacker@test.local")).rejects.toThrow(
        /tidak ditemukan/i,
    );
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test src/test/inventory/rm/import/import.service.test.ts`
Expected: FAIL — TypeScript errors for missing 2nd arg on `getPreview`/`getStatus` and missing 2nd arg on `preview`; the 2 new tests fail because current `getStatus`/`execute` don't check ownership yet.

- [ ] **Step 3: Implement service and controller changes**

In `src/modules/application/inventory/rm/import/import.service.ts`, modify each function:

`preview` (line 25 signature, line 234 save call):

```ts
export const preview = async (buffer: Buffer, ownerEmail: string): Promise<ResponseRMImportPreviewDTO> => {
```

```ts
await ImportCacheService.save(PREFIX, importId, result, ownerEmail, 300);
```

`getPreview` (lines 238-244):

```ts
export const getPreview = async (
    importId: string,
    requesterEmail: string,
): Promise<ResponseRMImportPreviewDTO> => {
    const cache = await ImportCacheService.get<ResponseRMImportPreviewDTO>(
        PREFIX,
        importId,
        requesterEmail,
    );
    if (!cache) {
        throw new NotFoundError(
            "Sesi import tidak ditemukan atau sudah kadaluwarsa",
        );
    }
    return cache;
};
```

`execute` (line 259, cache lookup only — signature already has `actorEmail`):

```ts
const cache = await ImportCacheService.get<ResponseRMImportPreviewDTO>(
    PREFIX,
    importId,
    actorEmail,
);
```

`getStatus` (lines 277-297):

```ts
export const getStatus = async (
    importId: string,
    requesterEmail: string,
): Promise<ResponseRMImportStatusDTO> => {
    const job = await rmImportQueue.getJob(importId);
    if (!job || job.data.actorEmail !== requesterEmail) {
        throw new NotFoundError("Job import tidak ditemukan");
    }

    const state = (await job.getState()) as ImportJobState;
    const progress = Number(job.progress ?? 0);
    const result = job.returnvalue;
    const failedReason = job.failedReason;
    const attemptsMade = job.attemptsMade;

    return {
        import_id: importId,
        state,
        progress,
        ...(result && { result }),
        ...(failedReason && { failedReason }),
        ...(attemptsMade !== undefined && { attemptsMade }),
    };
};
```

Replace `src/modules/application/inventory/rm/import/import.controller.ts` in full:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { GetUploadedFile } from "../../../../../lib/get.file.js";
import * as importService from "./import.service.js";
import type {
    RequestExecuteRMImportDTO,
    ParamRMImportDTO,
} from "./import.schema.js";
import type { RequestUser } from "../../../../../types/index.js";

export const previewHandler = async (c: Context) => {
    const buffer = await GetUploadedFile(c);
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.preview(buffer, actorEmail);
    return sendSuccess(c, data, 201);
};

export const getPreviewHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamRMImportDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.getPreview(import_id, actorEmail);
    return sendSuccess(c, data, 200);
};

export const executeHandler = async (c: Context) => {
    const { import_id, mode } = getValidated<RequestExecuteRMImportDTO>(
        c,
        "json",
    );
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.execute(
        import_id,
        mode ?? "update",
        actorEmail,
    );
    await logActivity(
        c,
        "CREATE",
        `Enqueued RM import ${import_id} in mode ${mode ?? "update"}`,
    );
    return sendSuccess(c, data, 202);
};

export const getStatusHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamRMImportDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.getStatus(import_id, actorEmail);
    return sendSuccess(c, data, 200);
};
```

In `src/modules/application/inventory/rm/import/queue/rm-import.worker.ts`, update the cache lookup at line 27-31 to pass `actorEmail` (already destructured at line 27's `const { import_id, mode, actorEmail } = RMImportJobPayloadSchema.parse(job.data);`):

```ts
const cache = await ImportCacheService.get<{
    rows: RMImportPreviewRow[];
    total: number;
    valid: number;
    invalid: number;
}>(PREFIX, import_id, actorEmail);
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test src/test/inventory/rm/import/`
Expected: PASS — `import.service.test.ts`, `import.route.test.ts` (unaffected — mocks the whole service, no signature-sensitive assertions), `import.worker.test.ts` (unaffected — mocks `ImportCacheService.get` directly).

- [ ] **Step 5: Commit**

```bash
git add src/modules/application/inventory/rm/import/import.service.ts src/modules/application/inventory/rm/import/import.controller.ts src/modules/application/inventory/rm/import/queue/rm-import.worker.ts src/test/inventory/rm/import/import.service.test.ts
git commit -m "fix(rm-import): bind import session ownership to the account that created the preview"
```

---

### Task 3: FG import pipeline ownership binding

**Files:**

- Modify: `src/modules/application/inventory/fg/import/import.schema.ts:154-158`
- Modify: `src/modules/application/inventory/fg/import/queue/import.queue.ts` (whole file, 24 lines)
- Modify: `src/modules/application/inventory/fg/import/import.service.ts:18-258`
- Modify: `src/modules/application/inventory/fg/import/import.controller.ts` (whole file, 36 lines)
- Modify: `src/modules/application/inventory/fg/import/queue/import.worker.ts:18-27`
- Test: `src/test/inventory/fg/import/import.service.test.ts`

**Interfaces:**

- Consumes: `ImportCacheService.save`/`get` from Task 1 (same as Task 2 — independent files, no shared edit with Task 2).
- Produces: `preview(buffer: Buffer, ownerEmail: string)`, `getPreview(importId: string, requesterEmail: string)`, `execute(importId: string, mode: "skip"|"update", actorEmail: string)` (actorEmail is a **new** required 3rd param — was 2 params before), `getStatus(importId: string, requesterEmail: string)`.
- `FGImportJobPayloadSchema` gains `actorEmail: z.string().email()`; `enqueueFGImport` gains a required 3rd `actorEmail: string` param.

- [ ] **Step 1: Read the current FG test file and write the updated/new tests**

Read `src/test/inventory/fg/import/import.service.test.ts` first to get its exact current call sites (it mirrors the RM test file's structure — same `preview(Buffer.from(...))`, `getPreview(IMPORT_ID)`, `execute(IMPORT_ID, mode)`, `getStatus(IMPORT_ID)` pattern, but FG's `execute` currently takes only 2 args, not 3).

Apply the same category of edits as Task 2 Step 1:

- Every `preview(Buffer.from(...))` call → add `, "owner@test.local"` as the 2nd arg.
- Every `getPreview(IMPORT_ID)` call → `getPreview(IMPORT_ID, "owner@test.local")`.
- Every `getStatus(IMPORT_ID)` call → `getStatus(IMPORT_ID, "owner@test.local")`.
- Every `execute(IMPORT_ID, "update")` / `execute(IMPORT_ID, mode)` call → add `, "owner@test.local"` as the 3rd arg (this is new — FG's `execute` didn't take an actor before).

Add the ownership-mismatch tests (same shape as Task 2's, adapted to FG's queue import `fgImportQueue` and error messages — both are identical strings to RM's, confirmed in `import.service.ts:204` and `import.service.ts:241`):

```ts
test("execute throws NotFoundError when actorEmail does not match the preview owner", async () => {
    spyOn(redisClient, "set").mockResolvedValueOnce("OK");
    spyOn(ImportCacheService, "get").mockResolvedValueOnce(null);
    const delSpy = spyOn(redisClient, "del").mockResolvedValueOnce(1);

    await expect(
        execute(IMPORT_ID, "update", "attacker@example.com"),
    ).rejects.toThrow(/tidak valid/i);
    expect(delSpy).toHaveBeenCalled();
});

test("getStatus throws NotFoundError when requesterEmail does not match job.data.actorEmail", async () => {
    const mockJob = {
        data: {
            import_id: IMPORT_ID,
            mode: "update",
            actorEmail: "owner@test.local",
        },
        getState: () => Promise.resolve("completed"),
        progress: 100,
        returnvalue: undefined,
        failedReason: undefined,
        attemptsMade: 1,
    } as any;
    spyOn(fgImportQueue, "getJob").mockResolvedValueOnce(mockJob);

    await expect(getStatus(IMPORT_ID, "attacker@test.local")).rejects.toThrow(
        /tidak ditemukan/i,
    );
});
```

(Import `fgImportQueue` from `"../../../../modules/application/inventory/fg/import/queue/import.queue.js"` at the top of the test file if not already imported — check the existing import block first.)

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test src/test/inventory/fg/import/import.service.test.ts`
Expected: FAIL — same category of failures as Task 2 Step 2, plus `execute(IMPORT_ID, "update")` calls now missing a required 3rd arg.

- [ ] **Step 3: Implement schema, queue, service, controller, and worker changes**

In `src/modules/application/inventory/fg/import/import.schema.ts`, replace lines 154-158:

```ts
export const FGImportJobPayloadSchema = z.object({
    import_id: z.string().guid(),
    mode: z.enum(["skip", "update"]),
    actorEmail: z.string().email(),
});
```

Replace `src/modules/application/inventory/fg/import/queue/import.queue.ts` in full:

```ts
import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import type { FGImportJobPayload } from "../import.schema.js";

export const fgImportQueue = new Queue<FGImportJobPayload>(QUEUES.FG_IMPORT, {
    connection: bullConnection,
});

export const enqueueFGImport = async (
    importId: string,
    mode: "skip" | "update",
    actorEmail: string,
): Promise<void> => {
    await fgImportQueue.add(
        "fg-import",
        { import_id: importId, mode, actorEmail },
        {
            jobId: importId,
            attempts: 3,
            backoff: { type: "exponential", delay: 5000 },
            removeOnComplete: { age: 3600, count: 100 },
            removeOnFail: false,
        },
    );
};
```

In `src/modules/application/inventory/fg/import/import.service.ts`:

`preview` (line 18 signature, line 197 save call):

```ts
export const preview = async (buffer: Buffer, ownerEmail: string): Promise<ResponseFGImportPreviewDTO> => {
```

```ts
await ImportCacheService.save(PREFIX, importId, result, ownerEmail, 300);
```

`getPreview` (lines 201-207):

```ts
export const getPreview = async (
    importId: string,
    requesterEmail: string,
): Promise<ResponseFGImportPreviewDTO> => {
    const cache = await ImportCacheService.get<ResponseFGImportPreviewDTO>(
        PREFIX,
        importId,
        requesterEmail,
    );
    if (!cache) {
        throw new NotFoundError(
            "Sesi import tidak ditemukan atau sudah kadaluwarsa",
        );
    }
    return cache;
};
```

`execute` (lines 209-236):

```ts
export const execute = async (
    importId: string,
    mode: "skip" | "update",
    actorEmail: string,
): Promise<ResponseEnqueueFGImportDTO> => {
    const lockKey = `${PREFIX}:lock:${importId}`;
    const locked = await redisClient.set(lockKey, "1", "EX", 1800, "NX");
    if (!locked) {
        throw new ConflictError("Proses import sedang berjalan");
    }

    try {
        const cache = await ImportCacheService.get<ResponseFGImportPreviewDTO>(
            PREFIX,
            importId,
            actorEmail,
        );
        if (!cache || cache.valid <= 0) {
            throw new BadRequestError(
                "Data preview tidak valid atau sudah kadaluwarsa",
            );
        }

        await enqueueFGImport(importId, mode, actorEmail);

        return {
            import_id: importId,
            jobId: importId,
            state: "queued",
        };
    } catch (err) {
        await redisClient.del(lockKey);
        throw err;
    }
};
```

`getStatus` (lines 238-258):

```ts
export const getStatus = async (
    importId: string,
    requesterEmail: string,
): Promise<ResponseFGImportStatusDTO> => {
    const job = await fgImportQueue.getJob(importId);
    if (!job || job.data.actorEmail !== requesterEmail) {
        throw new NotFoundError("Job import tidak ditemukan");
    }

    const state = (await job.getState()) as ImportJobState;
    const progress = Number(job.progress ?? 0);
    const result = job.returnvalue;
    const failedReason = job.failedReason;
    const attemptsMade = job.attemptsMade;

    return {
        import_id: importId,
        state,
        progress,
        ...(result && { result }),
        ...(failedReason && { failedReason }),
        ...(attemptsMade !== undefined && { attemptsMade }),
    };
};
```

Replace `src/modules/application/inventory/fg/import/import.controller.ts` in full:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { GetUploadedFile } from "../../../../../lib/get.file.js";
import * as importService from "./import.service.js";
import type { RequestFGImportDTO, ParamFGImportDTO } from "./import.schema.js";
import type { RequestUser } from "../../../../../types/index.js";

export const previewHandler = async (c: Context) => {
    const buffer = await GetUploadedFile(c);
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.preview(buffer, actorEmail);
    return sendSuccess(c, data, 201);
};

export const getPreviewHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamFGImportDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.getPreview(import_id, actorEmail);
    return sendSuccess(c, data, 200);
};

export const executeHandler = async (c: Context) => {
    const { import_id, mode } = getValidated<RequestFGImportDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.execute(
        import_id,
        mode ?? "update",
        actorEmail,
    );
    await logActivity(
        c,
        "CREATE",
        `Enqueued FG import ${import_id} in mode ${mode ?? "update"}`,
    );
    return sendSuccess(c, data, 202);
};

export const getStatusHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamFGImportDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.getStatus(import_id, actorEmail);
    return sendSuccess(c, data, 200);
};
```

In `src/modules/application/inventory/fg/import/queue/import.worker.ts`, update line 18 and the cache lookup at lines 22-27:

```ts
const { import_id, mode, actorEmail } = FGImportJobPayloadSchema.parse(
    job.data,
);
```

```ts
const cache = await ImportCacheService.get<{
    rows: FGImportPreviewRow[];
    total: number;
    valid: number;
    invalid: number;
}>(PREFIX, import_id, actorEmail);
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test src/test/inventory/fg/import/`
Expected: PASS — `import.service.test.ts`, `import.route.test.ts` (unaffected), `import.worker.test.ts` (unaffected).

- [ ] **Step 5: Commit**

```bash
git add src/modules/application/inventory/fg/import/import.schema.ts src/modules/application/inventory/fg/import/queue/import.queue.ts src/modules/application/inventory/fg/import/import.service.ts src/modules/application/inventory/fg/import/import.controller.ts src/modules/application/inventory/fg/import/queue/import.worker.ts src/test/inventory/fg/import/import.service.test.ts
git commit -m "fix(fg-import): bind import session ownership to the account that created the preview"
```

---

### Task 4: Suppliers import pipeline ownership binding

**Files:**

- Modify: `src/modules/application/suppliers/import/import.schema.ts:115-122`
- Modify: `src/modules/application/suppliers/import/queue/supplier-import.queue.ts` (whole file, 21 lines)
- Modify: `src/modules/application/suppliers/import/import.service.ts:27-303`
- Modify: `src/modules/application/suppliers/import/import.controller.ts` (whole file, 32 lines)
- Modify: `src/modules/application/suppliers/import/queue/supplier-import.worker.ts:25-34`
- Test: `src/test/suppliers/import/import.service.test.ts`

**Interfaces:**

- Consumes: `ImportCacheService.save`/`get` from Task 1.
- Produces: `preview(buffer: Buffer, ownerEmail: string)`, `getPreview(importId: string, requesterEmail: string)`, `execute(importId: string, mode: ImportMode, actorEmail: string)` (actorEmail is a **new** required 3rd param), `getStatus(importId: string, requesterEmail: string)`.
- `SupplierImportJobPayloadSchema` gains `actorEmail: z.string().email()` — **this is also consumed by Task 5** (`suppliers/fragrance/import.schema.ts` re-exports this exact schema/type), so Task 5 must not start until this task's schema edit is committed.
- `enqueueSupplierImport` gains a required 3rd `actorEmail: string` param.

- [ ] **Step 1: Read the current suppliers test file and write the updated/new tests**

Read `src/test/suppliers/import/import.service.test.ts` first (no route/worker test exists for this module — service test only). Apply the same edits as Task 3 Step 1: thread `"owner@test.local"` through every `preview`/`getPreview`/`getStatus` call, add it as the 3rd arg to every `execute` call, and add the ownership-mismatch tests for `execute` and `getStatus`, importing `supplierImportQueue` from `"../../../modules/application/suppliers/import/queue/supplier-import.queue.js"` if not already imported.

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test src/test/suppliers/import/import.service.test.ts`
Expected: FAIL — same category as Task 3 Step 2.

- [ ] **Step 3: Implement schema, queue, service, controller, and worker changes**

In `src/modules/application/suppliers/import/import.schema.ts`, replace lines 115-122:

```ts
export const SupplierImportJobPayloadSchema = z.object({
    import_id: z.string().guid(),
    mode: z.enum(["skip", "update"]),
    actorEmail: z.string().email(),
});
export type SupplierImportJobPayloadDTO = z.infer<
    typeof SupplierImportJobPayloadSchema
>;
export type SupplierImportJobPayload = SupplierImportJobPayloadDTO;
```

Replace `src/modules/application/suppliers/import/queue/supplier-import.queue.ts` in full:

```ts
import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import type { SupplierImportJobPayload, ImportMode } from "../import.schema.js";

export const supplierImportQueue = new Queue<SupplierImportJobPayload>(
    QUEUES.SUPPLIER_IMPORT,
    {
        connection: bullConnection,
    },
);

export const enqueueSupplierImport = async (
    importId: string,
    mode: ImportMode,
    actorEmail: string,
): Promise<void> => {
    await supplierImportQueue.add(
        "supplier-import",
        { import_id: importId, mode, actorEmail },
        {
            jobId: importId,
            attempts: 3,
            backoff: { type: "exponential", delay: 5000 },
            removeOnComplete: { age: 3600, count: 100 },
            removeOnFail: false,
        },
    );
};
```

In `src/modules/application/suppliers/import/import.service.ts`:

`preview` (line 27 signature, line 242 save call):

```ts
export const preview = async (buffer: Buffer, ownerEmail: string): Promise<ResponseSupplierImportPreviewDTO> => {
```

```ts
await ImportCacheService.save(PREFIX, importId, result, ownerEmail, 300);
```

`getPreview` (lines 246-252):

```ts
export const getPreview = async (
    importId: string,
    requesterEmail: string,
): Promise<ResponseSupplierImportPreviewDTO> => {
    const cache =
        await ImportCacheService.get<ResponseSupplierImportPreviewDTO>(
            PREFIX,
            importId,
            requesterEmail,
        );
    if (!cache) {
        throw new NotFoundError(
            "Sesi import tidak ditemukan atau sudah kadaluwarsa",
        );
    }
    return cache;
};
```

`execute` (lines 254-281):

```ts
export const execute = async (
    importId: string,
    mode: ImportMode,
    actorEmail: string,
): Promise<ResponseEnqueueSupplierImportDTO> => {
    const lockKey = `${PREFIX}:lock:${importId}`;
    const locked = await redisClient.set(lockKey, "1", "EX", 1800, "NX");
    if (!locked) {
        throw new ConflictError("Proses import sedang berjalan");
    }

    try {
        const cache =
            await ImportCacheService.get<ResponseSupplierImportPreviewDTO>(
                PREFIX,
                importId,
                actorEmail,
            );
        if (!cache || cache.valid <= 0) {
            throw new BadRequestError(
                "Data preview tidak valid atau sudah kadaluwarsa",
            );
        }

        await enqueueSupplierImport(importId, mode, actorEmail);

        return {
            import_id: importId,
            jobId: importId,
            state: "queued",
        };
    } catch (err) {
        await redisClient.del(lockKey);
        throw err;
    }
};
```

`getStatus` (lines 283-303):

```ts
export const getStatus = async (
    importId: string,
    requesterEmail: string,
): Promise<ResponseSupplierImportStatusDTO> => {
    const job = await supplierImportQueue.getJob(importId);
    if (!job || job.data.actorEmail !== requesterEmail) {
        throw new NotFoundError("Job import tidak ditemukan");
    }

    const state = (await job.getState()) as ImportJobState;
    const progress = Number(job.progress ?? 0);
    const result = job.returnvalue;
    const failedReason = job.failedReason;
    const attemptsMade = job.attemptsMade;

    return {
        import_id: importId,
        state,
        progress,
        ...(result && { result }),
        ...(failedReason && { failedReason }),
        ...(attemptsMade !== undefined && { attemptsMade }),
    };
};
```

Replace `src/modules/application/suppliers/import/import.controller.ts` in full:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { GetUploadedFile } from "../../../../lib/get.file.js";
import * as importService from "./import.service.js";
import type {
    RequestSupplierImportDTO,
    ParamSupplierImportDTO,
} from "./import.schema.js";
import type { RequestUser } from "../../../../types/index.js";

export const previewHandler = async (c: Context) => {
    const buffer = await GetUploadedFile(c);
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.preview(buffer, actorEmail);
    return sendSuccess(c, data, 201);
};

export const getPreviewHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamSupplierImportDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.getPreview(import_id, actorEmail);
    return sendSuccess(c, data, 200);
};

export const executeHandler = async (c: Context) => {
    const { import_id, mode } = getValidated<RequestSupplierImportDTO>(
        c,
        "json",
    );
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.execute(
        import_id,
        mode ?? "update",
        actorEmail,
    );
    await logActivity(
        c,
        "CREATE",
        `Enqueued supplier import ${import_id} mode=${mode ?? "update"}`,
    );
    return sendSuccess(c, data, 202);
};

export const getStatusHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamSupplierImportDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.getStatus(import_id, actorEmail);
    return sendSuccess(c, data, 200);
};
```

In `src/modules/application/suppliers/import/queue/supplier-import.worker.ts`, update line 25 and the cache lookup at lines 29-34:

```ts
const { import_id, mode, actorEmail } = SupplierImportJobPayloadSchema.parse(
    job.data,
);
```

```ts
const cache = await ImportCacheService.get<{
    rows: SupplierImportPreviewRow[];
    total: number;
    valid: number;
    invalid: number;
}>(PREFIX, import_id, actorEmail);
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test src/test/suppliers/import/import.service.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/modules/application/suppliers/import/import.schema.ts src/modules/application/suppliers/import/queue/supplier-import.queue.ts src/modules/application/suppliers/import/import.service.ts src/modules/application/suppliers/import/import.controller.ts src/modules/application/suppliers/import/queue/supplier-import.worker.ts src/test/suppliers/import/import.service.test.ts
git commit -m "fix(supplier-import): bind import session ownership to the account that created the preview"
```

---

### Task 5: Suppliers/fragrance import pipeline ownership binding

**Depends on:** Task 4 (reuses `SupplierImportJobPayloadSchema` with the `actorEmail` field added there — do not start this task until Task 4's commit lands).

**Files:**

- Modify: `src/modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.queue.ts` (whole file, 25 lines)
- Modify: `src/modules/application/suppliers/fragrance/import/import.service.ts:30-306`
- Modify: `src/modules/application/suppliers/fragrance/import/import.controller.ts` (whole file, 32 lines)
- Modify: `src/modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.worker.ts:24-33`
- Test: `src/test/suppliers/fragrance/import/import.service.test.ts`

**Interfaces:**

- Consumes: `ImportCacheService.save`/`get` from Task 1; `SupplierImportJobPayloadSchema` (with `actorEmail`) from Task 4 via `suppliers/fragrance/import/import.schema.ts`'s existing re-export — no schema file edit needed in this task.
- Produces: `preview(buffer: Buffer, ownerEmail: string)`, `getPreview(importId: string, requesterEmail: string)`, `execute(importId: string, mode: ImportMode, actorEmail: string)` (new 3rd param), `getStatus(importId: string, requesterEmail: string)`.
- `enqueueSupplierFragranceImport` gains a required 3rd `actorEmail: string` param.

- [ ] **Step 1: Read the current fragrance test file and write the updated/new tests**

Read `src/test/suppliers/fragrance/import/import.service.test.ts` first. Apply the same edits as Task 4 Step 1: thread `"owner@test.local"` through every `preview`/`getPreview`/`getStatus` call, add it as the 3rd arg to every `execute` call, add the ownership-mismatch tests for `execute` and `getStatus`, importing `supplierFragranceImportQueue` from `"../../../../modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.queue.js"` if not already imported.

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test src/test/suppliers/fragrance/import/import.service.test.ts`
Expected: FAIL — same category as Task 4 Step 2.

- [ ] **Step 3: Implement queue, service, controller, and worker changes**

Replace `src/modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.queue.ts` in full:

```ts
import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import type { SupplierImportJobPayload, ImportMode } from "../import.schema.js";

export const supplierFragranceImportQueue = new Queue<SupplierImportJobPayload>(
    QUEUES.SUPPLIER_FRAGRANCE_IMPORT,
    { connection: bullConnection },
);

export const enqueueSupplierFragranceImport = async (
    importId: string,
    mode: ImportMode,
    actorEmail: string,
): Promise<void> => {
    await supplierFragranceImportQueue.add(
        "supplier-fragrance-import",
        { import_id: importId, mode, actorEmail },
        {
            jobId: importId,
            attempts: 3,
            backoff: { type: "exponential", delay: 5000 },
            removeOnComplete: { age: 3600, count: 100 },
            removeOnFail: false,
        },
    );
};
```

In `src/modules/application/suppliers/fragrance/import/import.service.ts`:

`preview` (line 30 signature, line 245 save call):

```ts
export const preview = async (buffer: Buffer, ownerEmail: string): Promise<ResponseSupplierImportPreviewDTO> => {
```

```ts
await ImportCacheService.save(PREFIX, importId, result, ownerEmail, 300);
```

`getPreview` (lines 249-255):

```ts
export const getPreview = async (
    importId: string,
    requesterEmail: string,
): Promise<ResponseSupplierImportPreviewDTO> => {
    const cache =
        await ImportCacheService.get<ResponseSupplierImportPreviewDTO>(
            PREFIX,
            importId,
            requesterEmail,
        );
    if (!cache) {
        throw new NotFoundError(
            "Sesi import tidak ditemukan atau sudah kadaluwarsa",
        );
    }
    return cache;
};
```

`execute` (lines 257-284):

```ts
export const execute = async (
    importId: string,
    mode: ImportMode,
    actorEmail: string,
): Promise<ResponseEnqueueSupplierImportDTO> => {
    const lockKey = `${PREFIX}:lock:${importId}`;
    const locked = await redisClient.set(lockKey, "1", "EX", 1800, "NX");
    if (!locked) {
        throw new ConflictError("Proses import sedang berjalan");
    }

    try {
        const cache =
            await ImportCacheService.get<ResponseSupplierImportPreviewDTO>(
                PREFIX,
                importId,
                actorEmail,
            );
        if (!cache || cache.valid <= 0) {
            throw new BadRequestError(
                "Data preview tidak valid atau sudah kadaluwarsa",
            );
        }

        await enqueueSupplierFragranceImport(importId, mode, actorEmail);

        return {
            import_id: importId,
            jobId: importId,
            state: "queued",
        };
    } catch (err) {
        await redisClient.del(lockKey);
        throw err;
    }
};
```

`getStatus` (lines 286-306):

```ts
export const getStatus = async (
    importId: string,
    requesterEmail: string,
): Promise<ResponseSupplierImportStatusDTO> => {
    const job = await supplierFragranceImportQueue.getJob(importId);
    if (!job || job.data.actorEmail !== requesterEmail) {
        throw new NotFoundError("Job import tidak ditemukan");
    }

    const state = (await job.getState()) as ImportJobState;
    const progress = Number(job.progress ?? 0);
    const result = job.returnvalue;
    const failedReason = job.failedReason;
    const attemptsMade = job.attemptsMade;

    return {
        import_id: importId,
        state,
        progress,
        ...(result && { result }),
        ...(failedReason && { failedReason }),
        ...(attemptsMade !== undefined && { attemptsMade }),
    };
};
```

Replace `src/modules/application/suppliers/fragrance/import/import.controller.ts` in full:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { GetUploadedFile } from "../../../../../lib/get.file.js";
import * as importService from "./import.service.js";
import type {
    RequestSupplierImportDTO,
    ParamSupplierImportDTO,
} from "./import.schema.js";
import type { RequestUser } from "../../../../../types/index.js";

export const previewHandler = async (c: Context) => {
    const buffer = await GetUploadedFile(c);
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.preview(buffer, actorEmail);
    return sendSuccess(c, data, 201);
};

export const getPreviewHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamSupplierImportDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.getPreview(import_id, actorEmail);
    return sendSuccess(c, data, 200);
};

export const executeHandler = async (c: Context) => {
    const { import_id, mode } = getValidated<RequestSupplierImportDTO>(
        c,
        "json",
    );
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.execute(
        import_id,
        mode ?? "update",
        actorEmail,
    );
    await logActivity(
        c,
        "CREATE",
        `Enqueued supplier fragrance import ${import_id} mode=${mode ?? "update"}`,
    );
    return sendSuccess(c, data, 202);
};

export const getStatusHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamSupplierImportDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.getStatus(import_id, actorEmail);
    return sendSuccess(c, data, 200);
};
```

In `src/modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.worker.ts`, update line 24 and the cache lookup at lines 28-33:

```ts
const { import_id, mode, actorEmail } = SupplierImportJobPayloadSchema.parse(
    job.data,
);
```

```ts
const cache = await ImportCacheService.get<{
    rows: SupplierImportPreviewRow[];
    total: number;
    valid: number;
    invalid: number;
}>(PREFIX, import_id, actorEmail);
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test src/test/suppliers/fragrance/import/import.service.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.queue.ts src/modules/application/suppliers/fragrance/import/import.service.ts src/modules/application/suppliers/fragrance/import/import.controller.ts src/modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.worker.ts src/test/suppliers/fragrance/import/import.service.test.ts
git commit -m "fix(supplier-fragrance-import): bind import session ownership to the account that created the preview"
```

---

### Task 6: Full-suite verification and conventions gate

**Files:** none (verification only)

**Interfaces:**

- Consumes: everything from Tasks 1-5.
- Produces: nothing — this task only confirms the branch is clean.

- [ ] **Step 1: Run the full test suite**

Run: `bun test`
Expected: PASS — all tests across the repo, including the 4 updated import service test files, the untouched route/worker tests, and Task 1's new `ImportCacheService` test.

- [ ] **Step 2: Run the conventions and architecture gates**

Run:

```bash
bun scripts/check-conventions.ts
NODE_ENV=test ARCH_ONLY=1 bun test --timeout 60000 src/test/arch/
```

Expected: `0 error, 0 warn` on conventions; all architecture tests pass (these are the same checks the pre-commit hook already runs — confirming here avoids a failed commit later).

- [ ] **Step 3: Manually confirm the cross-pipeline attack scenario is closed**

This is the scenario from the original audit — confirm it with a quick read-through, no new code:

1. `preview()` in any of the 4 services now requires `ownerEmail` and stores it via `ImportCacheService.save(..., ownerEmail, ...)`.
2. `getPreview`/`execute` pass the requester's email into `ImportCacheService.get(..., requesterEmail)`, which returns `null` on mismatch — same `NotFoundError` as a missing session.
3. `getStatus` compares `job.data.actorEmail` (now guaranteed present on all 4 job payloads) against the requester — same `NotFoundError` as a missing job.
4. A user who reads `import_id` out of an `activity_log:read`-gated log entry can no longer retrieve or execute that import — every read path is owner-checked.

No `- [ ]` here, this is a confirmation read, not a code step.
