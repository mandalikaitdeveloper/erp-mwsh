# Forecast Settings — Clear History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a permissioned, synchronous "clear history" action (full wipe or `olderThan` N days) to Forecast Settings' `ForecastConfigHistory` audit trail, mirroring `activity-log`'s clean pattern minus the BullMQ queue.

**Architecture:** New permission key `forecast:history-clear` + a discriminated-union request schema in `@erp/shared` (the fork point); a BE `deleteMany` service call reusing the existing `ResponseForecastCountSchema` response shape; a FE mutation hook + confirm dialog with a mode toggle, gated behind `<Can>` in `history-panel.tsx`.

**Tech Stack:** Hono + Prisma 7 (`apps/api`), TanStack Start + React 19 + TanStack Query (`apps/web`), Zod contracts in `@erp/shared`, `bun test` (BE) / Vitest + RTL (FE).

**Spec:** `docs/superpowers/specs/2026-08-05-forecast-settings-history-clear-design.md`

---

## Global Constraints

- **Contract-First Fork Point:** Task 1 (shared permission + schema, `packages/shared`) is the only real fork point. Once it's committed, **Task Group A (Backend, Tasks 2–5)** and **Task Group B (Frontend, Tasks 6–9)** are independent parallel tracks — Task Group B imports only from `@erp/shared`, never from `apps/api`, and must not be gated behind Task Group A's completion.
- **No new migration.** `ForecastConfigHistory.created_at` already has `@@index([created_at])` — the `olderThan` filter needs no schema change.
- **No new response schema.** Reuse `ResponseForecastCountSchema`/`DTO` (`{ count: number }`) from `packages/shared/src/forecast/forecast.schema.ts`, already used by `finalizeHandler`. Do not declare a new `ResponseForecastHistoryClearSchema`.
- Every task that mutates BE code inherits `docs/conventions/sop-design-rules.md`; every task that mutates FE code inherits `docs/conventions/frontend-sop-design-rules.md` (both already validated against this feature in the design spec's SOP Compliance tables).

---

### Task 1: Shared contract — permission key + clear-history request schema

**REQUIRED INVOKE SKILLS:** `/backend-schema-dto`, `/rbac-permissions`

**Files:**
- Modify: `packages/shared/src/rbac/permissions.ts`
- Modify: `packages/shared/src/rbac/permissions.test.ts`
- Modify: `packages/shared/src/forecast/settings/history.schema.ts`
- Modify: `packages/shared/src/forecast/settings/settings.schema.test.ts`

- [ ] **Step 1: Write the failing tests**

Add to `packages/shared/src/rbac/permissions.test.ts`, inside the existing `test("PERMISSIONS exposes every forecast permission leaf", ...)` block (after the `edarManage` line):

```ts
  expect(PERMISSIONS.forecast.historyClear).toBe("forecast:history-clear");
```

And inside the existing `test("forecast permission keys are registered", ...)` block, add `"forecast:history-clear"` to the array literal:

```ts
test("forecast permission keys are registered", () => {
  for (const key of [
    "forecast:read",
    "forecast:run",
    "forecast:adjust",
    "forecast:finalize",
    "forecast:settings",
    "forecast:acuan-manage",
    "forecast:edar-manage",
    "forecast:history-clear",
  ]) {
    expect(isValidPermissionKey(key)).toBe(true);
  }
});
```

Add to `packages/shared/src/forecast/settings/settings.schema.test.ts`: add `RequestForecastHistoryClearSchema` to the existing import block (after `RequestForecastGroupSchema`):

```ts
  RequestForecastHistoryClearSchema,
```

Then add a new test right after the existing `test("history query rejects ambiguous search and invalid date ordering", ...)` block (around line 220):

```ts
  test("history clear schema accepts olderThan/all and rejects invalid days", () => {
    expect(RequestForecastHistoryClearSchema.safeParse({ mode: "all" }).success).toBe(true);
    expect(RequestForecastHistoryClearSchema.safeParse({ mode: "olderThan", days: 30 }).success).toBe(true);
    expect(RequestForecastHistoryClearSchema.safeParse({ mode: "olderThan", days: 0 }).success).toBe(false);
    expect(RequestForecastHistoryClearSchema.safeParse({ mode: "olderThan", days: -5 }).success).toBe(false);
    expect(RequestForecastHistoryClearSchema.safeParse({ mode: "olderThan", days: 1.5 }).success).toBe(false);
    expect(RequestForecastHistoryClearSchema.safeParse({ mode: "olderThan" }).success).toBe(false);
    expect(RequestForecastHistoryClearSchema.safeParse({ mode: "unknown" }).success).toBe(false);
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd packages/shared && bun test src/rbac/permissions.test.ts src/forecast/settings/settings.schema.test.ts`
Expected: FAIL — `PERMISSIONS.forecast.historyClear` is `undefined`, `RequestForecastHistoryClearSchema` is not exported.

- [ ] **Step 3: Add the permission key**

In `packages/shared/src/rbac/permissions.ts`, inside `CATALOG.forecast` (after `edarManage`):

```ts
    edarManage: { key: "forecast:edar-manage", description: "Kelola persentase EDAR forecast" },
    historyClear: { key: "forecast:history-clear", description: "Bersihkan riwayat konfigurasi forecast" },
```

- [ ] **Step 4: Add the request schema**

In `packages/shared/src/forecast/settings/history.schema.ts`, append at the end of the file (after `QueryForecastHistoryDTO`):

```ts

export const RequestForecastHistoryClearSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("olderThan"), days: z.number().int().min(1, "days minimal 1") }),
  z.object({ mode: z.literal("all") }),
]);
export type RequestForecastHistoryClearDTO = z.input<typeof RequestForecastHistoryClearSchema>;
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd packages/shared && bun test src/rbac/permissions.test.ts src/forecast/settings/settings.schema.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add packages/shared/src/rbac/permissions.ts packages/shared/src/rbac/permissions.test.ts packages/shared/src/forecast/settings/history.schema.ts packages/shared/src/forecast/settings/settings.schema.test.ts
git commit -m "feat(shared): add forecast:history-clear permission and request schema"
```

---

## Task Group A: Backend (parallel to Task Group B after Task 1)

### Task 2: Backend service — `clearHistory`

**REQUIRED INVOKE SKILLS:** `/backend-service`, `/backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/forecast/settings/settings.service.ts`
- Test: `apps/api/src/test/forecast/settings/settings.service.test.ts`

- [ ] **Step 1: Write the failing test**

Add to `apps/api/src/test/forecast/settings/settings.service.test.ts`: add `clearHistory` to the existing import block (after `updatePercentages`):

```ts
    updatePercentages,
    clearHistory,
} from "../../../modules/application/forecast/settings/settings.service.js";
```

Then append a new `describe` block at the end of the file (after the closing `});` of `describe("forecast settings percentages and history", ...)`):

```ts

describe("forecast settings clearHistory", () => {
    test("olderThan deletes only rows past the cutoff and returns the deleted count", async () => {
        const now = new Date();
        const old = new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000);
        const recent = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
        await prisma.forecastConfigHistory.createMany({
            data: [
                { entity_type: "SETTINGS", action: "UPDATE", actor_email: ACTOR, created_at: old },
                { entity_type: "SETTINGS", action: "UPDATE", actor_email: ACTOR, created_at: old },
                { entity_type: "SETTINGS", action: "UPDATE", actor_email: ACTOR, created_at: recent },
            ],
        });

        const result = await clearHistory({ mode: "olderThan", days: 30 });
        expect(result.count).toBe(2);
        expect(await prisma.forecastConfigHistory.count({ where: { actor_email: ACTOR } })).toBe(1);
    });

    test("all deletes every row and returns the deleted count", async () => {
        await prisma.forecastConfigHistory.createMany({
            data: [
                { entity_type: "GROUP", action: "CREATE", actor_email: ACTOR },
                { entity_type: "PERCENTAGE", action: "UPDATE", actor_email: ACTOR },
            ],
        });

        const result = await clearHistory({ mode: "all" });
        expect(result.count).toBeGreaterThanOrEqual(2);
        expect(await prisma.forecastConfigHistory.count()).toBe(0);
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/api && bun test src/test/forecast/settings/settings.service.test.ts -t "clearHistory"`
Expected: FAIL with `clearHistory is not a function` / `is not defined`.

- [ ] **Step 3: Write the implementation**

In `apps/api/src/modules/application/forecast/settings/settings.service.ts`, add `ResponseForecastCountDTO` and `RequestForecastHistoryClearDTO` to the imports (top of file). First, add a new type-only import line right after the existing `import type { FGStatus } from "@prisma/client";` (line 23):

```ts
import type { FGStatus } from "@prisma/client";
import type { ResponseForecastCountDTO } from "../forecast.schema.js";
```

Then add `RequestForecastHistoryClearDTO` to the existing `from "./settings.schema.js"` type-import block (the one starting at line 2, containing `QueryForecastHistoryDTO` etc.) — insert it alphabetically:

```ts
    RequestForecastBootstrapDTO,
    RequestForecastGroupDTO,
    RequestForecastHistoryClearDTO,
    RequestForecastPercentageDTO,
```

Append the function at the end of the file (after the closing `}` of `listHistory`):

```ts

export async function clearHistory(
    input: RequestForecastHistoryClearDTO,
): Promise<ResponseForecastCountDTO> {
    const where: Prisma.ForecastConfigHistoryWhereInput =
        input.mode === "olderThan"
            ? { created_at: { lt: new Date(Date.now() - input.days * 24 * 60 * 60 * 1000) } }
            : {};
    // Bulk delete; deleteMany never raises P2025/P2002 → no try/catch (R007 N/A).
    const { count } = await prisma.forecastConfigHistory.deleteMany({ where });
    return { count };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/api && bun test src/test/forecast/settings/settings.service.test.ts -t "clearHistory"`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/forecast/settings/settings.service.ts apps/api/src/test/forecast/settings/settings.service.test.ts
git commit -m "feat(forecast): add settings.service.clearHistory"
```

---

### Task 3: Backend controller — `clearHistoryHandler`

**REQUIRED INVOKE SKILLS:** `/backend-controller-routes`

**Files:**
- Modify: `apps/api/src/modules/application/forecast/settings/settings.controller.ts`

No dedicated controller unit test exists for this module (matches the existing pattern — `settings.controller.ts` has no `.test.ts` counterpart; every handler is covered by the route integration suite in Task 5).

- [ ] **Step 1: Add the DTO import**

In `apps/api/src/modules/application/forecast/settings/settings.controller.ts`, add `RequestForecastHistoryClearDTO` to the existing type-import block (the one starting at line 11, containing `QueryForecastHistoryDTO`):

```ts
import type {
    QueryForecastFgOptionDTO,
    QueryForecastHistoryDTO,
    QueryForecastPercentageDTO,
    RequestForecastBootstrapCandidateDTO,
    RequestForecastBootstrapDTO,
    RequestForecastHistoryClearDTO,
    RequestForecastPercentageDTO,
    RequestForecastSettingDTO,
} from "./settings.schema.js";
```

- [ ] **Step 2: Add the handler**

Append after `listHistoryHandler` (end of file):

```ts

export const clearHistoryHandler = async (c: Context) => {
    const body = getValidated<RequestForecastHistoryClearDTO>(c, "json");
    const result = await settingsService.clearHistory(body);
    await logActivity(c, "DELETE", `Cleared ${result.count} forecast config history record(s)`);
    return sendSuccess(c, result, 200);
};
```

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/modules/application/forecast/settings/settings.controller.ts
git commit -m "feat(forecast): add clearHistoryHandler"
```

---

### Task 4: Backend route — `POST /history/clear`

**REQUIRED INVOKE SKILLS:** `/backend-controller-routes`, `/rbac-permissions`

**Files:**
- Modify: `apps/api/src/modules/application/forecast/settings/settings.route.ts`

- [ ] **Step 1: Add the schema and handler imports**

In `apps/api/src/modules/application/forecast/settings/settings.route.ts`, add `RequestForecastHistoryClearSchema` to the existing schema import block (after `RequestForecastGroupSchema`):

```ts
    RequestForecastBootstrapCandidateSchema,
    RequestForecastBootstrapSchema,
    RequestForecastGroupSchema,
    RequestForecastHistoryClearSchema,
    RequestForecastPercentageSchema,
```

Add `clearHistoryHandler` to the existing handler import block (alphabetically first, before `confirmBootstrapHandler`):

```ts
import {
    clearHistoryHandler,
    confirmBootstrapHandler,
    createGroupHandler,
```

- [ ] **Step 2: Register the route**

After the existing `GET /history` registration (after the closing `);` that ends at line 118), add:

```ts
settingsRoute.post(
    "/history/clear",
    requirePerm("forecast:history-clear"),
    validate("json", RequestForecastHistoryClearSchema),
    clearHistoryHandler,
);
```

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/modules/application/forecast/settings/settings.route.ts
git commit -m "feat(forecast): register POST /forecast/settings/history/clear"
```

---

### Task 5: Backend integration tests — auth matrix + happy path

**REQUIRED INVOKE SKILLS:** `/backend-testing`, `/rbac-permissions`

**Files:**
- Modify: `apps/api/src/test/forecast/settings/settings.routes.test.ts`

- [ ] **Step 1: Add a token for the new permission**

In `apps/api/src/test/forecast/settings/settings.routes.test.ts`, add `historyClearToken` to the `let` declarations (after `allToken`):

```ts
let allToken: string;
let historyClearToken: string;
```

Add it to the `beforeAll` mint call — extend the destructured array and the `Promise.all` array (after the `allToken` mint):

```ts
    [systemToken, noPermToken, readToken, settingsToken, acuanToken, edarToken, acuanEdarToken, settingsAcuanToken, allToken, historyClearToken] = await Promise.all([
        mint([], true, true),
        mint([]),
        mint(["forecast:read"]),
        mint(["forecast:read", "forecast:settings"]),
        mint(["forecast:read", "forecast:acuan-manage"]),
        mint(["forecast:read", "forecast:edar-manage"]),
        mint(["forecast:read", "forecast:acuan-manage", "forecast:edar-manage"]),
        mint(["forecast:read", "forecast:settings", "forecast:acuan-manage"]),
        mint(["forecast:read", "forecast:settings", "forecast:acuan-manage", "forecast:edar-manage"]),
        mint(["forecast:read", "forecast:history-clear"]),
    ]);
```

- [ ] **Step 2: Add the auth-matrix entry (covers 401 + 403 automatically)**

Add to the `endpointCases` array (after the `"history"` entry, before the closing `] as const;`):

```ts
    { name: "history clear", path: `${BASE}/history/clear`, method: "POST", denied: () => readToken, body: { mode: "all" } },
] as const;
```

- [ ] **Step 3: Write the failing happy-path test**

Append a new test inside the existing `describe("forecast settings options, bootstrap, percentages, and history routes", ...)` block (after the last test, `"representative settings mutations preserve Forecast result rows exactly"`):

```ts

    test("clears history: olderThan removes stale rows, all removes the rest, both return the deleted count", async () => {
        const now = new Date();
        const old = new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000);
        const recent = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
        await prisma.forecastConfigHistory.createMany({
            data: [
                { entity_type: "SETTINGS", action: "UPDATE", actor_email: ACTOR, created_at: old },
                { entity_type: "SETTINGS", action: "UPDATE", actor_email: ACTOR, created_at: old },
                { entity_type: "SETTINGS", action: "UPDATE", actor_email: ACTOR, created_at: recent },
            ],
        });

        const olderThanResponse = await app.request(`${BASE}/history/clear`, {
            method: "POST",
            headers: json(historyClearToken),
            body: JSON.stringify({ mode: "olderThan", days: 30 }),
        });
        expect(olderThanResponse.status).toBe(200);
        expect((await olderThanResponse.json()).data.count).toBe(2);
        expect(await prisma.forecastConfigHistory.count({ where: { actor_email: ACTOR } })).toBe(1);
        expect((await latestActivity("DELETE"))?.description).toContain("Cleared 2 forecast config history");

        const allResponse = await app.request(`${BASE}/history/clear`, {
            method: "POST",
            headers: json(historyClearToken),
            body: JSON.stringify({ mode: "all" }),
        });
        expect(allResponse.status).toBe(200);
        expect((await allResponse.json()).data.count).toBeGreaterThanOrEqual(1);
        expect(await prisma.forecastConfigHistory.count()).toBe(0);
    });

    test("history clear validates the request body", async () => {
        const invalidDays = await app.request(`${BASE}/history/clear`, {
            method: "POST",
            headers: json(historyClearToken),
            body: JSON.stringify({ mode: "olderThan", days: 0 }),
        });
        expect(invalidDays.status).toBe(422);

        const unknownMode = await app.request(`${BASE}/history/clear`, {
            method: "POST",
            headers: json(historyClearToken),
            body: JSON.stringify({ mode: "someday" }),
        });
        expect(unknownMode.status).toBe(422);
    });
