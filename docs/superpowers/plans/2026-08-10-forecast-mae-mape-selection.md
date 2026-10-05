# Forecast MAE/MAPE Selection Implementation Plan

> Historical August 10 plan. Its FG MAE-only statements describe that implementation date. Current active/inactive selection and engine behavior are documented in [Forecast](../../../apps/api/docs/application/forecast/README.md) and [Settings](../../../apps/api/docs/application/forecast/settings/README.md). Preserve this plan as implementation history.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make RM Forecast use MAPE when `fg_forecast_active` is inactive, keep FG Forecast MAE-only, persist RM MAPE, and display MAPE in the RM Forecast table.

**Architecture:** Keep all metric math and deterministic `AUTO` selection in the existing pure `forecast.engine.ts`, then pass MAPE options only into the RM runner. Add one nullable `mape` column to `rm_forecasts`, expose it through the shared RM response contract and existing RM mapper, and keep `auto_selection_metric` only as a synchronized compatibility field. FG Forecast remains MAE-only because MAE is used for FG safety stock.

**Tech Stack:** Bun, TypeScript 6, Hono, Prisma 7/PostgreSQL, Zod 4, React 19, TanStack Table, Vitest/React Testing Library.

---

## Scope and Constraints

- Source design: `docs/superpowers/specs/2026-08-08-forecast-rm-recipe-recommendation-design.md`, Design Update v7.
- Work on the existing `feature/forecast-rm-recommendation` branch. The worktree already contains uncommitted Workorder changes; stage only the files named by each commit step.
- Use Bun commands only. Do not use npm, pnpm, yarn, or Node commands.
- Do not add a dependency or a second forecast engine.
- Do not remove `ForecastSetting.auto_selection_metric`; persisted history and existing clients still consume it.
- `fg_forecast_active=true` derives metric `MAE`; `false` derives `MAPE` for RM Forecast only.
- Forecast FG always uses MAE and must not persist or expose MAPE.
- RM safety stock continues to use MAE only when active and remains zeroed when inactive.
- MAPE excludes validation points with actual `0`. If no non-zero validation point exists, return `null`.
- The threshold does not reject or skip a run. Candidate selection first considers models at or below the threshold; if that set is empty, it selects the lowest MAPE overall. Because the global minimum is necessarily under the threshold whenever any candidate qualifies, this approved fallback makes the threshold non-blocking and normally does not change the winner.
- Concrete model order is the deterministic tie-breaker:

```ts
const CONCRETE_MODELS = [
    "SIMPLE_MOVING_AVERAGE",
    "WEIGHTED_MOVING_AVERAGE",
    "EXPONENTIAL_SMOOTHING",
    "HOLT_WINTERS",
    "LINEAR_REGRESSION",
    "ETS",
    "THETA",
] as const;
```

## File Map

| File | Responsibility |
|---|---|
| `apps/api/src/modules/application/forecast/forecast.engine.ts` | Pure MAE/MAPE backtest and deterministic concrete/`AUTO` execution |
| `apps/api/src/test/forecast/forecast.engine.test.ts` | Unit coverage for zero actuals, explicit models, MAE/MAPE selection, threshold fallback, and ties |
| `apps/api/prisma/schema.prisma` | Nullable MAPE storage on `RMForecast` only |
| `apps/api/prisma/migrations/20260810173000_add_forecast_mape/migration.sql` | Additive PostgreSQL migration |
| `packages/shared/src/forecast/settings/settings.schema.ts` | Request validation tied to `fg_forecast_active` |
| `packages/shared/src/forecast/settings/settings.schema.test.ts` | Derived metric/threshold contract tests |
| `packages/shared/src/forecast/rm/rm-forecast.schema.ts` | RM response `mape` field |
| `packages/shared/src/forecast/rm/rm-forecast.schema.test.ts` | RM response nullable MAPE coverage |
| `apps/api/src/modules/application/forecast/settings/settings.service.ts` | Synchronize compatibility metric and threshold persistence |
| `apps/api/src/test/forecast/settings/settings.service.test.ts` | Real-DB settings synchronization/history tests |
| `apps/web/src/features/forecast/settings/components/global-settings-panel.tsx` | Remove manual metric selector and gate MAPE threshold by active state |
| `apps/web/src/test/forecast/settings/components/global-settings-panel.test.tsx` | Settings UI visibility and submitted payload tests |
| `apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts` | No MAPE changes; FG stays MAE-only |
| `apps/api/src/test/forecast/forecast.service.test.ts` | Existing FG MAE/safety-stock tests only |
| `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts` | Pass metric options and persist RM MAPE while preserving MAE safety stock |
| `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts` | Map anchor RM MAPE into row response |
| `apps/api/src/test/forecast/rm/rm-forecast.run.shared.test.ts` | RM candidate metric and safety-stock behavior |
| `apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts` | RM mapping coverage |
| `apps/web/src/features/forecast/rm/components/columns.tsx` | Always-visible MAPE percentage column |
| `apps/web/src/test/forecast/rm/components/columns.test.tsx` | MAPE formatting and null rendering |

### Task 1: Add Pure MAPE and Metric-Based Model Selection

**Files:**
- Modify: `apps/api/src/modules/application/forecast/forecast.engine.ts:7-235`
- Test: `apps/api/src/test/forecast/forecast.engine.test.ts:35-85`

