# Forecast Settings — FG Forecast Active Toggle + AUTO MAE/MAPE Metric + Threshold

**Date:** 2026-08-06
**Branch:** `feature/forecast-settings-active-mape`
**Status:** Draft

## Context

`ForecastSetting` is a singleton row (`id: 1`) shared by both FG and RM forecast,
holding engine config (`forecast_method`, `use_lead_time`, `sales_history_months`,
`safety_window_months`). The Forecast Settings page's "Global & Engine" panel
(`GlobalSettingsPanel`) renders this as a form, plus a static informational list
of the seven forecast models under `FORECAST_MODEL_OPTIONS` when
`forecast_method === "MODEL"` — that list is descriptive only, no value is
persisted per-model (the actual model is chosen per run, in the run dialog, via
`ForecastModelKey` / `runForecastEngine`).

Three new fields are needed on this same settings row:

1. **`fg_forecast_active`** — a boolean flag to mark FG forecast active/non-active.
2. **`auto_selection_metric`** — an enum (`MAE` | `MAPE`) choosing which error
   metric the `AUTO` model branch should compare candidate models by, once that
   comparison is wired up.
3. **`auto_mape_threshold`** — a nullable MAPE % threshold, relevant when the
   model in use is `AUTO` and `auto_selection_metric === "MAPE"`.

**Why a metric choice field at all, and why it's separate from the safety
stock formula:** MAE and MAPE answer different questions and are not
interchangeable in this codebase today.

- **MAE** (`computeMAE` in `forecast.engine.ts`) is already load-bearing —
  `resolveMae` feeds it straight into `safetyStockQty(zValue, mae, leadTimeFactor)`
  (`forecast.formula.utils.ts:26`), the `SS = Z × σ × √LT` formula advertised
  in this same Settings page. MAE's unit is the same as the demand data
  (pcs/unit), which is what that formula requires. **This spec does not touch
  that formula or that unit.**
- **MAPE** is a percentage — useful for comparing forecast accuracy _across_
  FGs of very different sales volume (a MAE of 10 units is excellent for a
  1000-unit/month FG and terrible for a 20-unit/month FG; MAPE normalizes
  that out). Its natural use in this codebase is exactly what `AUTO` needs
  but doesn't have today: comparing which of the 7 base models fits best,
  and optionally rejecting a model whose error is too high
  (`auto_mape_threshold`) — not computing safety stock.

Both metrics can coexist because they serve disjoint purposes: MAE stays the
input to the safety-stock formula (unchanged); MAPE (once wired, in a future
task) would only affect which model `AUTO` picks and whether it's rejected.
Neither displaces the other.

**Scope, explicitly confirmed with the user:** all three fields are added as
persisted settings only. None is wired into any enforcement logic yet — no
gating of forecast runs on `fg_forecast_active`, no MAPE computation, no
`auto_selection_metric`-driven branching, no MAPE-based rejection/fallback in
`runForecastEngine`'s `AUTO` branch, and — because MAPE enforcement is
deferred — no change to `resolveFinalForecast`/`calculateNeedProduce` or any
other part of the safety-stock/final-forecast pipeline. That is all deferred
to a future task. This spec covers: schema, persistence, form UI, and
audit-diff display only.

## Data Model

`apps/api/prisma/schema.prisma` — `ForecastSetting`:

