# Forecast Settings — FG Forecast Active + AUTO MAE/MAPE Metric + Threshold Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add three persisted-only fields to the shared `ForecastSetting` singleton — `fg_forecast_active` (boolean), `auto_selection_metric` (enum `MAE`/`MAPE`), and `auto_mape_threshold` (nullable %) — with form UI and audit-diff display, no enforcement logic.

**Architecture:** Extend the existing Request/Response Zod pair in `@erp/shared` (plus a new enum in `@erp/shared`'s `enums.ts`), extend the existing `settingResponse`/`updateGlobalSettings` service functions (same transaction, same snapshot diff), extend the existing `GlobalSettingsPanel` form and `SnapshotDiff` renderer. No new files, no new endpoints, no new hooks.

**Tech Stack:** Bun, Hono, Prisma 7 + `@prisma/adapter-pg`, Zod, TanStack Start/Query, React Hook Form, `bun test` (BE) / Vitest + RTL (FE).

**Spec:** `docs/superpowers/specs/2026-08-06-forecast-settings-fg-active-mape-design.md`

---

## Global Constraints

- **Fork point:** Task 2 (shared contract commit) is the fork point. Task 1 (DB
  migration) is BE-only and has no FE dependency. **Task 4, 5, 6 (FE track) only
  depend on Task 2** — do not gate them behind Task 1 or Task 3.
- **Task 3 (BE service) depends on BOTH Task 1 (migration — Prisma Client types
  must include the new columns/enum) and Task 2 (shared DTO types).**
- All three new fields are Zod `.default()` on the **Request** schema only
  (not Response, not the history snapshot schema) — this keeps ~8 pre-existing
  test call sites that construct a `RequestForecastSettingDTO` literal without
  these fields compiling and passing unchanged. Verified file-by-file in this
  plan; do not "helpfully" add defaults elsewhere or remove them from Request
  — both changes reintroduce breakage this plan specifically avoided.
- **MAE stays exactly as-is everywhere it's used today** (`resolveMae`,
  `safetyStockQty`, `safetyStockRatio`, `resolveFinalForecast`,
  `calculateNeedProduce` in `forecast.formula.utils.ts`). No task in this plan
  touches those functions or `forecast.engine.ts`. `auto_selection_metric` is
  a persisted **choice for future use** (which metric `AUTO` model selection
  will compare by, once that comparison exists) — it is not read anywhere by
  this plan, and switching it to `"MAPE"` changes nothing observable in a
  forecast run.
- No enforcement logic anywhere (no gating forecast runs on `fg_forecast_active`,
  no MAPE computation/rejection in `runForecastEngine`, no branching on
  `auto_selection_metric`). Out of scope per spec — see the spec's "Out of
  Scope" section for the explicit rejection of a "MAPE mode skips safety
  stock" behavior change; that is a different task, not this one.

---

## Task 1: Database — add columns + enum to `ForecastSetting`

**REQUIRED SKILL:** `backend-database`

**Files:**
- Modify: `apps/api/prisma/schema.prisma`
- Create: `apps/api/prisma/migrations/<timestamp>_add_forecast_setting_active_mape/migration.sql` (generated)

- [ ] **Step 1: Add the `ForecastAutoMetric` enum**

In `apps/api/prisma/schema.prisma`, find the existing `ForecastMethod` enum:

```prisma
enum ForecastMethod {
  MODEL
  PERCENTAGE
}
```

Add a new enum directly after it:

```prisma
enum ForecastMethod {
  MODEL
  PERCENTAGE
}

enum ForecastAutoMetric {
  MAE
  MAPE
}
```

- [ ] **Step 2: Add the three columns to the `ForecastSetting` model**

Find:

```prisma
model ForecastSetting {
  id                   Int            @id @default(1)
  use_lead_time        Boolean        @default(false)
  forecast_method      ForecastMethod @default(MODEL)
  sales_history_months Int            @default(3)
  safety_window_months Int            @default(4)
  updated_by           String?        @db.VarChar(100)
  updated_at           DateTime       @updatedAt

  @@map("forecast_settings")
}
```

Replace with:

```prisma
model ForecastSetting {
  id                    Int                @id @default(1)
  use_lead_time         Boolean            @default(false)
  forecast_method       ForecastMethod     @default(MODEL)
  sales_history_months  Int                @default(3)
  safety_window_months  Int                @default(4)
  fg_forecast_active    Boolean            @default(true)
  auto_selection_metric ForecastAutoMetric @default(MAE)
  auto_mape_threshold   Decimal?           @db.Decimal(7, 2)
  updated_by            String?            @db.VarChar(100)
  updated_at            DateTime           @updatedAt

  @@map("forecast_settings")
}
```

No `@@index`/`@unique` on any of the three — singleton row (`id: 1`), never
filtered/sorted/joined on these columns.

- [ ] **Step 3: Generate and apply the migration**

Run from `apps/api`:

```bash
cd apps/api && bunx prisma migrate dev --name add_forecast_setting_active_mape
```

Expected: creates
`apps/api/prisma/migrations/<timestamp>_add_forecast_setting_active_mape/migration.sql`
containing a `CREATE TYPE "ForecastAutoMetric" AS ENUM (...)` and three
`ALTER TABLE "forecast_settings" ADD COLUMN ...` statements, applies it to the
local dev DB, and regenerates the Prisma Client (so
`Prisma.ForecastSettingGetPayload`/`tx.forecastSetting.update` types include
all three new fields and the new `ForecastAutoMetric` enum type — required
before Task 3 can compile).

- [ ] **Step 4: Commit**

```bash
git add apps/api/prisma/schema.prisma apps/api/prisma/migrations
git commit -m "$(cat <<'EOF'
feat(forecast): add fg_forecast_active, auto_selection_metric, auto_mape_threshold columns

Fields-only — no enforcement logic wired yet. auto_selection_metric defaults
to MAE, matching current unenforced behavior (AUTO branch still uses its
existing nonZeroCount heuristic, not a metric comparison).
EOF
)"
```

---