```

- [ ] **Step 4: Run tests to verify pass (route already registered in Task 4)**

Run: `cd apps/api && bun test src/test/forecast/settings/settings.routes.test.ts -t "history clear"`
Expected: PASS — 401/403 from the `endpointCases` loop, plus the two new tests. If any FAIL, re-check Task 4's route registration and Task 3's handler.

- [ ] **Step 5: Run the full settings route + service suites**

Run: `cd apps/api && bun test src/test/forecast/settings/`
Expected: PASS, no regressions in unrelated tests.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/test/forecast/settings/settings.routes.test.ts
git commit -m "test(forecast): cover POST /forecast/settings/history/clear auth and behavior"
```

---

## Task Group B: Frontend (parallel to Task Group A after Task 1)

### Task 6: Frontend service — `clearHistory`

**REQUIRED INVOKE SKILLS:** `/frontend-service`, `/frontend-testing`

**Files:**
- Modify: `apps/web/src/features/forecast/settings/settings.service.ts`
- Test: `apps/web/src/test/forecast/settings/settings.service.test.ts`

- [ ] **Step 1: Write the failing test**

Append to `apps/web/src/test/forecast/settings/settings.service.test.ts` (end of file, after the `describe("settingsService.getPercentages"...)`/`updatePercentages`/`listHistory` blocks):