```prisma
enum ForecastAutoMetric {
  MAE
  MAPE
}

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

- `fg_forecast_active`: default `true` (existing rows keep working). No
  `@@index` — singleton row, never filtered/sorted/joined on this column.
- `auto_selection_metric`: new Prisma enum `ForecastAutoMetric` (`MAE` | `MAPE`),
  default `MAE` — matches the metric the engine already computes today
  (`computeMAE`), so existing rows/behavior are unchanged until this field is
  actually read by any enforcement logic (deferred).
- `auto_mape_threshold`: nullable, `Decimal(7,2)` — same precision as
  `ForecastPercentage.value`, range enforced at the Zod layer (`0`–`999.99`),
  default `null` = "no limit set" (confirmed with user). Only meaningful when
  `auto_selection_metric === "MAPE"`; no cross-field DB constraint is added
  for this — enforced at the Zod/UI layer only (see Frontend section).
- New Prisma migration adding the enum and all three columns with the above
  defaults — backward-compatible, no backfill needed.

## Shared Contract (`packages/shared`)

`packages/shared/src/enums.ts` — new enum, alongside the existing
`FORECAST_METHOD`/`ForecastMethodEnumSchema` pair:

```ts
export const FORECAST_AUTO_METRIC = ["MAE", "MAPE"] as const;
export const ForecastAutoMetricEnumSchema = z.enum(FORECAST_AUTO_METRIC);
export type ForecastAutoMetricDTO = z.infer<
  typeof ForecastAutoMetricEnumSchema
>;
```

`packages/shared/src/forecast/settings/settings.schema.ts`:

```ts
export const RequestForecastSettingSchema = z.object({
  forecast_method: ForecastMethodEnumSchema,
  use_lead_time: z.boolean(),
  sales_history_months: z.number().int().min(1).max(12),
  safety_window_months: z.number().int().min(1).max(12),
  fg_forecast_active: z.boolean().default(true),
  auto_selection_metric: ForecastAutoMetricEnumSchema.default("MAE"),
  auto_mape_threshold: z.number().min(0).max(999.99).nullable().default(null),
});
export type RequestForecastSettingDTO = z.input<
  typeof RequestForecastSettingSchema
>;
```

All three new fields use Zod `.default()` rather than being strictly
required. This keeps them **optional on input** (`z.input` — the
`RequestForecastSettingDTO` type) while the parsed/output value is always
defined. Rationale: ~10 existing call sites across BE and FE tests construct
a `RequestForecastSettingDTO` literal without these fields
(`forecast.service.test.ts`, `settings.routes.test.ts`, FE
`settings.service.test.ts`, etc.) — making the fields hard-required would
force unrelated edits to every one of them for no behavioral gain.
`.default()` is backward-compatible: old payloads still parse, new fields
fall back to the same values as the Prisma column defaults.

```ts
export const ResponseForecastSettingSchema = z.object({
  forecast_method: ForecastMethodEnumSchema,
  use_lead_time: z.boolean(),
  sales_history_months: z.number().int().min(1).max(12),
  safety_window_months: z.number().int().min(1).max(12),
  fg_forecast_active: z.boolean(),
  auto_selection_metric: ForecastAutoMetricEnumSchema,
  auto_mape_threshold: z.number().min(0).max(999.99).nullable(),
  updated_by: z.string().nullable(),
  updated_at: z.date(),
});
export type ResponseForecastSettingDTO = z.infer<
  typeof ResponseForecastSettingSchema
