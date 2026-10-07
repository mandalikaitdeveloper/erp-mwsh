# Forecast FG Others — Frontend Integration Contract

The canonical DTO source is `@erp/shared/forecast/forecast.schema`; import it directly. The existing Forecast feature service and query/hooks are extended for this page. This contract covers only the FG Others flow; RM Others remains separate.

## Endpoints

| Method | Path | Permission | Status | Use |
|---|---|---|---:|---|
| GET | `/api/app/forecast?is_others=true` | `forecast:read` | 200 | List Others FG rows |
| GET | `/api/app/forecast/export?is_others=true` | `forecast:read` | 200 | Export filtered rows |
| PATCH | `/api/app/forecast/manual-update` | `forecast:adjust` | 200 | Set a month’s base forecast; server calculates safety reserve and propagates 11 future periods |
| PATCH | `/api/app/forecast/others/safety-percentage` | `forecast:adjust` | 200 | Save FG safety percentage and recompute non-finalized Others periods |
| PATCH | `/api/app/forecast/others/finalize` | `forecast:finalize` | 200 | Finalize only eligible FG Others rows for a month/year |
| PATCH | `/api/app/forecast/others/bulk-reset` | `forecast:adjust` | 200 | Reset selected FG Others from the start period forward; past/finalized rows remain |

Do not use `PATCH /api/app/forecast/finalize` from the Others page: that existing general FG endpoint finalizes all FG forecasts in the period.

## Shared schema and service contract

Use `QueryForecastDTO`, `RequestForecastDTO`, `ResponseForecastSchema`, `ResponseForecastMutationSchema`, and `ResponseForecastCountSchema` from the shared schema. Shared forecast status/model/trend enums are the only enum source. `is_others` is query-string encoded by the existing `QueryForecastSchema`; preserve it when paging, sorting, refetching, and exporting.

The service additions follow the existing functional service pattern (`apiFetch`, bearer auth, parse the response with the corresponding shared schema):

```ts
export const updateOthersSafetyPercentage = (
  body: Required<Pick<RequestForecastDTO, "fg_slug" | "safety_percentage">>,
): Promise<ResponseForecastMutationDTO> =>
  apiFetch<ResponseForecastMutationDTO>(`${BASE}/others/safety-percentage`, {
    method: "PATCH",
    json: body,
  }).then((response) => ResponseForecastMutationSchema.parse(response));

export const finalizeOthers = (
  body: Required<Pick<RequestForecastDTO, "month" | "year">>,
): Promise<ResponseForecastCountDTO> =>
  apiFetch<ResponseForecastCountDTO>(`${BASE}/others/finalize`, {
    method: "PATCH",
    json: body,
  }).then((response) => ResponseForecastCountSchema.parse(response));
```

Manual edits use the existing `manualUpdate` service with `final_forecast`; the safety percentage service is distinct from the existing per-period safety-ratio endpoint.

## Query and mutation behavior

- READ: use the existing Forecast list query with `is_others: true`; query keys must include the full normalized query so regular/others caches do not collide.
- WRITE: manual edit and safety-percentage mutations invalidate the Others forecast list/export-derived UI and refresh displayed periods after success.
- ACTION: Others finalize calls `finalizeOthers`, not general `finalize`; invalidate forecast lists after completion.
- ACTION: Others bulk reset calls the dedicated Others endpoint with `{ fg_slugs, month, year }`; invalidate both Others and regular forecast namespaces after completion.
- TABLE STATE: keep `is_others=true` invariant in page search params even when other query state changes.
- QUERY WRAPPER: route loader/page uses the shared forecast query options and parses results using `ResponseForecastSchema`.

```mermaid
flowchart TD
    Route[Forecast Others route] --> Query[Forecast list query with is_others=true]
    Query --> Table[Others FG forecast table]
    Table --> Edit[Manual base edit]
    Edit -->|PATCH manual-update| API[Forecast API]
    Table --> Safety[Edit % Safety]
    Safety -->|PATCH others/safety-percentage| API
    Table --> Finalize[Finalize month]
    Finalize -->|PATCH others/finalize| API
    API --> Invalidate[Invalidate forecast query keys]
    Invalidate --> Query
```

## Business and error cases

- Manual base edit calculates the FG Others safety reserve from direct issuance history over `ForecastSetting.safety_window_months`, then propagates the base to at most 11 following months as DRAFT. Existing ADJUSTED and FINALIZED months are not overwritten; the edited month is actionable, while propagated DRAFT months are not actionable.
- Safety percentage is stored on the FG forecast parameter and recomputes only non-finalized periods. Finalized values remain unchanged.
- `need_produce` is server-owned: `max(0, final_forecast + safety_reserve - current_stock)` for actionable rows; DRAFT propagation retains zero.
- A regular FG submitted to the safety-percentage endpoint returns 400. A non-existent/deleted FG returns 404. Missing permission returns 403. See [backend scope error catalog](README.md#error-catalog).
- The general FG finalize endpoint is intentionally not interchangeable with Others finalize.

## UI hand-off

The frontend follows the shared schema and endpoint table above. A separate UAT/browser checklist was intentionally not created per user request.

## Report exports

Forecast Others forwards visible data-column IDs as `export_columns` to the
existing Forecast CSV endpoint, alongside `is_others=true` and current query
filters. Safety Stock uses `safety_stock`, matching the shared report mapper.
PDF uses the same selected column order with explicit horizon periods and
signed-in preparer identity. `JML FC` displays the API's `total_demand`.
CSV includes all filtered rows; PDF includes the current page, as in General.

## Immutable finalized periods

Finalize now publishes a scope-wide period snapshot. Saved context overrides current mode/windows; later anchor periods remain writable. See [history contract](../history/frontend-integration.md) for requests, scoped permissions, provenance, legacy behavior and recovery. Ordinary archived reads/exports use saved values; malformed or incomplete archives never fall back to current calculations.