## Task 2: Shared contract — `@erp/shared` enum + schema + history snapshot [FORK POINT]

**REQUIRED SKILL:** `backend-schema-dto`

**Files:**
- Modify: `packages/shared/src/enums.ts`
- Modify: `packages/shared/src/forecast/settings/settings.schema.ts`
- Modify: `packages/shared/src/forecast/settings/history.schema.ts`
- Test: `packages/shared/src/forecast/settings/settings.schema.test.ts`

- [ ] **Step 1: Add the `FORECAST_AUTO_METRIC` enum**

In `packages/shared/src/enums.ts`, find:

```ts
export const FORECAST_METHOD = ["MODEL", "PERCENTAGE"] as const;
```

Add directly after it:

```ts
export const FORECAST_METHOD = ["MODEL", "PERCENTAGE"] as const;
export const FORECAST_AUTO_METRIC = ["MAE", "MAPE"] as const;
```

Find:

```ts
export const ForecastMethodEnumSchema = z.enum(FORECAST_METHOD);
```

Add directly after it:

```ts
export const ForecastMethodEnumSchema = z.enum(FORECAST_METHOD);
export const ForecastAutoMetricEnumSchema = z.enum(FORECAST_AUTO_METRIC);
```

Find:

```ts
export type ForecastMethodDTO = z.infer<typeof ForecastMethodEnumSchema>;
```

Add directly after it:

```ts
export type ForecastMethodDTO = z.infer<typeof ForecastMethodEnumSchema>;
export type ForecastAutoMetricDTO = z.infer<typeof ForecastAutoMetricEnumSchema>;
```

- [ ] **Step 2: Extend `RequestForecastSettingSchema` / `ResponseForecastSettingSchema`**

In `packages/shared/src/forecast/settings/settings.schema.ts`, replace the
whole file with:

```ts
import { z } from "zod";
import { ForecastMethodEnumSchema, ForecastAutoMetricEnumSchema } from "../../enums.js";

export const RequestForecastSettingSchema = z.object({
  forecast_method: ForecastMethodEnumSchema,
  use_lead_time: z.boolean(),
  sales_history_months: z.coerce.number().int().min(1).max(12),
  safety_window_months: z.coerce.number().int().min(1).max(12),
  fg_forecast_active: z.boolean().default(true),
  auto_selection_metric: ForecastAutoMetricEnumSchema.default("MAE"),
  auto_mape_threshold: z.coerce.number().min(0).max(999.99).nullable().default(null),
});
export type RequestForecastSettingDTO = z.input<typeof RequestForecastSettingSchema>;

export const ResponseForecastSettingSchema = z.object({
  forecast_method: ForecastMethodEnumSchema,
  use_lead_time: z.boolean(),
  sales_history_months: z.number().int().min(1).max(12),
  safety_window_months: z.number().int().min(1).max(12),
  fg_forecast_active: z.boolean(),
  auto_selection_metric: ForecastAutoMetricEnumSchema,
  auto_mape_threshold: z.number().min(0).max(999.99).nullable(),
  updated_by: z.string().nullable(),
  updated_at: z.coerce.date(),
});
export type ResponseForecastSettingDTO = z.infer<typeof ResponseForecastSettingSchema>;
```

- [ ] **Step 3: Extend the `SETTINGS` history snapshot schema**

In `packages/shared/src/forecast/settings/history.schema.ts`, find the import line:

```ts
import {
  ForecastMethodEnumSchema,
  ForecastRoleEnumSchema,
  ForecastHistoryActionEnumSchema,
  ForecastHistoryEntityEnumSchema,
} from "../../enums.js";
```

Replace with:

```ts
import {
  ForecastMethodEnumSchema,
  ForecastAutoMetricEnumSchema,
  ForecastRoleEnumSchema,
  ForecastHistoryActionEnumSchema,
  ForecastHistoryEntityEnumSchema,
} from "../../enums.js";
```

Find:

```ts
const settingsSnapshotSchema = z.object({
  kind: z.literal("SETTINGS"),
  forecast_method: ForecastMethodEnumSchema,
  use_lead_time: z.boolean(),
  sales_history_months: z.number().int().min(1).max(12),
  safety_window_months: z.number().int().min(1).max(12),
});
```

Replace with:

```ts
const settingsSnapshotSchema = z.object({
  kind: z.literal("SETTINGS"),
  forecast_method: ForecastMethodEnumSchema,
  use_lead_time: z.boolean(),
  sales_history_months: z.number().int().min(1).max(12),
  safety_window_months: z.number().int().min(1).max(12),
  fg_forecast_active: z.boolean(),
  auto_selection_metric: ForecastAutoMetricEnumSchema,
  auto_mape_threshold: z.number().min(0).max(999.99).nullable(),
});
```

No `.default()` here — this schema is only ever parsed from values the BE
service itself constructs (`settings.service.ts`'s `snapshotValid(...)`
calls in Task 3), never from external input. Keeping all three required
means a future snapshot-builder call that forgets any of them fails loudly
(`ForecastConfigSnapshotSchema.parse` throws) instead of silently recording
an incomplete audit entry.

- [ ] **Step 4: Fix the one existing schema test this makes stricter**

In `packages/shared/src/forecast/settings/settings.schema.test.ts`, find (inside
`test("typed history snapshots are discriminated by kind", ...)`):

```ts
    expect(
      ForecastConfigSnapshotSchema.safeParse({
        kind: "SETTINGS",
        forecast_method: "MODEL",
        use_lead_time: true,
        sales_history_months: 3,
        safety_window_months: 4,
      }).success,
    ).toBe(true);
```

Replace with:

```ts
    expect(
      ForecastConfigSnapshotSchema.safeParse({
        kind: "SETTINGS",
        forecast_method: "MODEL",
        use_lead_time: true,
        sales_history_months: 3,
        safety_window_months: 4,
        fg_forecast_active: true,
        auto_selection_metric: "MAE",
        auto_mape_threshold: null,
      }).success,
    ).toBe(true);
```

