# Forecast FG Percentage Parameter Columns

Design approved by user: “Oke setuju kita coba execute”.
Branch: `feature/forecast-percentages`; preserve existing seed and Growth UI work.

## Outcome and scope

When `fg_forecast_active` is true and `forecast_method` is `PERCENTAGE`,
the Forecast FG table displays three read-only columns immediately after Nama FG:
`%EDAR`, `%ACUAN`, `%SAFETY`. Each value is the current persisted FG parameter,
including before any forecast run. Zero displays `0%`; nullable Acuan displays
`—`. Keep up to two decimal places without unnecessary trailing zeros.

In percentage mode these columns replace the existing System/Manual safety
ratio column. MODEL keeps its existing columns and ratio adjustment behavior;
inactive Forecast FG keeps its existing audit columns. Monthly Growth beneath
month labels remains preserved. Forecast calculations and stored values do not
change. CSV, print, parameter editing, RM Forecast and seeder are outside scope.

User additionally requested compact Forecast rows with a screenshot. Keep Growth
under the month, set explicit tight line heights and gaps, reduce the forecast
value box from 36px to 28px, and reduce table cell vertical padding for this
table only. Preserve hover details, focus behavior and numeric readability.

## Data contract and flow

The existing `FinishGoodForecastParam` model contains all three values.
No migration, new index, database reset or new endpoint is required.
Extend the canonical `ResponseForecastSchema` in `@erp/shared` with:

| Wire field | Source | Missing parameter row |
| --- | --- | --- |
| `distribution_percentage` | FG parameter, Decimal(5,2) | `0` |
| `reference_distribution_percentage` | FG parameter, nullable Decimal(5,2) | `null` |
| `safety_percentage` (existing) | FG parameter, Decimal(5,2) | `0` |

New fields are required in the updated response; Acuan is nullable. Use numeric
JSON values, never numeric strings or a second ×100 conversion. Match persisted
nonnegative Decimal(5,2) bounds (0..999.99), rather than enforcing settings-form
0..200 limits on legacy response data. Strict finite validation belongs in the
shared schema. Existing Forecast GET list/detail endpoints and auth remain.

Add reference percentage to `FG_SELECT`, then map both percentages once in
`buildForecastResponse`. The same mapper serves list/detail. No extra queries,
group lookups or frontend wire-schema mirror. Existing FE service parses the
updated shared response. Pass a presentation flag derived from the same active
percentage setting already used for Growth; hide the old safety ratio column
only in this mode. Isolate the three new columns in a small neighboring file
so the existing columns file remains within the 400-line advisory limit.

## Edge cases and verification

Test nonzero decimal percentages, zero, null Acuan and absent FG parameters.
Verify shared response validation retains the new fields and rejects strings,
nonfinite values and values outside stored decimal bounds. Verify real service
list and detail responses parse using the shared schema, including Acuan null.
Existing frontend tests cover active/inactive modes and persisted MODEL versus
PERCENTAGE adjustment behavior; update fixtures to the strict response shape.
Verify percentage columns, order and replacement of the ratio column, MODEL
behavior and explicit zero/null rendering. No placeholder presentation TDD.

Run scoped tests plus shared/API/web gates and applicable builds. Prior user
preference declined browser verification; preserve that preference and report
browser verification as skipped unless the user changes it. Test-database
integration checks can reset fixtures through preload: restore the authorized
two-family test seed and reconcile it after all modifying tests, without
resetting dev. Review and security evidence cover only this additional scope.

## SOP Compliance — Backend

| Rule | Applies? | Satisfaction |
| --- | --- | --- |
| Shared schemas only, existing export pairs (R005/CS1) | Yes | Extend canonical response and existing inferred DTO; BE re-export unchanged. |
| Mutation logging (R002) | N/A | No mutation handler change. |
| Multi-write transactions (R003) | N/A | Read projection only. |
| Single mutation error mapping (R007) | N/A | No application mutation. |
| ApiResponse (R004) | Existing | Controller unchanged. |
| Route default export (R006) | Existing | Routes unchanged. |
| DB isolation (D1) | Yes | Extend service select; mapper receives typed data. |
| Layers/naming/cycles (L1-L3/N1-N2/B1/C1-C2/S1) | Yes | Keep existing internal shared select/mapper structure. |
| Index design | N/A | No model, filter, join or ordering change. |
| Raw SQL safety | N/A | No raw SQL change. |
| HTTP status | Existing | GET behavior/status/auth unchanged. |
| Type safety (R001) | Yes | Prisma-generated SelectedFG and shared DTO, no forced casts. |
| Strict numeric schema (R009/F007) | Yes | Finite numbers; no coercion. |
| Tests | Yes | Shared contract, mapper edge cases, service list/detail parse. |
| Import pipeline | N/A | No upload or queue change. |
| CSV | N/A | Export outside this UI scope. |

## SOP Compliance — Frontend

| Rule | Applies? | Satisfaction |
| --- | --- | --- |
| Type safety (F001) | Yes | Shared ResponseForecastDTO throughout, no casts. |
| Specific return type (F006) | Yes | ColumnDef<ResponseForecastDTO> array. |
| Mutation-hook naming (F002) | N/A | No new mutation. |
| Component size (F003, advisory) | Yes | Small separate percentage-column factory. |
| Mutation generics (F004) | N/A | No mutation hook change. |
| Shared schema imports (F005) | Yes | No FE contract mirror. |
| No coercion (F007) | Yes | Display numeric API values only. |
| Cross-feature services (FS1) | N/A | No service import change. |
| Layer direction (FL1-FL3) | Yes | UI imports shared DTO and neighboring UI factory. |
| Leaf-prefix naming (FN1) | Yes | Existing forecast feature directory. |

## Acceptance

- Three correctly labeled columns after Nama FG in active Percentages only.
- Safety is FG safety percentage, never the computed system/manual ratio.
- Display values preserve decimals, zeros and nullable Acuan.
- Strict list/detail responses provide the persisted parameter values.
- Existing MODEL, inactive, Growth and seed work remain preserved.
- Fresh verification and limitations recorded; no production writes.