- [ ] **Step 1: Replace heuristic AUTO tests with failing metric tests**

In `apps/api/src/test/forecast/forecast.engine.test.ts`, remove the four tests asserting AUTO by non-zero count and add:

```ts
test("concrete models expose nullable rolling MAPE and finite MAE", () => {
    const result = runForecastEngine(
        "LINEAR_REGRESSION",
        [0, 10, 12, 15, 18, 21],
        2,
        { selectionMetric: "MAE", mapeThreshold: null },
    );

    expect(Number.isFinite(result.mae)).toBe(true);
    expect(result.mape).not.toBeNull();
    expect(Number.isFinite(result.mape!)).toBe(true);
});

test("MAPE excludes zero actual validation points", () => {
    const result = runForecastEngine(
        "SIMPLE_MOVING_AVERAGE",
        [10, 0, 20],
        1,
        { selectionMetric: "MAPE", mapeThreshold: null },
    );

    expect(result.mape).not.toBeNull();
    expect(Number.isFinite(result.mape!)).toBe(true);
});

test("MAPE is null when every validation actual is zero", () => {
    const result = runForecastEngine(
        "LINEAR_REGRESSION",
        [0, 0, 0],
        1,
        { selectionMetric: "MAPE", mapeThreshold: null },
    );

    expect(result.mape).toBeNull();
});

test("AUTO uses the requested metric and returns a concrete model", () => {
    const history = [9, 40, 12, 55, 15, 70, 18, 85];
    const byMae = runForecastEngine("AUTO", history, 2, {
        selectionMetric: "MAE",
        mapeThreshold: null,
    });
    const byMape = runForecastEngine("AUTO", history, 2, {
        selectionMetric: "MAPE",
        mapeThreshold: null,
    });

    expect(byMae.modelActuallyUsed).not.toBe("AUTO");
    expect(byMape.modelActuallyUsed).not.toBe("AUTO");
    expect(Number.isFinite(byMae.mae)).toBe(true);
    expect(byMape.mape === null || Number.isFinite(byMape.mape)).toBe(true);
});

test("AUTO falls back to the deterministic heuristic when all MAPE scores are null", () => {
    const result = runForecastEngine("AUTO", [0, 0], 1, {
        selectionMetric: "MAPE",
        mapeThreshold: 10,
    });

    expect(result.modelActuallyUsed).toBe("LINEAR_REGRESSION");
    expect(result.mape).toBeNull();
});

test("AUTO keeps the lowest MAPE when every model exceeds the threshold", () => {
    const history = [10, 30, 12, 40, 14, 50];
    const withoutThreshold = runForecastEngine("AUTO", history, 1, {
        selectionMetric: "MAPE",
        mapeThreshold: null,
    });
    const belowEveryScore = runForecastEngine("AUTO", history, 1, {
        selectionMetric: "MAPE",
        mapeThreshold: 0,
    });

    expect(belowEveryScore.modelActuallyUsed).toBe(withoutThreshold.modelActuallyUsed);
    expect(belowEveryScore.mape).toBe(withoutThreshold.mape);
});

test("AUTO resolves equal MAE scores by concrete model order", () => {
    const result = runForecastEngine("AUTO", [5, 5], 1, {
        selectionMetric: "MAE",
        mapeThreshold: null,
    });

    expect(result.modelActuallyUsed).toBe("SIMPLE_MOVING_AVERAGE");
});
```

The existing ETS and THETA oracle tests may continue asserting exact `forecasted` values, but their
old exact `mae` assertions describe in-sample fitted error and must be replaced because v7 defines
the public MAE as rolling one-step validation error. Replace those MAE assertions with:

```ts
expect(Number.isFinite(result.mae)).toBe(true);
expect(result.mae).toBeGreaterThanOrEqual(0);
expect(result.mape === null || Number.isFinite(result.mape)).toBe(true);
```

- [ ] **Step 2: Run the engine tests and verify RED**

Run from `apps/api`:

```bash
bun test src/test/forecast/forecast.engine.test.ts
```

Expected: FAIL because `runForecastEngine` accepts only three arguments and its result has no `mape`.

- [ ] **Step 3: Add metric types, rolling backtest, and concrete dispatch**

In `forecast.engine.ts`, replace the private `EngineResult` declaration and bottom dispatch with the following structures. Keep the existing model math functions unchanged except for their return type.