```ts

describe("settingsService.clearHistory", () => {
    it("POSTs to /forecast/settings/history/clear with the mode payload", async () => {
        apiFetchMock.mockResolvedValueOnce({ count: 3 } as never);
        const result = await settingsService.clearHistory({ mode: "olderThan", days: 30 });
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/settings/history/clear", {
            method: "POST",
            json: { mode: "olderThan", days: 30 },
        });
        expect(result.count).toBe(3);
    });

    it("rejects a malformed count response", async () => {
        apiFetchMock.mockResolvedValueOnce({ count: "3" } as never);
        await expect(settingsService.clearHistory({ mode: "all" })).rejects.toThrow();
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && bunx vitest run src/test/forecast/settings/settings.service.test.ts -t clearHistory`
Expected: FAIL — `settingsService.clearHistory is not a function`.

- [ ] **Step 3: Write the implementation**

In `apps/web/src/features/forecast/settings/settings.service.ts`, add `RequestForecastHistoryClearDTO` to the existing type-import block from `history.schema` (around line 46):

```ts
import type {
    QueryForecastHistoryDTO,
    RequestForecastHistoryClearDTO,
    ResponseForecastHistoryDTO,
} from "@erp/shared/forecast/settings/history.schema";
```

Add a new import for the shared count schema (after the `history.schema` imports):