>;
```

`packages/shared/src/forecast/settings/history.schema.ts` — `settingsSnapshotSchema`
gets the same three fields, so `SETTINGS`-kind audit snapshots capture them:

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

No new schema files, no new export pairs — this extends the existing
Request/Response pair, the existing `enums.ts` file, and the existing
`SETTINGS` snapshot variant in place.

## Backend Service (`apps/api/.../forecast/settings/settings.service.ts`)

- `settingResponse(row)` — extend the `row` param type and pass-through with
  `fg_forecast_active`, `auto_selection_metric`, and `auto_mape_threshold`.
- `loadSetting` — unchanged; `upsert` already returns the full row, new
  columns ride along once the Prisma column defaults exist.
- `updateGlobalSettings` — extend the `tx.forecastSetting.update({ data: {...} })`
  call with all three new fields (`auto_selection_metric` passed through as
  the Prisma enum value; `auto_mape_threshold` passed as-is, `null` allowed
  through Prisma's nullable `Decimal?`), and extend both `beforeSnapshot` /
  `afterSnapshot` builders with the same three fields so the diff-detection
  (`JSON.stringify` comparison) and `ForecastConfigHistory` record pick up
  changes to any of them.
- No new transaction, no new endpoint, no controller/route change —
  `updateGlobalSettingsHandler` already calls
  `logActivity(c, "UPDATE", "Updated Forecast Settings global configuration")`
  and returns via `ApiResponse.sendSuccess`.

## Frontend (`apps/web/src/features/forecast/settings/`)

### `components/global-settings-panel.tsx`

1. **FG Forecast Active toggle** — new `CheckboxForm` bound to
   `fg_forecast_active`, placed as its own small block above the existing
   "Engine Forecast" section (it's a blanket on/off, independent of
   `MODEL`/`PERCENTAGE`). Label: "FG Forecast Aktif". Helper text: "Non-aktifkan
   untuk menghentikan proses forecast FG. Pengaturan ini belum menghentikan
   proses apa pun — disimpan untuk pemakaian mendatang." Gated by the existing
   `canWrite` disable pattern, same as other fields.

2. **AUTO selection metric + MAPE threshold** — inside the existing
   `FORECAST_MODEL_OPTIONS.map(...)` list, specifically the `<li>` where
   `model.value === "AUTO"`: add a small two-option control (radio pair or
   `SelectForm`, matching the existing MODEL/PERCENTAGE engine-toggle button
   pattern) labeled "Metrik Pemilihan Model" with options "MAE" / "MAPE",
   bound to `auto_selection_metric`. Directly below it, add an
   `InputGroup`/`InputGroupInput` (`type="number"`, `min={0}`, `max={999.99}`,
   `step={0.01}`) with a `%` `InputGroupAddon`, bound to `auto_mape_threshold`,
   placeholder "Tanpa batas" (empty = null), same nullable-empty-string handling
   pattern already used for the growth-percentage inline inputs
   (`growthValues` state converts `""` ↔ `null`). **The threshold input is only
   enabled/relevant when `auto_selection_metric === "MAPE"`** — render it
   always visible (so the field's current value stays legible and editable
   even while `auto_selection_metric === "MAE"`) but note in copy that it only
   applies in MAPE mode; do not hard-disable it, since a user may want to
   pre-fill a threshold before switching metrics. Both controls only render
   when `methodUI === "MODEL"` (existing outer condition) and only inside the
   AUTO list item — neither appears for the other 7 models.

3. `form` (`useForm<RequestForecastSettingDTO>`) `defaultValues` and the
   `form.reset(...)` effect on `setting` load all add `fg_forecast_active`,
   `auto_selection_metric`, and `auto_mape_threshold`.

### `components/history-snapshot-diff.tsx`

`snapshotRows`, `case "SETTINGS"`: add 3 rows so the audit history view shows
before/after for all three fields:

```ts
{ key: "settings:fg-active", label: "FG Forecast", value: snapshot.fg_forecast_active ? "Aktif" : "Nonaktif" },
{ key: "settings:auto-metric", label: "Metrik Pemilihan Model", value: snapshot.auto_selection_metric },
{ key: "settings:mape-threshold", label: "Batas Ambang MAPE", value: snapshot.auto_mape_threshold === null ? MISSING : `${snapshot.auto_mape_threshold}%` },
```

### Advisory note (not blocking)

`global-settings-panel.tsx` is already 518 lines before this change (over the
400-line advisory threshold, F003). This spec adds ~35–40 lines to it (toggle +
metric selector + threshold input). Splitting the component is out of scope
for this task — the user asked for three field additions, not a refactor —
but it's flagged here so the file's growth isn't silently ignored. A future
task should consider extracting the "Model Forecast" info list (and its new
AUTO controls) into its own sub-component.

## Testing

- **BE** `apps/api/src/test/forecast/settings/settings.service.test.ts`:
  `updateGlobalSettings` persists `fg_forecast_active` / `auto_selection_metric`
  / `auto_mape_threshold` (including setting `auto_mape_threshold` back to
  `null` and switching `auto_selection_metric` between `MAE`/`MAPE`), and the
  resulting `ForecastConfigHistory` snapshot diff includes all three fields
  when changed.
- **Shared** `packages/shared/src/forecast/settings/settings.schema.test.ts`:
  `auto_mape_threshold` range validation (`0`–`999.99`, rejects negative,
  rejects `> 999.99`, accepts `null`); `fg_forecast_active` boolean coercion;
  `auto_selection_metric` accepts `"MAE"`/`"MAPE"`, rejects any other string.
- **FE** `apps/web/src/test/forecast/settings/components/global-settings-panel.test.tsx`:
  toggle renders and submits `fg_forecast_active`; AUTO metric control renders
  only inside the AUTO list item when `methodUI === "MODEL"`, defaults to
  `MAE`, submits `MAPE` when switched; MAPE threshold input submits a numeric
  value and submits `null` when cleared.
- **FE** `apps/web/src/test/forecast/settings/components/history-snapshot-diff.test.tsx`:
  new SETTINGS rows render for all three fields, before/after formatting
  matches (`Aktif`/`Nonaktif`, `MAE`/`MAPE`, `<value>%`/`—`).
- **FE** `use.settings.test.tsx`: update only if it asserts the full
  `RequestForecastSettingDTO`/`ResponseForecastSettingDTO` shape.

## SOP Compliance — Backend (`docs/conventions/sop-design-rules.md`)

| Rule (ID)                                                        | Applies? | How the design satisfies it                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1)        | yes      | All three new fields (plus the new `ForecastAutoMetricEnumSchema` enum) added to `packages/shared` — the existing `RequestForecastSettingSchema`/`ResponseForecastSettingSchema` and `enums.ts`; BE module file continues to only re-export, no local `z.object`. |
| Schema 4-pair + Iron Law (R005)                                  | N/A      | Extends an existing Request/Response pair in place; no new schema pair, no derived `RequestCreate*`/`RequestUpdate*` export added.                                                                                                                                |
| Mutation handler logActivity (R002)                              | yes      | Existing `updateGlobalSettingsHandler` already calls `logActivity`; unchanged, still fires on this same handler.                                                                                                                                                  |
| ≥2 mutations → $transaction (R003)                               | yes      | Existing `updateGlobalSettings` already wraps its update + history-insert in `prisma.$transaction`; the three new fields ride the same transaction, no new mutation call added.                                                                                   |
| Single mutation try/catch (R007)                                 | yes      | Existing `isPrismaUniqueError` retry wrapper around `persist()` is unchanged and still covers the (single) `forecastSetting.update` call.                                                                                                                         |
| ApiResponse not c.json (R004)                                    | yes      | Unchanged — `updateGlobalSettingsHandler` still returns via `ApiResponse.sendSuccess`.                                                                                                                                                                            |
| Route default export (R006)                                      | N/A      | No route file changes.                                                                                                                                                                                                                                            |
| DB-isolation — only service touches prisma (D1)                  | yes      | Only `settings.service.ts` reads/writes `forecastSetting`; no new prisma import elsewhere.                                                                                                                                                                        |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | N/A      | No new files, no new imports across layers.                                                                                                                                                                                                                       |
| Index design (backend-database)                                  | yes      | No `@@index`/`@unique` added — neither new column is used in `where`/`orderBy`/join (singleton row keyed by `id: 1`).                                                                                                                                             |
| Raw SQL safety (backend-service §B)                              | N/A      | No raw SQL touched by this change.                                                                                                                                                                                                                                |
| HTTP status codes (backend-controller-routes)                    | N/A      | No status-code behavior changes — existing 200 on update is unchanged.                                                                                                                                                                                            |
| Type safety — no any, Record<string, any>, bare Function (R001)  | yes      | New fields are typed via Zod inference (`boolean`, `"MAE" \| "MAPE"`, `number \| null`); no `any`/`unknown` introduced.                                                                                                                                           |
| Testing — unit + integration (backend-testing)                   | yes      | `settings.service.test.ts` extended per Testing section above (persistence + snapshot diff for all three fields).                                                                                                                                                 |
| Import pipeline (backend-import-pipeline)                        | N/A      | Not an import feature.                                                                                                                                                                                                                                            |
| Export CSV (backend-export-csv)                                  | N/A      | Not an export feature.                                                                                                                                                                                                                                            |

## SOP Compliance — Frontend (`docs/conventions/frontend-sop-design-rules.md`)

| Rule (ID)                                                               | Applies?           | How the design satisfies it                                                                                                                                                                                                              |
| ----------------------------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes                | New form field types come from the shared `RequestForecastSettingDTO`; no `any`/casts introduced.                                                                                                                                        |
| Return type `unknown` — use specific DTO (F006)                         | N/A                | No new exported function with a broad return type; `settings.service.ts` (FE) functions are unchanged (still parse into `ResponseForecastSettingDTO`).                                                                                   |
| Mutation-hook naming (F002)                                             | yes                | No new hook — reuses existing `useFormSettingsGlobal` (already `useForm*`-named) for the extended payload.                                                                                                                               |
| Component ≤400 lines (F003, advisory)                                   | flagged, not fixed | `global-settings-panel.tsx` is already 518 lines pre-change; this adds ~35–40 lines. Documented as an advisory follow-up (see "Advisory note" above), not addressed in this task per user's requested scope.                             |
| useMutation explicit generic (F004)                                     | yes                | `useFormSettingsGlobal`'s existing `useMutation<ResponseForecastSettingDTO, ApiClientError, RequestForecastSettingDTO>` generic already covers the extended DTO — no change needed to the hook itself.                                   |
| No schema mirror — import from @erp/shared (F005, BLOCKING)             | yes                | Both fields live only in `@erp/shared`'s `settings.schema.ts`; FE imports the type/schema directly, no local mirror.                                                                                                                     |
| No cross-feature .service.ts import (FS1)                               | N/A                | No cross-feature import introduced.                                                                                                                                                                                                      |
| Layer direction (FL1-FL3)                                               | yes                | Change stays within `schema (@erp/shared) → service → queries → hooks → components` direction; `global-settings-panel.tsx` (component layer) only consumes existing `use.settings.ts` hooks, doesn't reach into service/schema directly. |
| Leaf-prefix naming (FN1)                                                | N/A                | No new files added.                                                                                                                                                                                                                      |

## Out of Scope (explicit)

- Gating any FG forecast run (bulk or per-FG) on `fg_forecast_active`.
- Reading `auto_selection_metric` anywhere — `runForecastEngine`'s `AUTO`
  branch keeps its current heuristic (`nonZeroCount`-based model choice,
  `forecast.engine.ts:221-230`); it does not yet compare models by MAE or
  MAPE, and does not yet read this new field to decide which metric to use
  once that comparison exists.
- Using `auto_mape_threshold` inside `runForecastEngine`'s `AUTO` branch to
  reject/fallback a model based on computed MAPE.
- Computing MAPE at all in the engine (currently only MAE is computed via
  `computeMAE`; MAPE is a distinct metric — none of the `EngineResult` shapes
  return it today).
- **Any change to the safety-stock or final-forecast pipeline.** Specifically:
  `resolveMae`, `safetyStockQty` (the `SS = Z × MAE × leadTimeFactor` formula),
  `safetyStockRatio`, `resolveFinalForecast`, and `calculateNeedProduce`
  (`forecast.formula.utils.ts`) are **not touched** by this spec and keep
  using MAE exactly as they do today, regardless of what
  `auto_selection_metric` is set to. A "MAPE mode disables safety stock and
  final_forecast becomes raw base_forecast" behavior was raised while
  discussing this spec and rejected for this task — it would be a production
  calculation change (altering `need_produce`, i.e. procurement quantities)
  and needs its own dedicated design, not a settings-field addition. If that
  behavior is wanted later, it is a new spec, not an extension of this one.

All of the above are explicitly deferred by the user to a future task; this
spec's three fields (`fg_forecast_active`, `auto_selection_metric`,
`auto_mape_threshold`) exist purely as persisted settings today, read by
nothing.