```ts
export type ForecastAccuracyMetric = "MAE" | "MAPE";

export type ForecastEngineOptions = {
    selectionMetric: ForecastAccuracyMetric;
    mapeThreshold: number | null;
};

type EngineResult = {
    forecasted: number[];
    mae: number;
    errors: number[];
};

type ConcreteForecastModel = Exclude<ForecastModelKey, "AUTO">;

export type ForecastEngineResult = EngineResult & {
    modelActuallyUsed: ConcreteForecastModel;
    mape: number | null;
};

const CONCRETE_MODELS: readonly ConcreteForecastModel[] = [
    "SIMPLE_MOVING_AVERAGE",
    "WEIGHTED_MOVING_AVERAGE",
    "EXPONENTIAL_SMOOTHING",
    "HOLT_WINTERS",
    "LINEAR_REGRESSION",
    "ETS",
    "THETA",
];

const runConcreteModel = (
    model: ConcreteForecastModel,
    history: number[],
    horizon: number,
): EngineResult => {
    switch (model) {
        case "SIMPLE_MOVING_AVERAGE":
            return runSMA(history, horizon);
        case "WEIGHTED_MOVING_AVERAGE":
            return runWMA(history, horizon);
        case "EXPONENTIAL_SMOOTHING":
            return runHoltLinear(history, horizon);
        case "HOLT_WINTERS":
            return runHoltWintersAdditive(history, horizon);
        case "ETS":
            return runETS(history, horizon);
        case "THETA":
            return runTheta(history, horizon);
        case "LINEAR_REGRESSION":
            return runLinearRegression(history, horizon);
    }
};

const rollingMetrics = (
    model: ConcreteForecastModel,
    history: number[],
): { mae: number; mape: number | null; errors: number[] } => {
    if (history.length < 2) return { mae: 0, mape: null, errors: [] };

    const errors: number[] = [];
    const percentageErrors: number[] = [];
    for (let index = 1; index < history.length; index++) {
        const actual = history[index]!;
        const predicted = runConcreteModel(model, history.slice(0, index), 1).forecasted[0] ?? 0;
        const absoluteError = Math.abs(actual - predicted);
        if (!Number.isFinite(absoluteError)) continue;
        errors.push(absoluteError);
        if (actual !== 0) percentageErrors.push((absoluteError / Math.abs(actual)) * 100);
    }

    const mae = errors.length === 0
        ? 0
        : errors.reduce((sum, error) => sum + error, 0) / errors.length;
    const mape = percentageErrors.length === 0
        ? null
        : percentageErrors.reduce((sum, error) => sum + error, 0) / percentageErrors.length;
    return { mae, mape, errors };
};

const executeConcreteModel = (
    model: ConcreteForecastModel,
    history: number[],
    horizon: number,
): ForecastEngineResult => {
    const projection = runConcreteModel(model, history, horizon);
    const metrics = rollingMetrics(model, history);
    return {
        forecasted: projection.forecasted,
        modelActuallyUsed: model,
        mae: metrics.mae,
        mape: metrics.mape,
        errors: metrics.errors,
    };
};

const heuristicModel = (history: number[]): ConcreteForecastModel => {
    const nonZeroCount = history.filter((value) => value > 0).length;
    if (nonZeroCount >= 12) return "ETS";
    if (nonZeroCount >= 6) return "THETA";
    if (nonZeroCount >= 3) return "WEIGHTED_MOVING_AVERAGE";
    return "LINEAR_REGRESSION";
};

const finiteScore = (
    result: ForecastEngineResult,
    metric: ForecastAccuracyMetric,
): number | null => {
    const score = metric === "MAE" ? result.mae : result.mape;
    return score !== null && Number.isFinite(score) ? score : null;
};

export function runForecastEngine(
    model: ForecastModelKey,
    history: number[],
    horizon: number,
    options: ForecastEngineOptions = { selectionMetric: "MAE", mapeThreshold: null },
): ForecastEngineResult {
    if (model !== "AUTO") return executeConcreteModel(model, history, horizon);

    const candidates = CONCRETE_MODELS.map((candidate) =>
        executeConcreteModel(candidate, history, horizon),
    );
    const scored = candidates.filter(
        (candidate) => finiteScore(candidate, options.selectionMetric) !== null,
    );
    if (scored.length === 0) {
        return executeConcreteModel(heuristicModel(history), history, horizon);
    }

    const eligible = options.selectionMetric === "MAPE" && options.mapeThreshold !== null
        ? scored.filter((candidate) => candidate.mape !== null && candidate.mape <= options.mapeThreshold!)
        : scored;
    const pool = eligible.length > 0 ? eligible : scored;
    return pool.reduce((best, candidate) => {
        const bestScore = finiteScore(best, options.selectionMetric)!;
        const candidateScore = finiteScore(candidate, options.selectionMetric)!;
        return candidateScore < bestScore ? candidate : best;
    });
}
```

- [ ] **Step 4: Run engine tests and verify GREEN**

Run:

```bash
bun test src/test/forecast/forecast.engine.test.ts
```

Expected: all tests PASS. If the chosen sample does not make MAE and MAPE select different models, do not assert model inequality; the contract is that each call minimizes its requested score, not that every dataset yields different winners.

- [ ] **Step 5: Commit the pure engine change**

```bash
git add apps/api/src/modules/application/forecast/forecast.engine.ts apps/api/src/test/forecast/forecast.engine.test.ts
git commit -m "feat(forecast): select auto model by MAE or MAPE"
```

### Task 2: Add Nullable MAPE Persistence

**Files:**
- Modify: `apps/api/prisma/schema.prisma:288-316,839-867`
- Create: `apps/api/prisma/migrations/20260810173000_add_forecast_mape/migration.sql`

- [ ] **Step 1: Add nullable field to RMForecast only**

Add immediately after `absolute_error` in `RMForecast`:

```prisma
  mape             Decimal?       @db.Decimal(12, 4)
```

- [ ] **Step 2: Add the additive SQL migration**

Create `apps/api/prisma/migrations/20260810173000_add_forecast_mape/migration.sql`:

```sql
ALTER TABLE "rm_forecasts"
ADD COLUMN "mape" DECIMAL(12, 4);
```

- [ ] **Step 3: Generate Prisma client and validate schema**

Run from `apps/api`:

```bash
bunx prisma format
bunx prisma validate
bunx prisma generate
```

Expected: schema formatted, `The schema at prisma/schema.prisma is valid`, and Prisma Client generated successfully.

- [ ] **Step 4: Apply migration to the test database**

Run from `apps/api`:

```bash
DATABASE_URL="postgresql://Flamboyan@localhost:5432/flamboyan_test?schema=public" bunx prisma migrate deploy
```

Expected: `20260810173000_add_forecast_mape` is applied successfully. If PostgreSQL is unavailable, record this exact blocked verification and do not claim integration tests pass.

- [ ] **Step 5: Commit the database contract**

```bash
git add apps/api/prisma/schema.prisma apps/api/prisma/migrations/20260810173000_add_forecast_mape/migration.sql
git commit -m "feat(forecast): store nullable MAPE results"
```

### Task 3: Update Shared Settings and Forecast Response Contracts

**Files:**
- Modify: `packages/shared/src/forecast/settings/settings.schema.ts:4-20`
- Modify: `packages/shared/src/forecast/settings/settings.schema.test.ts:381-444`
- Modify: `packages/shared/src/forecast/rm/rm-forecast.schema.ts:82-102`
- Modify: `packages/shared/src/forecast/rm/rm-forecast.schema.test.ts:33-85`

- [ ] **Step 1: Write failing settings contract tests**

Replace tests that treat `auto_selection_metric` as independent with:

```ts
test("accepts MAPE threshold only while FG Forecast is inactive", () => {
  expect(RequestForecastSettingSchema.safeParse({
    forecast_method: "MODEL",
    use_lead_time: false,
    sales_history_months: 3,
    safety_window_months: 4,
    fg_forecast_active: false,
    auto_selection_metric: "MAE",
    auto_mape_threshold: 15.5,
  }).success).toBe(true);

  expect(RequestForecastSettingSchema.safeParse({
    forecast_method: "MODEL",
    use_lead_time: false,
    sales_history_months: 3,
    safety_window_months: 4,
    fg_forecast_active: true,
    auto_selection_metric: "MAPE",
    auto_mape_threshold: 15.5,
  }).success).toBe(false);
});
```

- [ ] **Step 2: Write failing nullable RM MAPE response tests**

Add `mape: null` to every valid RM response fixture. In `rm-forecast.schema.test.ts`, add:

```ts
test("accepts finite or null row-level MAPE", () => {
  const response = {
    rm_slug: "kain-katun",
    rm_code: null,
    rm_name: "Kain Katun",
    z_value: 1.65,
    lead_time: 14,
    moq: 0,
    current_stock: 0,
    need_produce: 0,
    total_forecast: 0,
    safety_stock: 0,
    total_demand: 0,
    add_ss_ratio: 0,
    sales_history: [{ month: 1, year: 2026, actual_sales: 10 }],
    monthly_data: [],
    safety_stock_summary: null,
    recipe_safety_stock_avg: 0,
    total_need_horizon: null,
    work_order_status: null,
    work_order_quantity: null,
  };
  expect(ResponseForecastRmSchema.parse({ ...response, mape: 12.3456 }).mape).toBe(12.3456);
  expect(ResponseForecastRmSchema.parse({ ...response, mape: null }).mape).toBeNull();
});
```

- [ ] **Step 3: Run shared tests and verify RED**

Run from `packages/shared`:

```bash
bun test src/forecast/settings/settings.schema.test.ts src/forecast/rm/rm-forecast.schema.test.ts
```

Expected: FAIL because active-state threshold validation and RM response `mape` do not exist.

- [ ] **Step 4: Change request validation and response schemas**

In `settings.schema.ts`, replace the refinement condition with:

```ts
}).superRefine((data, ctx) => {
  if (data.fg_forecast_active && data.auto_mape_threshold !== null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "auto_mape_threshold harus null saat FG Forecast aktif",
      path: ["auto_mape_threshold"],
    });
  }
});
```

Add this row-level field to `ResponseForecastRmSchema`, immediately before `sales_history`:

```ts
  mape: z.number().nonnegative().nullable(),
```

- [ ] **Step 5: Run shared tests and typecheck**

Run:

```bash
bun test src/forecast/settings/settings.schema.test.ts src/forecast/rm/rm-forecast.schema.test.ts
bun run typecheck
```

Expected: targeted tests PASS; typecheck may identify API/web RM fixtures that now require `mape`, which are intentionally completed in Tasks 6-7.

- [ ] **Step 6: Commit the shared contract**

```bash
git add packages/shared/src/forecast/settings/settings.schema.ts packages/shared/src/forecast/settings/settings.schema.test.ts packages/shared/src/forecast/rm/rm-forecast.schema.ts packages/shared/src/forecast/rm/rm-forecast.schema.test.ts
git commit -m "feat(shared): expose forecast MAPE contracts"
```

### Task 4: Derive Settings Metric and Gate Threshold UI

**Files:**
- Modify: `apps/api/src/modules/application/forecast/settings/settings.service.ts:161-202`
- Test: `apps/api/src/test/forecast/settings/settings.service.test.ts:188-232`
- Modify: `apps/web/src/features/forecast/settings/components/global-settings-panel.tsx:170-193,442-520`
- Test: `apps/web/src/test/forecast/settings/components/global-settings-panel.test.tsx:172-252`