Leave the negative case right below it (`forecast_method: "UNKNOWN"`, expects
`false`) untouched — it already fails for an unrelated reason (invalid enum)
and stays `false` either way.

- [ ] **Step 5: Add new validation tests**

In the same file, add a new set of tests at the end, right before the
final closing `});` of `describe("Forecast Settings contracts", ...)`:

```ts
  test("fg_forecast_active/auto_selection_metric/auto_mape_threshold default when omitted", () => {
    const parsed = RequestForecastSettingSchema.parse({
      forecast_method: "MODEL",
      use_lead_time: true,
      sales_history_months: 3,
      safety_window_months: 4,
    });
    expect(parsed.fg_forecast_active).toBe(true);
    expect(parsed.auto_selection_metric).toBe("MAE");
    expect(parsed.auto_mape_threshold).toBeNull();
  });

  test.each(["MAE", "MAPE"] as const)("accepts auto_selection_metric value %s", (value) => {
    expect(RequestForecastSettingSchema.safeParse({
      forecast_method: "MODEL",
      use_lead_time: true,
      sales_history_months: 3,
      safety_window_months: 4,
      auto_selection_metric: value,
    }).success).toBe(true);
  });

  test("rejects an unknown auto_selection_metric value", () => {
    expect(RequestForecastSettingSchema.safeParse({
      forecast_method: "MODEL",
      use_lead_time: true,
      sales_history_months: 3,
      safety_window_months: 4,
      auto_selection_metric: "RMSE",
    }).success).toBe(false);
  });

  test.each([0, 500, 999.99])("accepts auto_mape_threshold value %s", (value) => {
    expect(RequestForecastSettingSchema.safeParse({
      forecast_method: "MODEL",
      use_lead_time: true,
      sales_history_months: 3,
      safety_window_months: 4,
      auto_mape_threshold: value,
    }).success).toBe(true);
  });

  test.each([-0.01, 1000])("rejects auto_mape_threshold value %s", (value) => {
    expect(RequestForecastSettingSchema.safeParse({
      forecast_method: "MODEL",
      use_lead_time: true,
      sales_history_months: 3,
      safety_window_months: 4,
      auto_mape_threshold: value,
    }).success).toBe(false);
  });

  test("auto_mape_threshold accepts explicit null", () => {
    expect(RequestForecastSettingSchema.safeParse({
      forecast_method: "MODEL",
      use_lead_time: true,
      sales_history_months: 3,
      safety_window_months: 4,
      auto_mape_threshold: null,
    }).success).toBe(true);
  });

  test("SETTINGS snapshot requires fg_forecast_active, auto_selection_metric, and auto_mape_threshold", () => {
    expect(
      ForecastConfigSnapshotSchema.safeParse({
        kind: "SETTINGS",
        forecast_method: "MODEL",
        use_lead_time: true,
        sales_history_months: 3,
        safety_window_months: 4,
      }).success,
    ).toBe(false);
  });
```

- [ ] **Step 6: Run the shared package tests**

```bash
cd packages/shared && bun test settings.schema.test.ts
```

Expected: all tests pass, including the 7 new ones.

- [ ] **Step 7: Commit**

```bash
git add packages/shared/src/enums.ts \
        packages/shared/src/forecast/settings/settings.schema.ts \
        packages/shared/src/forecast/settings/history.schema.ts \
        packages/shared/src/forecast/settings/settings.schema.test.ts
git commit -m "$(cat <<'EOF'
feat(forecast): extend forecast settings contract with fg_forecast_active, auto_selection_metric, auto_mape_threshold

Request fields use .default() so existing call sites across BE/FE tests
that construct a RequestForecastSettingDTO literal keep compiling.
auto_selection_metric is a new FORECAST_AUTO_METRIC enum (MAE/MAPE),
unread by any calculation code yet.
EOF
)"
```

**FORK POINT — once this commit lands, Task 3 (BE) and Tasks 4–6 (FE) run in
parallel. Neither FE task needs Task 1's migration.**

---

## Task 3: Backend service — persist and snapshot the new fields

**REQUIRED SKILL:** `backend-service`, `backend-testing`

**Depends on:** Task 1 (migration applied, Prisma Client regenerated) + Task 2.

**Files:**
- Modify: `apps/api/src/modules/application/forecast/settings/settings.service.ts`
- Test: `apps/api/src/test/forecast/settings/settings.service.test.ts`

- [ ] **Step 1: Extend `settingResponse`**

Find:

```ts
function settingResponse(row: {
    forecast_method: "MODEL" | "PERCENTAGE";
    use_lead_time: boolean;
    sales_history_months: number;
    safety_window_months: number;
    updated_by: string | null;
    updated_at: Date;
}): ResponseForecastSettingDTO {
    return row;
}
```

Replace with:

```ts
function settingResponse(row: {
    forecast_method: "MODEL" | "PERCENTAGE";
    use_lead_time: boolean;
    sales_history_months: number;
    safety_window_months: number;
    fg_forecast_active: boolean;
    auto_selection_metric: "MAE" | "MAPE";
    auto_mape_threshold: Prisma.Decimal | null;
    updated_by: string | null;
    updated_at: Date;
}): ResponseForecastSettingDTO {
    return {
        ...row,
        auto_mape_threshold: asNumber(row.auto_mape_threshold),
    };
}
```

(`asNumber` already exists at the top of this file — the same
`Prisma.Decimal | number | null → number | null` helper used for
`reference_distribution_percentage` elsewhere in this module.)

- [ ] **Step 2: Extend `updateGlobalSettings`'s update call and both snapshots**

Find:

```ts
        const after = await tx.forecastSetting.update({
            where: { id: 1 },
            data: {
                forecast_method: data.forecast_method,
                use_lead_time: data.use_lead_time,
                sales_history_months: Number(data.sales_history_months),
                safety_window_months: Number(data.safety_window_months),
                updated_by: actorEmail,
            },
        });
        const beforeSnapshot = snapshotValid({
            kind: "SETTINGS",
            forecast_method: before.forecast_method,
            use_lead_time: before.use_lead_time,
            sales_history_months: before.sales_history_months,
            safety_window_months: before.safety_window_months,
        });
        const afterSnapshot = snapshotValid({
            kind: "SETTINGS",
            forecast_method: after.forecast_method,
            use_lead_time: after.use_lead_time,
            sales_history_months: after.sales_history_months,
            safety_window_months: after.safety_window_months,
        });
```