```ts
import {
    ResponseForecastCountSchema,
    type ResponseForecastCountDTO,
} from "@erp/shared/forecast/forecast.schema";
```

Append the function at the end of the file (after `listHistory`):

```ts

export const clearHistory = async (
    body: RequestForecastHistoryClearDTO,
): Promise<ResponseForecastCountDTO> =>
    ResponseForecastCountSchema.parse(
        await apiFetch<ResponseForecastCountDTO>(`${BASE}/history/clear`, { method: "POST", json: body }),
    );
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && bunx vitest run src/test/forecast/settings/settings.service.test.ts -t clearHistory`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/forecast/settings/settings.service.ts apps/web/src/test/forecast/settings/settings.service.test.ts
git commit -m "feat(forecast): add FE settingsService.clearHistory"
```

---

### Task 7: Frontend hook — `useActionClearHistory`

**REQUIRED INVOKE SKILLS:** `/frontend-query-hooks`, `/frontend-testing`

**Files:**
- Modify: `apps/web/src/features/forecast/settings/use.settings.ts`
- Test: `apps/web/src/test/forecast/settings/use.settings.test.tsx`

- [ ] **Step 1: Write the failing test**

In `apps/web/src/test/forecast/settings/use.settings.test.tsx`, add a mock function (after `const confirmBootstrapMock = vi.fn();`):

```ts
const clearHistoryMock = vi.fn();
```

Add it to the `vi.mock("@/features/forecast/settings/settings.service", ...)` factory (after `confirmBootstrap`):

```ts
    confirmBootstrap: (...a: unknown[]) => confirmBootstrapMock(...a),
    clearHistory: (...a: unknown[]) => clearHistoryMock(...a),