- [ ] **Step 1: Write failing backend synchronization test**

Replace the existing persistence test with calls that deliberately send stale compatibility values:

```ts
test("derives auto_selection_metric and threshold validity from fg_forecast_active", async () => {
    const inactive = await updateGlobalSettings({
        forecast_method: "MODEL",
        use_lead_time: true,
        sales_history_months: 3,
        safety_window_months: 4,
        fg_forecast_active: false,
        auto_selection_metric: "MAE",
        auto_mape_threshold: 15.5,
    }, ACTOR);
    expect(inactive.auto_selection_metric).toBe("MAPE");
    expect(inactive.auto_mape_threshold).toBe(15.5);

    const active = await updateGlobalSettings({
        forecast_method: "MODEL",
        use_lead_time: true,
        sales_history_months: 3,
        safety_window_months: 4,
        fg_forecast_active: true,
        auto_selection_metric: "MAPE",
        auto_mape_threshold: null,
    }, ACTOR);
    expect(active.auto_selection_metric).toBe("MAE");
    expect(active.auto_mape_threshold).toBeNull();

    const history = await prisma.forecastConfigHistory.findFirst({
        where: { actor_email: ACTOR, entity_type: "SETTINGS" },
        orderBy: { id: "desc" },
    });
    expect(history?.after).toMatchObject({
        kind: "SETTINGS",
        fg_forecast_active: true,
        auto_selection_metric: "MAE",
        auto_mape_threshold: null,
    });
});
```

- [ ] **Step 2: Run backend settings test and verify RED**

Run from `apps/api`:

```bash
NODE_ENV=test bun test --serial src/test/forecast/settings/settings.service.test.ts
```

Expected: FAIL because the service persists the client-provided metric.

- [ ] **Step 3: Derive persistence values in the service**

Inside `updateGlobalSettings`, before `forecastSetting.update`, add:

```ts
const metric = data.fg_forecast_active ? "MAE" : "MAPE";
const mapeThreshold = data.fg_forecast_active
    ? null
    : data.auto_mape_threshold === null || data.auto_mape_threshold === undefined
      ? null
      : Number(data.auto_mape_threshold);
```

Use these values in the update:

```ts
auto_selection_metric: metric,
auto_mape_threshold: mapeThreshold,
```

- [ ] **Step 4: Run backend settings test and verify GREEN**

Run:

```bash
NODE_ENV=test bun test --serial src/test/forecast/settings/settings.service.test.ts
```

Expected: PASS.

- [ ] **Step 5: Write failing frontend settings tests**

Replace selector-oriented tests with:

```tsx
test("shows derived MAE mode and hides MAPE threshold while FG Forecast is active", () => {
    mockSetting.fg_forecast_active = true;
    renderPanel();
    expect(screen.getByText("Metrik aktif: MAE")).toBeTruthy();
    expect(screen.queryByLabelText(/batas ambang mape/i)).toBeNull();
    expect(screen.queryByRole("button", { name: "MAPE" })).toBeNull();
});

test("shows derived MAPE mode and submits threshold while FG Forecast is inactive", async () => {
    mockSetting.fg_forecast_active = false;
    mockSetting.auto_selection_metric = "MAPE";
    renderPanel();
    expect(screen.getByText("Metrik aktif: MAPE")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/batas ambang mape/i), {
        target: { value: "12.5" },
    });
    fireEvent.click(screen.getByRole("button", { name: /simpan/i }));
    await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
    expect(updateGlobalSettingsMock.mock.calls[0]?.[0]).toMatchObject({
        fg_forecast_active: false,
        auto_selection_metric: "MAPE",
        auto_mape_threshold: 12.5,
    });
});
```

Use the file's existing `renderPanel`, mocks, and save-button label rather than creating a second harness.

- [ ] **Step 6: Run frontend settings tests and verify RED**

Run from `apps/web`:

```bash
bunx vitest run src/test/forecast/settings/components/global-settings-panel.test.tsx
```

Expected: FAIL because metric buttons still render and threshold visibility follows `auto_selection_metric`.

- [ ] **Step 7: Replace the manual selector with derived status and inactive-only threshold**

In `GlobalSettingsPanel`, derive once after `useForm`:

```ts
const fgForecastActive = form.watch("fg_forecast_active");
const derivedMetric = fgForecastActive ? "MAE" : "MAPE";
```

When the FG active checkbox changes, set all dependent fields in the existing checkbox handler:

```ts
form.setValue("fg_forecast_active", checked, { shouldDirty: true });
form.setValue("auto_selection_metric", checked ? "MAE" : "MAPE", {
  shouldDirty: true,
});
if (checked) {
  form.setValue("auto_mape_threshold", null, { shouldDirty: true });
}
```

Replace the metric button block with:

```tsx
<div className="mt-3 flex flex-col gap-3">
  <p className="text-[10px] font-extrabold uppercase text-muted-foreground">
    Metrik aktif: {derivedMetric}
  </p>
  {!fgForecastActive && (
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
          value={typeof form.watch("auto_mape_threshold") === "number"
            ? form.watch("auto_mape_threshold")!
            : ""}
          onChange={(event) => {
            const raw = event.target.value;
            form.setValue("auto_mape_threshold", raw === "" ? null : Number(raw), {
              shouldDirty: true,
            });
          }}
          placeholder="Tanpa batas"
          disabled={!canWrite}
          className="h-7 text-xs tabular-nums"
        />
        <InputGroupAddon align="inline-end">%</InputGroupAddon>
      </InputGroup>
      <p className="mt-1 text-[10px] text-muted-foreground">
        Memprioritaskan model di bawah ambang; model MAPE terendah tetap dipilih bila semua melewati ambang.
      </p>
    </div>
  )}
</div>
```