Replace with:

```ts
        const after = await tx.forecastSetting.update({
            where: { id: 1 },
            data: {
                forecast_method: data.forecast_method,
                use_lead_time: data.use_lead_time,
                sales_history_months: Number(data.sales_history_months),
                safety_window_months: Number(data.safety_window_months),
                fg_forecast_active: data.fg_forecast_active,
                auto_selection_metric: data.auto_selection_metric,
                auto_mape_threshold:
                    data.auto_mape_threshold === null || data.auto_mape_threshold === undefined
                        ? null
                        : Number(data.auto_mape_threshold),
                updated_by: actorEmail,
            },
        });
        const beforeSnapshot = snapshotValid({
            kind: "SETTINGS",
            forecast_method: before.forecast_method,
            use_lead_time: before.use_lead_time,
            sales_history_months: before.sales_history_months,
            safety_window_months: before.safety_window_months,
            fg_forecast_active: before.fg_forecast_active,
            auto_selection_metric: before.auto_selection_metric,
            auto_mape_threshold: asNumber(before.auto_mape_threshold),
        });
        const afterSnapshot = snapshotValid({
            kind: "SETTINGS",
            forecast_method: after.forecast_method,
            use_lead_time: after.use_lead_time,
            sales_history_months: after.sales_history_months,
            safety_window_months: after.safety_window_months,
            fg_forecast_active: after.fg_forecast_active,
            auto_selection_metric: after.auto_selection_metric,
            auto_mape_threshold: asNumber(after.auto_mape_threshold),
        });
```