```

Add `useActionClearHistory` to the hooks import (after `useActionSettingsBootstrap`):

```ts
import {
    useFormSettingsGlobal,
    useFormSettingsGroup,
    useFormSettingsPercentages,
    useActionSettingsBootstrap,
    useActionClearHistory,
    useGlobalSettings,
    useGroups,
    useGroup,
    useGroupsQuery,
} from "@/features/forecast/settings/use.settings";
```

Append a new `describe` block after `describe("useActionSettingsBootstrap", ...)` (before `describe("useGlobalSettings / useGroups / useGroup query key scoping", ...)`):

```ts

describe("useActionClearHistory", () => {
    it("invalidates the history key on success", async () => {
        clearHistoryMock.mockResolvedValueOnce({ count: 2 });
        const { qc, wrapper } = makeWrapper();
        qc.setQueryData(settingsKeys.history({ page: 1, take: 25 }), { items: [], total: 0, page: 1, take: 25, query: {} });
        const { result } = renderHook(() => useActionClearHistory(), { wrapper });
        act(() => {
            result.current.mutate({ mode: "all" });
        });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(clearHistoryMock).toHaveBeenCalledWith({ mode: "all" });
        expect(qc.getQueryState(settingsKeys.history({ page: 1, take: 25 }))?.isInvalidated).toBe(true);
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && bunx vitest run src/test/forecast/settings/use.settings.test.tsx -t useActionClearHistory`
Expected: FAIL — `useActionClearHistory` is not exported.

- [ ] **Step 3: Write the implementation**

In `apps/web/src/features/forecast/settings/use.settings.ts`, add `RequestForecastHistoryClearDTO` to the existing `history.schema` type import (line 20-22):

```ts
import {
    QueryForecastHistorySchema,
    type QueryForecastHistoryDTO,
    type RequestForecastHistoryClearDTO,
} from "@erp/shared/forecast/settings/history.schema";
```

Add a new type-only import for the count DTO (after the `bootstrap.schema` import block):

```ts
import type { ResponseForecastCountDTO } from "@erp/shared/forecast/forecast.schema";
```

Insert the new hook after `useActionSettingsBootstrap`'s closing `}` (before the `/* ─── TABLE STATE: GROUPS ───` section header):

```ts

/* ─── ACTION: CLEAR HISTORY ─────────────────────────────────────────────────── */

export function useActionClearHistory() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    return useMutation<ResponseForecastCountDTO, ApiClientError, RequestForecastHistoryClearDTO>({
        mutationFn: (body) => settingsService.clearHistory(body),
        onSuccess: (result) => {
            setNotif({ title: "Riwayat Konfigurasi", message: `${result.count} riwayat berhasil dihapus` });
            qc.invalidateQueries({ queryKey: [...settingsKeys.all, "history"], type: "all" });
        },
        onError: (err) => setError({ message: err.message || "Gagal menghapus riwayat konfigurasi" }),
    });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && bunx vitest run src/test/forecast/settings/use.settings.test.tsx`
Expected: PASS — full file, no regressions.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/forecast/settings/use.settings.ts apps/web/src/test/forecast/settings/use.settings.test.tsx
git commit -m "feat(forecast): add useActionClearHistory mutation hook"
```

---

### Task 8: Frontend component — `ClearHistoryDialog`

**REQUIRED INVOKE SKILLS:** `/frontend-ui-design`, `/frontend-testing`

**Files:**
- Create: `apps/web/src/features/forecast/settings/components/clear-history-dialog.tsx`
- Test: `apps/web/src/test/forecast/settings/components/clear-history-dialog.test.tsx`

- [ ] **Step 1: Write the failing test**

Create `apps/web/src/test/forecast/settings/components/clear-history-dialog.test.tsx`:

```tsx
/** @vitest-environment jsdom */
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, test, vi, beforeEach } from "vitest";

const mutationState = vi.hoisted((): {
    mutate: ReturnType<typeof vi.fn>;
    isPending: boolean;
} => ({
    mutate: vi.fn(),
    isPending: false,
}));

vi.mock("@/features/forecast/settings/use.settings", () => ({
    useActionClearHistory: () => mutationState,
}));

import { ClearHistoryDialog } from "@/features/forecast/settings/components/clear-history-dialog";

describe("ClearHistoryDialog", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mutationState.isPending = false;
    });

    test("defaults to olderThan mode with a visible days input", () => {
        render(<ClearHistoryDialog open onOpenChange={vi.fn()} />);
        expect(screen.getByLabelText("Jumlah Hari")).toBeTruthy();
    });

    test("submitting olderThan mode calls mutate with mode/days", () => {
        render(<ClearHistoryDialog open onOpenChange={vi.fn()} />);
        fireEvent.change(screen.getByLabelText("Jumlah Hari"), { target: { value: "45" } });
        fireEvent.click(screen.getByRole("button", { name: /hapus riwayat/i }));
        expect(mutationState.mutate).toHaveBeenCalledWith(
            { mode: "olderThan", days: 45 },
            expect.objectContaining({ onSuccess: expect.any(Function) }),
        );
    });

    test("switching to 'Semua Riwayat' hides the days input and submits mode: all", () => {
        render(<ClearHistoryDialog open onOpenChange={vi.fn()} />);
        fireEvent.click(screen.getByRole("button", { name: "Semua Riwayat" }));
        expect(screen.queryByLabelText("Jumlah Hari")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: /hapus riwayat/i }));
        expect(mutationState.mutate).toHaveBeenCalledWith(
            { mode: "all" },
            expect.objectContaining({ onSuccess: expect.any(Function) }),
        );
    });

    test("disables the confirm button for an invalid day count", () => {
        render(<ClearHistoryDialog open onOpenChange={vi.fn()} />);
        fireEvent.change(screen.getByLabelText("Jumlah Hari"), { target: { value: "0" } });
        expect(screen.getByRole("button", { name: /hapus riwayat/i })).toBeDisabled();
    });

    test("cancel calls onOpenChange(false) without mutating", () => {
        const onOpenChange = vi.fn();
        render(<ClearHistoryDialog open onOpenChange={onOpenChange} />);
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(onOpenChange).toHaveBeenCalledWith(false);
        expect(mutationState.mutate).not.toHaveBeenCalled();
    });

    test("disables the confirm button while pending", () => {
        mutationState.isPending = true;
        render(<ClearHistoryDialog open onOpenChange={vi.fn()} />);
        expect(screen.getByRole("button", { name: /menghapus/i })).toBeDisabled();
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && bunx vitest run src/test/forecast/settings/components/clear-history-dialog.test.tsx`
Expected: FAIL — module `clear-history-dialog` does not exist.

- [ ] **Step 3: Write the implementation**

Create `apps/web/src/features/forecast/settings/components/clear-history-dialog.tsx`:

```tsx
import { useState } from "react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useActionClearHistory } from "@/features/forecast/settings/use.settings";

type ClearHistoryMode = "all" | "olderThan";

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
};

export function ClearHistoryDialog({ open, onOpenChange }: Props) {
    const [mode, setMode] = useState<ClearHistoryMode>("olderThan");
    const [days, setDays] = useState(90);
    const clearHistory = useActionClearHistory();

    const invalidDays = mode === "olderThan" && (!Number.isInteger(days) || days < 1);

    const onConfirm = () => {
        const body = mode === "all" ? { mode: "all" as const } : { mode: "olderThan" as const, days };
        clearHistory.mutate(body, { onSuccess: () => onOpenChange(false) });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-sm">
                <DialogHeader>
                    <DialogTitle className="text-base font-bold text-foreground">
                        Bersihkan Riwayat Konfigurasi
                    </DialogTitle>
                </DialogHeader>
                <div className="space-y-4 text-sm text-muted-foreground">
                    <p>
                        Tindakan ini menghapus riwayat audit konfigurasi forecast secara
                        permanen dan tidak bisa dibatalkan.
                    </p>
                    <div className="flex gap-2">
                        <Button
                            type="button"
                            size="sm"
                            variant={mode === "olderThan" ? "default" : "outline"}
                            className="flex-1 font-bold"
                            onClick={() => setMode("olderThan")}
                        >
                            Lebih Tua Dari
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            variant={mode === "all" ? "default" : "outline"}
                            className="flex-1 font-bold"
                            onClick={() => setMode("all")}
                        >
                            Semua Riwayat
                        </Button>
                    </div>
                    {mode === "olderThan" && (
                        <div className="space-y-1.5">
                            <label
                                htmlFor="clear-history-days"
                                className="block text-[10px] font-extrabold uppercase text-muted-foreground"
                            >
                                Jumlah Hari
                            </label>
                            <Input
                                id="clear-history-days"
                                type="number"
                                min={1}
                                value={days}
                                onChange={(e) => setDays(Number(e.target.value))}
                                className="h-9 text-sm"
                            />
                        </div>
                    )}
                </div>
                <div className="flex gap-2 pt-2">
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="w-1/3 font-bold text-muted-foreground"
                        onClick={() => onOpenChange(false)}
                    >
                        Batal
                    </Button>
                    <Button
                        onClick={onConfirm}
                        disabled={clearHistory.isPending || invalidDays}
                        variant="destructive"
                        size="sm"
                        className="w-2/3 font-bold"
                    >
                        {clearHistory.isPending ? "Menghapus..." : "Hapus Riwayat"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
```

Note: `<label htmlFor="clear-history-days">` + `<Input id="clear-history-days">` gives `getByLabelText("Jumlah Hari")` a match — RTL resolves label association via the `for`/`id` pair, not an explicit `aria-label`.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && bunx vitest run src/test/forecast/settings/components/clear-history-dialog.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/forecast/settings/components/clear-history-dialog.tsx apps/web/src/test/forecast/settings/components/clear-history-dialog.test.tsx
git commit -m "feat(forecast): add ClearHistoryDialog component"
```

---

### Task 9: Wire the trigger into `HistoryPanel`

**REQUIRED INVOKE SKILLS:** `/frontend-ui-design`, `/rbac-permissions`, `/frontend-testing`

**Files:**
- Modify: `apps/web/src/features/forecast/settings/components/history-panel.tsx`
- Test: `apps/web/src/test/forecast/settings/components/history-panel.test.tsx`

- [ ] **Step 1: Write the failing tests**

In `apps/web/src/test/forecast/settings/components/history-panel.test.tsx`, add the permission-hook mock and the dialog stub mock at the top of the file (after the existing `vi.mock("@/features/forecast/settings/use.settings", ...)` block):

```ts
const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (perm: string) => permissionState.permissions.has(perm),
        hasAny: (perms: string[]) => perms.some((p) => permissionState.permissions.has(p)),
        hasAll: (perms: string[]) => perms.every((p) => permissionState.permissions.has(p)),
    }),
}));