- [ ] **Step 8: Run frontend settings tests and verify GREEN**

Run:

```bash
bunx vitest run src/test/forecast/settings/components/global-settings-panel.test.tsx
```

Expected: PASS.

- [ ] **Step 9: Commit settings behavior**

```bash
git add apps/api/src/modules/application/forecast/settings/settings.service.ts apps/api/src/test/forecast/settings/settings.service.test.ts apps/web/src/features/forecast/settings/components/global-settings-panel.tsx apps/web/src/test/forecast/settings/components/global-settings-panel.test.tsx
git commit -m "feat(forecast-settings): derive metric from FG active state"
```

### Task 5: Preserve FG Forecast as MAE-Only

**Files:**
- Verify: `apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts`
- Verify: `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts`
- Verify: `packages/shared/src/forecast/forecast.schema.ts`
- Test: `apps/api/src/test/forecast/forecast.service.test.ts`

- [ ] **Step 1: Verify FG contracts do not expose MAPE**

Search these files for `mape`:

```bash
rg "mape" apps/api/src/modules/application/forecast/internal packages/shared/src/forecast/forecast.schema.ts apps/api/src/test/forecast/forecast.service.test.ts
```

Expected: no matches. Matches in `settings` or `forecast.engine.ts` are allowed because settings configure RM behavior and the engine is shared.

- [ ] **Step 2: Run FG forecast tests to protect MAE safety stock**

Run from `apps/api`:

```bash
NODE_ENV=test bun test --serial src/test/forecast/forecast.engine.test.ts src/test/forecast/forecast.service.test.ts
```

Expected: PASS. FG Forecast continues using MAE/`absolute_error` for safety stock and does not persist or return MAPE.

- [ ] **Step 3: Commit FG no-op verification if documentation changed only**

Do not create a code commit for this task unless an earlier task accidentally added FG MAPE and this task removed it. If removal was needed, stage only those FG-specific removals and commit:

```bash
git add apps/api/prisma/schema.prisma apps/api/prisma/migrations/20260810173000_add_forecast_mape/migration.sql packages/shared/src/forecast/forecast.schema.ts packages/shared/src/forecast/forecast.schema.test.ts docs/superpowers/plans/2026-08-10-forecast-mae-mape-selection.md docs/superpowers/specs/2026-08-08-forecast-rm-recipe-recommendation-design.md
git commit -m "fix(forecast): keep FG forecast MAE only"
```

### Task 6: Wire and Persist MAPE in the RM Runner

**Files:**
- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts:50-193,346-465,480-587`
- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts:45-129`
- Test: `apps/api/src/test/forecast/rm/rm-forecast.run.shared.test.ts`
- Test: `apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts`

- [ ] **Step 1: Write failing RM candidate tests**

Add `selectionMetric` and `mapeThreshold` to the existing candidate test helper/default arguments, then add:

```ts
test("inactive FG mode returns MAPE while keeping RM safety stock disabled", () => {
    const issuanceMap = new Map([
        ["rm-1|2025|11", 80],
        ["rm-1|2025|12", 100],
        ["rm-1|2026|1", 120],
    ]);
    const result = prepareRmRunCandidates({
        rms: [rm()],
        isTargetedRun: false,
        anchor,
        histPeriods,
        monthsRange,
        horizon: 1,
        modelUsed: "AUTO",
        useLeadTime: true,
        fgForecastActive: false,
        selectionMetric: "MAPE",
        mapeThreshold: 5,
        issuanceMap,
        stockMap: new Map(),
        leadTimeMap: new Map([["rm-1", 14]]),
        zValueMap: new Map(),
    });

    expect(result.batch[0]?.mape === null || Number.isFinite(result.batch[0]!.mape!)).toBe(true);
    expect(result.ssSeed.get("rm-1")?.ss_qty).toBe(0);
    expect(result.ssSeed.get("rm-1")?.mae).toBeGreaterThanOrEqual(0);
});
```

- [ ] **Step 2: Write failing mapper tests**

In `rm-forecast.mapper.test.ts`, import `Prisma` and add this complete test:

```ts
import { Prisma } from "@prisma/client";

test("maps anchor MAPE and returns null without a forecast row", () => {
    const rm: SelectedRM = {
        id: "rm-mape",
        slug: "rm-mape",
        barcode: "RM-MAPE",
        name: "RM MAPE",
        forecast_param: null,
    };
    const forecast = {
        id: 1,
        rm_id: rm.id,
        month: 1,
        year: 2026,
        trend: "STABLE" as const,
        model_used: "LINEAR_REGRESSION" as const,
        status: "DRAFT" as const,
        base_forecast: new Prisma.Decimal(100),
        final_forecast: new Prisma.Decimal(100),
        system_ratio: new Prisma.Decimal(0),
        additional_ratio: new Prisma.Decimal(0),
        absolute_error: new Prisma.Decimal(5),
        mape: new Prisma.Decimal("12.3456"),
        need_produce: new Prisma.Decimal(100),
        is_actionable: true,
        forecast_for: new Date("2026-01-01T00:00:00.000Z"),
        generated_in: new Date("2025-12-01T00:00:00.000Z"),
        adjusted_at: null,
        updated_by: "tester@example.com",
        created_at: new Date("2025-12-01T00:00:00.000Z"),
        updated_at: new Date("2025-12-01T00:00:00.000Z"),
    };
    const args = [
        rm,
        [{ month: 1, year: 2026 }],
        [forecast],
        new Map(),
        [{ month: 12, year: 2025, actual_sales: 100 }],
        0,
        14,
        0,
        0,
    ] as const;

    expect(buildForecastRmResponse(...args).mape).toBe(12.3456);
    expect(buildForecastRmResponse(
        rm,
        [{ month: 1, year: 2026 }],
        [],
        new Map(),
        [{ month: 12, year: 2025, actual_sales: 100 }],
        0,
        14,
        0,
        0,
    ).mape).toBeNull();
});
```

- [ ] **Step 3: Run RM tests and verify RED**

Run from `apps/api`:

```bash
NODE_ENV=test bun test --serial src/test/forecast/rm/rm-forecast.run.shared.test.ts src/test/forecast/rm/rm-forecast.mapper.test.ts
```

Expected: FAIL because candidate args/results and response mapping have no MAPE.

- [ ] **Step 4: Extend RM runner options and batch rows**

Add to `BatchRmRow`:

```ts
mape: number | null;
```

Add to `PrepareRmRunCandidatesArgs`:

```ts
selectionMetric: ForecastAccuracyMetric;
mapeThreshold: number | null;
```

Import `ForecastAccuracyMetric` from `forecast.engine.ts`, destructure both fields, pass them to `runForecastEngine`, and add sanitized `mape` to every batch row:

```ts
mape: mape !== null && Number.isFinite(mape) ? mape : null,
```

Extend `getRunSetting` to return `auto_mape_threshold`, derive metric from `fg_forecast_active`, and pass both options into `prepareRmRunCandidates`. Do not use persisted `auto_selection_metric` to drive the run.

- [ ] **Step 5: Persist MAPE in RM bulk upsert**

Add `mape` through `forecastValues`, `jsonb_to_recordset`, INSERT/SELECT, and `ON CONFLICT DO UPDATE`. Keep `absolute_error` as MAE so this existing safety-stock line remains unchanged:

```ts
const ssQty = fgForecastActive ? safetyStockQty(zValue, mae, ltFactor) : 0;
```

- [ ] **Step 6: Map anchor RM MAPE**

In `buildForecastRmResponse`, after `add_ss_ratio`, add:

```ts
mape: anchorForecast?.mape === null || anchorForecast?.mape === undefined
    ? null
    : Number(anchorForecast.mape),
```

- [ ] **Step 7: Run RM tests and verify GREEN**

Run:

```bash
NODE_ENV=test bun test --serial src/test/forecast/rm/rm-forecast.run.shared.test.ts src/test/forecast/rm/rm-forecast.mapper.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts
```

Expected: PASS. Update route response literals to include `mape` only where TypeScript or exact-object assertions require it.

- [ ] **Step 8: Commit RM runner wiring**

```bash
git add apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts apps/api/src/test/forecast/rm/rm-forecast.run.shared.test.ts apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts
git commit -m "feat(forecast-rm): persist and return MAPE"
```

### Task 7: Display MAPE in RM Forecast

**Files:**
- Modify: `apps/web/src/features/forecast/rm/components/columns.tsx:112-188`
- Test: `apps/web/src/test/forecast/rm/components/columns.test.tsx:11-28,59-98`
- Modify only if required by typecheck: `apps/web/src/test/forecast/rm/components/index.test.tsx`

- [ ] **Step 1: Add MAPE to the table fixture and write failing UI tests**

Add to `rowData`:

```ts
mape: 12.3456,
```

Add tests:

```tsx
test("always renders MAPE as a percentage in active and inactive modes", () => {
    const client = new QueryClient();
    const { rerender } = render(
        <QueryClientProvider client={client}>
            <TestTable fgForecastActive={true} />
        </QueryClientProvider>,
    );
    expect(screen.getByText("MAPE")).toBeTruthy();
    expect(screen.getByText("12.35%")).toBeTruthy();

    rerender(
        <QueryClientProvider client={client}>
            <TestTable fgForecastActive={false} />
        </QueryClientProvider>,
    );
    expect(screen.getByText("12.35%")).toBeTruthy();
});

test("renders dash when MAPE is unavailable", () => {
    render(
        <QueryClientProvider client={new QueryClient()}>
            <TestTable fgForecastActive={false} mape={null} />
        </QueryClientProvider>,
    );
    expect(screen.getByText("MAPE")).toBeTruthy();
    expect(screen.getByText("-")).toBeTruthy();
});
```

Extend `TestTable` with `mape?: number | null`, default it to `rowData.mape`, and include `mape` in the row override passed to `useReactTable`.

- [ ] **Step 2: Run column tests and verify RED**

Run from `apps/web`:

```bash
bunx vitest run src/test/forecast/rm/components/columns.test.tsx
```

Expected: FAIL because no MAPE column exists.

- [ ] **Step 3: Add the always-visible MAPE column**