`data.fg_forecast_active`, `data.auto_selection_metric`, and
`data.auto_mape_threshold` are already concrete (default-filled, coerced)
values by the time they reach the service — the route's
`validate("json", RequestForecastSettingSchema)` middleware parses the body
before the controller/service ever see it (same reason
`sales_history_months`/`safety_window_months` are wrapped in `Number(...)`
immediately above, despite the DTO's looser `z.input` type).

- [ ] **Step 3: Run the existing BE settings service tests to confirm no regression**

```bash
cd apps/api && bun test src/test/forecast/settings/settings.service.test.ts
```

Expected: all existing tests still pass unmodified — the two pre-existing
test payloads (`first`/`second` at the top of the file, and the
`sales_history_months`/`safety_window_months`-only payload further down)
omit the three new fields, which is fine because `data.fg_forecast_active`/
`data.auto_selection_metric`/`data.auto_mape_threshold` come back
`undefined` when called directly (bypassing route validation, as these unit
tests do), and Prisma's `update` treats an `undefined` field as "don't
touch" — no crash, no behavior change for those tests.

- [ ] **Step 4: Add a new test for the three fields' persistence + snapshot diff**

In `apps/api/src/test/forecast/settings/settings.service.test.ts`, add inside
`describe("forecast settings global service", ...)`, after the existing
`test("persists every global field and writes typed history atomically", ...)`
block:

```ts
    test("persists fg_forecast_active, auto_selection_metric, and auto_mape_threshold, including clearing the threshold back to null", async () => {
        const withThreshold = await updateGlobalSettings(
            {
                forecast_method: "MODEL",
                use_lead_time: true,
                sales_history_months: 3,
                safety_window_months: 4,
                fg_forecast_active: false,
                auto_selection_metric: "MAPE",
                auto_mape_threshold: 15.5,
            },
            ACTOR,
        );
        expect(withThreshold.fg_forecast_active).toBe(false);
        expect(withThreshold.auto_selection_metric).toBe("MAPE");
        expect(withThreshold.auto_mape_threshold).toBe(15.5);

        const history = await prisma.forecastConfigHistory.findFirst({
            where: { actor_email: ACTOR, entity_type: "SETTINGS" },
            orderBy: { id: "desc" },
        });
        expect(history?.after).toMatchObject({
            kind: "SETTINGS",
            fg_forecast_active: false,
            auto_selection_metric: "MAPE",
            auto_mape_threshold: 15.5,
        });

        const cleared = await updateGlobalSettings(
            {
                forecast_method: "MODEL",
                use_lead_time: true,
                sales_history_months: 3,
                safety_window_months: 4,
                fg_forecast_active: true,
                auto_selection_metric: "MAE",
                auto_mape_threshold: null,
            },
            ACTOR,
        );
        expect(cleared.fg_forecast_active).toBe(true);
        expect(cleared.auto_selection_metric).toBe("MAE");
        expect(cleared.auto_mape_threshold).toBeNull();
        expect(await getGlobalSettings()).toMatchObject(cleared);
    });
```

- [ ] **Step 5: Run the tests again to confirm the new test passes**

```bash
cd apps/api && bun test src/test/forecast/settings/settings.service.test.ts
```

Expected: PASS, including the new test.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/application/forecast/settings/settings.service.ts \
        apps/api/src/test/forecast/settings/settings.service.test.ts
git commit -m "feat(forecast): persist fg_forecast_active, auto_selection_metric, auto_mape_threshold in settings service"
```

---

## Task 4: Fix incidental FE test breakage from the contract change

**REQUIRED SKILL:** `frontend-testing`

**Depends on:** Task 2 only. Runs in parallel with Task 3, 5, 6.

These three files construct a `ResponseForecastSettingDTO`-typed literal (or
feed one through the real, unmocked `ResponseForecastSettingSchema.parse`
call inside `settings.service.ts`) — since Task 2 makes all three new fields
required on the Response schema (no `.default()` there), these break either
at compile time (TS-typed literal) or at test runtime (real parse call).

**Files:**
- Modify: `apps/web/src/test/forecast/settings/settings.service.test.ts`
- Modify: `apps/web/src/test/forecast/settings/use.settings.test.tsx`
- Modify: `apps/web/src/test/forecast/settings/components/history-panel.test.tsx`

- [ ] **Step 1: Fix `settings.service.test.ts` (FE)**

In `apps/web/src/test/forecast/settings/settings.service.test.ts`, find:

```ts
    it("GETs /forecast/settings", async () => {
        apiFetchMock.mockResolvedValueOnce({ forecast_method: "MODEL", use_lead_time: false, sales_history_months: 3, safety_window_months: 4, updated_by: null, updated_at: new Date() } as never);
```

Replace with:

```ts
    it("GETs /forecast/settings", async () => {
        apiFetchMock.mockResolvedValueOnce({ forecast_method: "MODEL", use_lead_time: false, sales_history_months: 3, safety_window_months: 4, fg_forecast_active: true, auto_selection_metric: "MAE", auto_mape_threshold: null, updated_by: null, updated_at: new Date() } as never);
```

Find:

```ts
    it("PUTs to /forecast/settings with the request body", async () => {
        const body: RequestForecastSettingDTO = { forecast_method: "MODEL", use_lead_time: true, sales_history_months: 6, safety_window_months: 4 };
        apiFetchMock.mockResolvedValueOnce({ ...body, updated_by: "a@b.co", updated_at: new Date() } as never);
```

Replace with:

```ts
    it("PUTs to /forecast/settings with the request body", async () => {
        const body: RequestForecastSettingDTO = { forecast_method: "MODEL", use_lead_time: true, sales_history_months: 6, safety_window_months: 4, fg_forecast_active: true, auto_selection_metric: "MAE", auto_mape_threshold: null };
        apiFetchMock.mockResolvedValueOnce({ ...body, updated_by: "a@b.co", updated_at: new Date() } as never);
```

Leave the malformed-payload test (`{ forecast_method: "MODEL", use_lead_time: false }`,
expects `.rejects.toThrow()`) untouched — it's already missing several
required fields and stays rejected regardless.

- [ ] **Step 2: Fix `use.settings.test.tsx`**

In `apps/web/src/test/forecast/settings/use.settings.test.tsx`, find:

```ts
const settingResponse: ResponseForecastSettingDTO = {
    forecast_method: "MODEL",
    use_lead_time: true,
    sales_history_months: 3,
    safety_window_months: 4,
    updated_by: "tester@example.com",
    updated_at: new Date("2026-07-30T00:00:00.000Z"),
};
```

Replace with:

```ts
const settingResponse: ResponseForecastSettingDTO = {
    forecast_method: "MODEL",
    use_lead_time: true,
    sales_history_months: 3,
    safety_window_months: 4,
    fg_forecast_active: true,
    auto_selection_metric: "MAE",
    auto_mape_threshold: null,
    updated_by: "tester@example.com",
    updated_at: new Date("2026-07-30T00:00:00.000Z"),
};
```

- [ ] **Step 3: Fix `history-panel.test.tsx` fixtures**

In `apps/web/src/test/forecast/settings/components/history-panel.test.tsx`, find:

```ts
        before: {
            kind: "SETTINGS",
            forecast_method: "MODEL",
            use_lead_time: false,
            sales_history_months: 3,
            safety_window_months: 4,
        },
        after: {
            kind: "SETTINGS",
            forecast_method: "MODEL",
            use_lead_time: true,
            sales_history_months: 6,
            safety_window_months: 4,
        },
```

Replace with:

```ts
        before: {
            kind: "SETTINGS",
            forecast_method: "MODEL",
            use_lead_time: false,
            sales_history_months: 3,
            safety_window_months: 4,
            fg_forecast_active: true,
            auto_selection_metric: "MAE",
            auto_mape_threshold: null,
        },
        after: {
            kind: "SETTINGS",
            forecast_method: "MODEL",
            use_lead_time: true,
            sales_history_months: 6,
            safety_window_months: 4,
            fg_forecast_active: true,
            auto_selection_metric: "MAE",
            auto_mape_threshold: null,
        },
```

- [ ] **Step 4: Run the three fixed test files**

```bash
cd apps/web && bunx vitest run src/test/forecast/settings/settings.service.test.ts src/test/forecast/settings/use.settings.test.tsx src/test/forecast/settings/components/history-panel.test.tsx
```

Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/test/forecast/settings/settings.service.test.ts \
        apps/web/src/test/forecast/settings/use.settings.test.tsx \
        apps/web/src/test/forecast/settings/components/history-panel.test.tsx
git commit -m "test(forecast): fix FE fixtures broken by fg_forecast_active/auto_selection_metric/auto_mape_threshold contract change"
```

---

## Task 5: Frontend UI — Active toggle + AUTO metric selector + MAPE threshold input

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`

**Depends on:** Task 2 only. Runs in parallel with Task 3, 4, 6.

**Files:**
- Modify: `apps/web/src/features/forecast/settings/components/global-settings-panel.tsx`
- Test: `apps/web/src/test/forecast/settings/components/global-settings-panel.test.tsx`

- [ ] **Step 1: Add all three fields to the form's `defaultValues`**

Find:

```tsx
  const form = useForm<RequestForecastSettingDTO>({
    resolver: zodResolver(RequestForecastSettingSchema),
    defaultValues: {
      forecast_method: "MODEL",
      sales_history_months: 3,
      safety_window_months: 4,
      use_lead_time: false,
    },
  });
```

Replace with:

```tsx
  const form = useForm<RequestForecastSettingDTO>({
    resolver: zodResolver(RequestForecastSettingSchema),
    defaultValues: {
      forecast_method: "MODEL",
      sales_history_months: 3,
      safety_window_months: 4,
      use_lead_time: false,
      fg_forecast_active: true,
      auto_selection_metric: "MAE",
      auto_mape_threshold: null,
    },
  });
```

- [ ] **Step 2: Reset all three fields when `setting` loads**

Find:

```tsx
  useEffect(() => {
    if (setting) {
      form.reset({
        sales_history_months: setting.sales_history_months,
        safety_window_months: setting.safety_window_months,
        use_lead_time: setting.use_lead_time,
        forecast_method: setting.forecast_method,
      });
      setMethodUI(setting.forecast_method);
      onEngineChange?.(setting.forecast_method);
    }
  }, [setting, form, onEngineChange]);
```

Replace with:

```tsx
  useEffect(() => {
    if (setting) {
      form.reset({
        sales_history_months: setting.sales_history_months,
        safety_window_months: setting.safety_window_months,
        use_lead_time: setting.use_lead_time,
        forecast_method: setting.forecast_method,
        fg_forecast_active: setting.fg_forecast_active,
        auto_selection_metric: setting.auto_selection_metric,
        auto_mape_threshold: setting.auto_mape_threshold,
      });
      setMethodUI(setting.forecast_method);
      onEngineChange?.(setting.forecast_method);
    }
  }, [setting, form, onEngineChange]);
```

- [ ] **Step 3: Add the "FG Forecast Aktif" toggle above the Engine Selection section**

Find:

```tsx
          {/* Engine Selection */}
          <section className="rounded-md border border-border bg-card p-4">
            <div className="mb-3 flex flex-col gap-0.5">
              <span className="block text-[10px] font-extrabold uppercase text-muted-foreground">
                Engine Forecast
              </span>
```

Replace with:

```tsx
          {/* FG Forecast Active Toggle */}
          <section className="flex flex-col gap-3 rounded-md border border-border bg-muted p-4">
            <CheckboxForm
              control={form.control}
              name="fg_forecast_active"
              label="FG Forecast Aktif"
              disabled={!canWrite}
            />
            <p className="ml-7 text-[11px] text-muted-foreground">
              Non-aktifkan untuk menghentikan proses forecast FG. Pengaturan
              ini belum menghentikan proses apa pun — disimpan untuk
              pemakaian mendatang.
            </p>
          </section>

          {/* Engine Selection */}
          <section className="rounded-md border border-border bg-card p-4">
            <div className="mb-3 flex flex-col gap-0.5">
              <span className="block text-[10px] font-extrabold uppercase text-muted-foreground">
                Engine Forecast
              </span>
```

- [ ] **Step 4: Add the AUTO metric selector + MAPE threshold input inside the AUTO list item**

Find:

```tsx
                <ul className="mt-3 flex flex-col gap-2">
                  {FORECAST_MODEL_OPTIONS.map((model) => (
                    <li
                      key={model.value}
                      className="rounded-md border border-border bg-muted/40 p-3"
                    >
                      <div className="text-sm font-bold text-foreground">
                        {model.label}
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {model.description}
                      </p>
                    </li>
                  ))}
                </ul>
```

Replace with:

```tsx
                <ul className="mt-3 flex flex-col gap-2">
                  {FORECAST_MODEL_OPTIONS.map((model) => (
                    <li
                      key={model.value}
                      className="rounded-md border border-border bg-muted/40 p-3"
                    >
                      <div className="text-sm font-bold text-foreground">
                        {model.label}
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {model.description}
                      </p>
                      {model.value === "AUTO" && (
                        <div className="mt-3 flex flex-col gap-3">
                          <div>
                            <span className="block text-[10px] font-extrabold uppercase text-muted-foreground">
                              Metrik Pemilihan Model
                            </span>
                            <div className="mt-1 flex gap-2">
                              {(["MAE", "MAPE"] as const).map((metric) => (
                                <Button
                                  key={metric}
                                  type="button"
                                  variant="outline"
                                  size="xs"
                                  onClick={() =>
                                    form.setValue("auto_selection_metric", metric, {
                                      shouldDirty: true,
                                    })
                                  }
                                  aria-pressed={form.watch("auto_selection_metric") === metric}
                                  disabled={!canWrite}
                                  className={cn(
                                    "h-7 text-xs",
                                    form.watch("auto_selection_metric") === metric
                                      ? "border-primary/30 bg-primary/10 text-primary"
                                      : "text-muted-foreground",
                                  )}
                                >
                                  {metric}
                                </Button>
                              ))}
                            </div>
                          </div>
                          <div className="max-w-48">
                            <label
                              htmlFor="auto-mape-threshold"
                              className="block text-[10px] font-extrabold uppercase text-muted-foreground"
                            >
                              Batas Ambang MAPE (%)
                            </label>
                            <InputGroup className="mt-1">
                              <InputGroupInput
                                id="auto-mape-threshold"
                                type="number"
                                min={0}
                                max={999.99}
                                step={0.01}
                                value={form.watch("auto_mape_threshold") ?? ""}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  form.setValue(
                                    "auto_mape_threshold",
                                    raw === "" ? null : Number(raw),
                                    { shouldDirty: true },
                                  );
                                }}
                                placeholder="Tanpa batas"
                                disabled={!canWrite}
                                className="h-7 text-xs tabular-nums"
                              />
                              <InputGroupAddon align="inline-end">
                                %
                              </InputGroupAddon>
                            </InputGroup>
                            <p className="mt-1 text-[10px] text-muted-foreground">
                              Berlaku saat Metrik Pemilihan Model = MAPE.
                            </p>
                          </div>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
```

`Button` and `cn` are already imported at the top of this file (used by the
existing MODEL/PERCENTAGE engine-toggle buttons) — no new imports needed.

- [ ] **Step 5: Fix `mockSetting` in the component test**

In `apps/web/src/test/forecast/settings/components/global-settings-panel.test.tsx`,
find:

```ts
const updateGlobalSettingsMock = vi.fn();
const mockSetting: {
    forecast_method: "MODEL" | "PERCENTAGE";
    use_lead_time: boolean;
    sales_history_months: number;
    safety_window_months: number;
    updated_by: string;
    updated_at: Date;
} = {
    forecast_method: "MODEL",
    use_lead_time: true,
    sales_history_months: 3,
    safety_window_months: 4,
    updated_by: "tester@example.com",
    updated_at: new Date("2026-07-30T00:00:00.000Z"),
};
```

Replace with:

```ts
const updateGlobalSettingsMock = vi.fn();
const mockSetting: {
    forecast_method: "MODEL" | "PERCENTAGE";
    use_lead_time: boolean;
    sales_history_months: number;
    safety_window_months: number;
    fg_forecast_active: boolean;
    auto_selection_metric: "MAE" | "MAPE";
    auto_mape_threshold: number | null;
    updated_by: string;
    updated_at: Date;
} = {
    forecast_method: "MODEL",
    use_lead_time: true,
    sales_history_months: 3,
    safety_window_months: 4,
    fg_forecast_active: true,
    auto_selection_metric: "MAE",
    auto_mape_threshold: null,
    updated_by: "tester@example.com",
    updated_at: new Date("2026-07-30T00:00:00.000Z"),
};
```

- [ ] **Step 6: Fix the two tests that assumed exactly one checkbox**

Find:

```ts
    test("renders lead time toggle", () => {
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByRole("checkbox")).toBeTruthy();
    });
```

Replace with:

```ts
    test("renders lead time toggle and the FG forecast active toggle", () => {
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByRole("checkbox", { name: /gunakan lead time/i })).toBeTruthy();
        expect(screen.getByRole("checkbox", { name: /fg forecast aktif/i })).toBeTruthy();
    });
```

Find:

```ts
    test("disables all form controls for read-only users", () => {
        permissionState.permissions = new Set(["forecast:read"]);
        render(<GlobalSettingsPanel />, { wrapper });
        const salesCombobox = screen.getByLabelText(/riwayat penjualan/i);
        const safetyCombobox = screen.getByLabelText(/window safety stock/i);
        expect((salesCombobox as HTMLButtonElement).disabled).toBe(true);
        expect((safetyCombobox as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("checkbox") as HTMLButtonElement).disabled).toBe(true);
    });
```

Replace with:

```ts
    test("disables all form controls for read-only users", () => {
        permissionState.permissions = new Set(["forecast:read"]);
        render(<GlobalSettingsPanel />, { wrapper });
        const salesCombobox = screen.getByLabelText(/riwayat penjualan/i);
        const safetyCombobox = screen.getByLabelText(/window safety stock/i);
        expect((salesCombobox as HTMLButtonElement).disabled).toBe(true);
        expect((safetyCombobox as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("checkbox", { name: /gunakan lead time/i }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("checkbox", { name: /fg forecast aktif/i }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: "MAE" }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: "MAPE" }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByLabelText(/batas ambang mape/i) as HTMLInputElement).disabled).toBe(true);
    });
```

- [ ] **Step 7: Run the test file to confirm the fixes above pass, before adding new tests**

```bash
cd apps/web && bunx vitest run src/test/forecast/settings/components/global-settings-panel.test.tsx
```

Expected: PASS (existing tests, now fixed).

- [ ] **Step 8: Add new tests for the toggle, the metric selector, and the MAPE input**

Add at the end of the `describe("GlobalSettingsPanel", ...)` block, before its
closing `});`:

```ts
    test("submits fg_forecast_active toggled off", async () => {
        render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.click(screen.getByRole("checkbox", { name: /fg forecast aktif/i }));
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0]).toMatchObject({ fg_forecast_active: false });
    });

    test("shows the AUTO metric selector and MAPE threshold input only for the MODEL engine", () => {
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByRole("button", { name: "MAE" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "MAPE" })).toBeTruthy();
        expect(screen.getByLabelText(/batas ambang mape/i)).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "PERCENTAGE" }));
        expect(screen.queryByLabelText(/batas ambang mape/i)).toBeNull();
    });

    test("defaults the AUTO metric selector to MAE and submits MAPE when switched", async () => {
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByRole("button", { name: "MAE" }).getAttribute("aria-pressed")).toBe("true");
        fireEvent.click(screen.getByRole("button", { name: "MAPE" }));
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0]).toMatchObject({ auto_selection_metric: "MAPE" });
    });

    test("submits a numeric auto_mape_threshold", async () => {
        render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.change(screen.getByLabelText(/batas ambang mape/i), { target: { value: "12.5" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0]).toMatchObject({ auto_mape_threshold: 12.5 });
    });

    test("submits null auto_mape_threshold when cleared", async () => {
        mockSetting.auto_mape_threshold = 20;
        render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.change(screen.getByLabelText(/batas ambang mape/i), { target: { value: "" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0]).toMatchObject({ auto_mape_threshold: null });
    });
```

- [ ] **Step 9: Run the full test file again**

```bash
cd apps/web && bunx vitest run src/test/forecast/settings/components/global-settings-panel.test.tsx
```

Expected: all PASS, including the 5 new tests.

- [ ] **Step 10: Commit**

```bash
git add apps/web/src/features/forecast/settings/components/global-settings-panel.tsx \
        apps/web/src/test/forecast/settings/components/global-settings-panel.test.tsx
git commit -m "feat(forecast): add FG forecast active toggle, AUTO metric selector, and MAPE threshold input to settings UI"
```

---

## Task 6: Frontend audit diff — show all three fields in `SnapshotDiff`

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-testing`

**Depends on:** Task 2 only. Runs in parallel with Task 3, 4, 5.

**Files:**
- Modify: `apps/web/src/features/forecast/settings/components/history-snapshot-diff.tsx`
- Test: `apps/web/src/test/forecast/settings/components/history-snapshot-diff.test.tsx`

- [ ] **Step 1: Add the three new rows to the `SETTINGS` case**

Find:

```ts
        case "SETTINGS":
            return [
                { key: "settings:method", label: "Metode", value: snapshot.forecast_method },
                { key: "settings:lead-time", label: "Lead Time", value: snapshot.use_lead_time ? "Aktif" : "Nonaktif" },
                { key: "settings:sales-history", label: "Riwayat Penjualan", value: `${snapshot.sales_history_months} bulan` },
                { key: "settings:safety-window", label: "Window Safety", value: `${snapshot.safety_window_months} bulan` },
            ];
```

Replace with:

```ts
        case "SETTINGS":
            return [
                { key: "settings:method", label: "Metode", value: snapshot.forecast_method },
                { key: "settings:lead-time", label: "Lead Time", value: snapshot.use_lead_time ? "Aktif" : "Nonaktif" },
                { key: "settings:sales-history", label: "Riwayat Penjualan", value: `${snapshot.sales_history_months} bulan` },
                { key: "settings:safety-window", label: "Window Safety", value: `${snapshot.safety_window_months} bulan` },
                { key: "settings:fg-active", label: "FG Forecast", value: snapshot.fg_forecast_active ? "Aktif" : "Nonaktif" },
                { key: "settings:auto-metric", label: "Metrik Pemilihan Model", value: snapshot.auto_selection_metric },
                { key: "settings:mape-threshold", label: "Batas Ambang MAPE", value: snapshot.auto_mape_threshold === null ? MISSING : `${snapshot.auto_mape_threshold}%` },
            ];
```

- [ ] **Step 2: Add a test for the SETTINGS kind (not currently covered at all)**

In `apps/web/src/test/forecast/settings/components/history-snapshot-diff.test.tsx`,
add a new `describe` block after the existing `describe("SnapshotDiff", ...)`
block:

```tsx
describe("SnapshotDiff — SETTINGS kind", () => {
    test("shows fg_forecast_active, auto_selection_metric, and auto_mape_threshold before/after", () => {
        const before: ForecastConfigSnapshotDTO = {
            kind: "SETTINGS",
            forecast_method: "MODEL",
            use_lead_time: false,
            sales_history_months: 3,
            safety_window_months: 4,
            fg_forecast_active: true,
            auto_selection_metric: "MAE",
            auto_mape_threshold: null,
        };
        const after: ForecastConfigSnapshotDTO = {
            kind: "SETTINGS",
            forecast_method: "MODEL",
            use_lead_time: false,
            sales_history_months: 3,
            safety_window_months: 4,
            fg_forecast_active: false,
            auto_selection_metric: "MAPE",
            auto_mape_threshold: 15.5,
        };
        render(<SnapshotDiff before={before} after={after} />);
        expect(screen.getByText("FG Forecast")).toBeTruthy();
        expect(screen.getByText("Nonaktif")).toBeTruthy();
        expect(screen.getByText("Metrik Pemilihan Model")).toBeTruthy();
        expect(screen.getByText("MAPE")).toBeTruthy();
        expect(screen.getByText("Batas Ambang MAPE")).toBeTruthy();
        expect(screen.getByText("15.5%")).toBeTruthy();
    });
});
```

- [ ] **Step 3: Run the test file**

```bash
cd apps/web && bunx vitest run src/test/forecast/settings/components/history-snapshot-diff.test.tsx
```

Expected: PASS, including the new `describe` block.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/forecast/settings/components/history-snapshot-diff.tsx \
        apps/web/src/test/forecast/settings/components/history-snapshot-diff.test.tsx
git commit -m "feat(forecast): show fg_forecast_active, auto_selection_metric, auto_mape_threshold in settings audit diff"
```

---

## Task 7: End-to-end verification

**Depends on:** Task 1–6 all merged into the working tree (no skill citation — verification only, no code written).

- [ ] **Step 1: Full BE test run**

```bash
cd apps/api && bun test src/test/forecast
```

Expected: all forecast tests PASS (settings, groups, history, routes,
forecast.service, forecast.engine — none of these should regress; in
particular `forecast.engine.test.ts` must be untouched and green, confirming
`runForecastEngine`'s AUTO branch and MAE calculation are unchanged).

- [ ] **Step 2: Full FE test run for the touched feature**

```bash
cd apps/web && bunx vitest run src/test/forecast/settings
```

Expected: all PASS.

- [ ] **Step 3: Shared package test run**

```bash
cd packages/shared && bun test
```

Expected: all PASS.

- [ ] **Step 4: Typecheck**

```bash
bunx tsc --build --force
```

Expected: no errors — confirms every touched call site (including the ones
fixed in Task 4) compiles against the new `RequestForecastSettingDTO`/
`ResponseForecastSettingDTO`/`ForecastConfigSnapshotDTO` shapes and the new
`ForecastAutoMetricDTO` enum type.

- [ ] **Step 5: Manual smoke check**

Start the app (`bun run dev` from repo root, or per-app), open Forecast
Settings, confirm:
- "FG Forecast Aktif" toggle renders above "Engine Forecast", toggling and
  saving persists across a page reload.
- With engine = MODEL, the AUTO model's info card shows "Metrik Pemilihan
  Model" (MAE/MAPE buttons, MAE pressed by default) and the "Batas Ambang
  MAPE (%)" input; switching to PERCENTAGE hides both.
- Switching the metric to MAPE, setting a threshold value, saving, and
  checking History shows a diff row for "FG Forecast", "Metrik Pemilihan
  Model", and "Batas Ambang MAPE".
- Running an actual FG forecast (any model, including AUTO) produces
  identical `base_forecast`/`safety_ratio`/`need_produce` values before and
  after this change — confirming no calculation behavior changed.

---

## Self-Review Notes

- **Spec coverage:** every section of the spec (data model, shared contract,
  service, both FE components, testing, both SOP tables, and the expanded
  "Out of Scope" section covering `auto_selection_metric` and the explicitly
  rejected safety-stock/final-forecast change) maps to Task 1–6. No task
  touches `forecast.engine.ts` or `forecast.formula.utils.ts`.
- **Placeholder scan:** no TBD/TODO; every step has real code or a real
  command with a real expected result.
- **Type consistency:** `fg_forecast_active` (boolean), `auto_selection_metric`
  (`"MAE" | "MAPE"`), and `auto_mape_threshold` (number | null) are named
  identically across Prisma schema, shared Zod schema, BE service, FE form,
  and the snapshot/diff layer — verified against the actual current source
  of all touched files before writing this plan (not assumed from the spec
  alone).