vi.mock("@/features/forecast/settings/components/clear-history-dialog", () => ({
    ClearHistoryDialog: ({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) =>
        open ? (
            <div data-testid="clear-history-dialog">
                <button onClick={() => onOpenChange(false)}>close-dialog</button>
            </div>
        ) : null,
}));
```

Update the existing `beforeEach` to reset the permission set:

```ts
    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set();
        historyQueryMock.value = queryResult(fixtures);
        tableStateMock.value = {
            ...tableStateMock.value,
            hasFilters: false,
            actor: "",
        };
    });
```

Add new tests inside the `describe("HistoryPanel", ...)` block (after the last existing test, `"error state does not expose a retry action"`):

```ts

    test("hides the Clear History trigger without the permission", () => {
        render(<HistoryPanel />);
        expect(screen.queryByRole("button", { name: /bersihkan riwayat/i })).toBeNull();
    });

    test("shows the Clear History trigger with forecast:history-clear and opens the dialog", () => {
        permissionState.permissions.add("forecast:history-clear");
        render(<HistoryPanel />);
        const trigger = screen.getByRole("button", { name: /bersihkan riwayat/i });
        fireEvent.click(trigger);
        expect(screen.getByTestId("clear-history-dialog")).toBeTruthy();
    });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/web && bunx vitest run src/test/forecast/settings/components/history-panel.test.tsx -t "Clear History"`
Expected: FAIL — no button named "Bersihkan Riwayat" exists yet.

- [ ] **Step 3: Write the implementation**

In `apps/web/src/features/forecast/settings/components/history-panel.tsx`:

Add `useState` to the React import (line 1):

```ts
import { useState, type ReactNode } from "react";
```

Add `Trash2` to the lucide-react import (line 2):

```ts
import { ChevronDown, FilterX, History, Search, Trash2 } from "lucide-react";
```

Add these three new imports (after the existing `PanelError, PanelLoading` import):

```ts
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { ClearHistoryDialog } from "./clear-history-dialog";
```

Inside `export function HistoryPanel() {`, add local state right after the existing `const [expandedId, setExpandedId] = useState<number | null>(null);`:

```ts
    const [clearOpen, setClearOpen] = useState(false);
```

Replace the `<CardHeader>` block:

```tsx
      <CardHeader className="flex flex-row items-center gap-3 p-6">
        <div className="rounded-md bg-primary/10 p-2.5">
          <History className="size-5 text-primary" />
        </div>
        <div>
          <div className="text-base font-bold text-foreground">
            Audit History
          </div>
          <p className="text-[11px] text-muted-foreground">
            Riwayat perubahan pengaturan, grup, growth, dan bootstrap.
          </p>
        </div>
      </CardHeader>
```

with:

```tsx
      <CardHeader className="flex flex-row items-center gap-3 p-6">
        <div className="rounded-md bg-primary/10 p-2.5">
          <History className="size-5 text-primary" />
        </div>
        <div>
          <div className="text-base font-bold text-foreground">
            Audit History
          </div>
          <p className="text-[11px] text-muted-foreground">
            Riwayat perubahan pengaturan, grup, growth, dan bootstrap.
          </p>
        </div>
        <Can perm={PERMISSIONS.forecast.historyClear}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ml-auto shrink-0 border-destructive/30 text-destructive hover:bg-destructive/10"
            onClick={() => setClearOpen(true)}
          >
            <Trash2 className="mr-1.5 size-3.5" />
            Bersihkan Riwayat
          </Button>
        </Can>
      </CardHeader>
```

Add `<ClearHistoryDialog open={clearOpen} onOpenChange={setClearOpen} />` right before the closing `</Card>` at the end of the component's returned JSX.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/web && bunx vitest run src/test/forecast/settings/components/history-panel.test.tsx`
Expected: PASS — full file, no regressions in the pre-existing tests.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/forecast/settings/components/history-panel.tsx apps/web/src/test/forecast/settings/components/history-panel.test.tsx
git commit -m "feat(forecast): wire Clear History trigger into HistoryPanel"
```

---

## Task 10: Full verification

**REQUIRED INVOKE SKILLS:** `/verification-before-completion`

**Files:** none (verification only)

- [ ] **Step 1: Run the full backend suite**

Run: `cd apps/api && bun test`
Expected: PASS, no regressions outside the new/modified files.

- [ ] **Step 2: Run the full shared package suite**

Run: `cd packages/shared && bun test`
Expected: PASS.

- [ ] **Step 3: Run the full frontend suite**

Run: `cd apps/web && bunx vitest run`
Expected: PASS.

- [ ] **Step 4: Typecheck both apps**

Run: `cd apps/api && bunx tsc --noEmit && cd ../web && bunx tsc --noEmit`
Expected: No errors.

- [ ] **Step 5: Record verification results**

Note the pass counts for backend/shared/frontend suites and typecheck status (mirrors the "Verification captured on ..." convention used in prior specs, e.g. `docs/superpowers/specs/2026-07-30-forecast-run-async-design.md`) — do not claim the feature complete without this evidence.

---

## Task 11: Code review gate

**REQUIRED INVOKE SKILLS:** `/backend-code-review`, `/frontend-code-review`

**Files:** none (review only)

- [ ] **Step 1:** Run `backend-code-review` against Tasks 1–5's diff (permission, schema, service, controller, route, tests).
- [ ] **Step 2:** Run `frontend-code-review` against Tasks 1, 6–9's diff (service, hook, dialog, panel wiring, tests).
- [ ] **Step 3:** Address findings, re-run affected tests, commit fixes.
- [ ] **Step 4:** Proceed to `finishing-a-development-branch` once both reviews are clean.