In `getForecastRmColumns`, place this column after `forecast-values` and before safety-stock-specific columns:

```tsx
{
    id: "mape",
    header: () => (
        <span className="flex items-center gap-1 text-[9px] uppercase">
            MAPE
            <FormulaHint
                title="Mean Absolute Percentage Error"
                formula="MAPE = AVG(|Aktual - Prediksi| ÷ |Aktual|) × 100%"
                description="Periode dengan aktual 0 tidak dimasukkan. Nilai lebih kecil menunjukkan error relatif yang lebih rendah."
            />
        </span>
    ),
    cell: ({ row }) => (
        <span className="font-mono text-sm tabular-nums text-foreground">
            {row.original.mape === null ? "-" : `${row.original.mape.toFixed(2)}%`}
        </span>
    ),
},
```

- [ ] **Step 4: Update all typed RM response fixtures**

For every `ResponseForecastRmDTO` literal reported by typecheck, add one of:

```ts
mape: null,
```

or a finite test value when the test verifies display. Do not make the shared field optional to avoid updating fixtures.

- [ ] **Step 5: Run RM frontend tests and typecheck**

Run:

```bash
bunx vitest run src/test/forecast/rm/
bun run typecheck
```

Expected: all RM tests PASS and web typecheck exits 0.

- [ ] **Step 6: Commit RM MAPE UI**

```bash
git add apps/web/src/features/forecast/rm/components/columns.tsx apps/web/src/test/forecast/rm/
git commit -m "feat(forecast-rm): display MAPE column"
```

### Task 8: Cross-Package Verification and Documentation Closure

**Files:**
- Modify: `docs/superpowers/plans/2026-08-08-forecast-rm-recipe-recommendation.md`
- Verify: all files changed in Tasks 1-7

- [ ] **Step 1: Run shared package gate**

Run from `packages/shared`:

```bash
bun run gate
```

Expected: TypeScript and all shared tests PASS.

- [ ] **Step 2: Run forecast backend suites**

Run from `apps/api`:

```bash
NODE_ENV=test bun test --serial src/test/forecast/
```

Expected: all Forecast Settings, FG Forecast, RM Forecast, engine, route, and architecture-adjacent forecast tests PASS with zero failures.

- [ ] **Step 3: Run frontend forecast suites**

Run from `apps/web`:

```bash
bunx vitest run src/test/forecast/
```

Expected: all forecast UI/service/hook tests PASS with zero failures.

- [ ] **Step 4: Run monorepo checks**

Run from repository root:

```bash
bun run check
bun run typecheck
```

Expected: Turbo reports every affected package successful. Do not substitute old test counts for current command output.

- [ ] **Step 5: Inspect only intended diff and migration**

Run:

```bash
git status --short
git diff --check
git diff -- apps/api/src/modules/application/forecast/forecast.engine.ts apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts packages/shared/src/forecast apps/web/src/features/forecast/settings apps/web/src/features/forecast/rm apps/api/prisma/schema.prisma apps/api/prisma/migrations/20260810173000_add_forecast_mape
```

Expected: no whitespace errors; no unrelated Workorder or user changes are reverted.

- [ ] **Step 6: Append implementation evidence to the existing branch plan**

Append this section to `docs/superpowers/plans/2026-08-08-forecast-rm-recipe-recommendation.md` after all Step 1-4 commands exit successfully:

```markdown
# Plan Update v7 — 2026-08-10 (MAE/MAPE derived from FG Forecast state)

- `fg_forecast_active=true` selects AUTO models by rolling MAE and retains MAE-based RM safety stock.
- `fg_forecast_active=false` selects AUTO models by rolling MAPE, keeps RM safety stock disabled, and enables the non-blocking MAPE threshold.
- Concrete model runs expose both MAE and nullable MAPE diagnostics.
- FG and RM forecast rows persist nullable MAPE; RM Forecast displays it in an always-visible percentage column.
- `auto_selection_metric` remains persisted for compatibility but is synchronized from the active flag.

## Verification

- `packages/shared`: `bun run gate` passed.
- `apps/api`: `NODE_ENV=test bun test --serial src/test/forecast/` passed.
- `apps/web`: `bunx vitest run src/test/forecast/` passed.
- Repository root: `bun run check` and `bun run typecheck` passed.
```

- [ ] **Step 7: Commit verification documentation**

```bash
git add docs/superpowers/plans/2026-08-08-forecast-rm-recipe-recommendation.md docs/superpowers/plans/2026-08-10-forecast-mae-mape-selection.md
git commit -m "docs(forecast): record MAE MAPE implementation"
```

## Completion Criteria

- `fg_forecast_active` is the only running source for MAE versus MAPE.
- Explicit models return finite MAE and nullable MAPE diagnostics.
- `AUTO` compares all concrete models using the derived metric and deterministic ties.
- MAPE excludes actual zero and returns `null` when no denominator exists.
- Threshold is editable only in inactive mode and never rejects/skips a run.
- `Forecast.mape` and `RMForecast.mape` are nullable and migrated.
- FG/RM runners persist MAPE without overwriting MAE safety-stock data.
- FG and RM responses expose row-level nullable MAPE.
- RM Forecast displays an always-visible MAPE column with two decimals or `-`.
- Shared gate, API forecast suite, web forecast suite, root check, and root typecheck all pass.
