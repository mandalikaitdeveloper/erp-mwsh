# Forecast FG — frontend integration

Both consumers use `@erp/shared/forecast/forecast.schema`, `@erp/shared/enums` and the pure `@erp/shared/forecast/forecast-period` boundary. No FE wire mirror. [Backend routing, fields and errors](README.md) are authoritative for this module.

## Contracts and transport

| Contract | Consumer |
| --- | --- |
| QueryForecast | List/detail/report start, horizon, filters, pagination, whitelisted sorting and report column IDs |
| RequestForecast | Consumer-derived run/manual/safety/finalize/reset input; strict numeric JSON |
| ResponseForecast | Snake-case quantities, sales history, monthly data, gross versus projected operational quantities |
| ResponseForecastRunStatus | Queued/active/completed/failed, actor-owned job progress/result/error |
| ForecastRunModel enum | Statistical choices only; saved settings choose MODEL/PERCENTAGE engine |

`apiFetch` owns SSR-safe origin/cookie/auth forwarding, refresh-once behavior and response handling. Services do not implement ad-hoc token persistence or component refresh loops. Route loader and hooks share `forecastQueries`/query keys.

## Flow and state boundaries

```mermaid
flowchart LR
  URL[URL period filters search page] --> TableState[Navigation-aware debounce]
  TableState --> Query[Shared queryOptions]
  Query --> List[Rendered FG report]
  Run[Validated run input] --> POST[POST run once]
  POST --> Job[Retained jobId]
  Job --> GET[GET actor-owned status]
  GET --> Completed[Result and cache invalidation]
  GET --> Retry[Transport failure: retry GET or dismiss]
```

- URL navigation updates input/query without echoing an old debounce value. Actual user filter changes reset pagination; initial deep links do not.
- Run form validates the complete generated range, not just the start year. Omitted server horizon defaults to 4; explicit form selection is sent unchanged.
- Transport errors never establish that a worker stopped. Status retry does not enqueue another job. Dismissing the status view does not cancel the job.
- Returned `need_produce` and monthly operational quantities already use selected-period stock projection. Print/CSV must not deduct stock again. Persisted gross demand remains distinct.
- FG and Others CSV menus offer `PURE` (pre-stock gross; MODEL adjustments and PERCENTAGE Growth retained) and `DISPLAY` (table quantities including Need Produce). Send the mode only for exports; it is not a list filter. FG preserves visible column order; Others preserves its monthly CSV shape. Pure omits production fields. Download filenames contain `pure` or `display`.
- CSV request failure uses the existing error UI; pending state prevents duplicate clicks and a subsequent retry is allowed.
- Others PDF builds sorted unique period columns from every row; an empty first row does not erase later rows' monthly values. User text remains escaped.
- General PDF removes FG/Total Selisih M1 KPI cards and prepares the signature from the signed-in user's name, position/role, and division, consistent with BOM.

## Endpoint and error proof

Endpoint success/auth/input matrix is in [README](README.md#routing-and-authorization). List/detail/CSV: 200; run: 202; status: 200. Validation: 422; service business errors: 400; permissions: 401/403; missing/other-actor job: 404; lock/domain conflicts: 409. Component error handling must remain active even when frontend validation passed.

Service and route tests validate actual serialized responses through canonical schemas. A collection JSON check proves only syntax. Browser/request/render proof is tracked in [UIT](../../../../../docs/testing/forecast-fg-settings-remediation-fe-uit.md); user declined browser execution, so no rendered-browser claim is made.

## Source snapshots

The full functional service and five concern-specific hooks below are copied from the implemented source at final verification. Their imported helpers/query factories remain in their linked canonical files; they are documentation examples, not an alternative wire contract.

<!-- verified-source-snapshots -->

### Functional service

Source: `apps/web/src/features/forecast/forecast.service.ts`.

```ts
import { apiFetch, apiFetchBlob } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import {
    QueryForecastSchema,
    ResponseForecastSchema,
    ResponseForecastRunEnqueueSchema,
    ResponseForecastRunStatusSchema,
    ResponseForecastMutationSchema,
    ResponseForecastCountSchema,
    ResponseForecastResetSchema,
    type RequestForecastDTO,
    type QueryForecastDTO,
    type ResponseForecastDTO,
    type ResponseForecastRunEnqueueDTO,
    type ResponseForecastRunStatusDTO,
    type ResponseForecastMutationDTO,
    type ResponseForecastCountDTO,
    type ResponseForecastResetDTO,
} from "@erp/shared/forecast/forecast.schema";

const BASE = "/forecast";

type QueryParams = Record<string, string | number | boolean | null | undefined>;
const toParams = (query: QueryForecastDTO, exportRequest = false): QueryParams => {
    const parsed = QueryForecastSchema.parse(query);
    return {
        search: parsed.search,
        status: parsed.status,
        category_slug: parsed.category_slug,
        size: parsed.size,
        gender: parsed.gender,
        sortBy: parsed.sortBy,
        sortOrder: parsed.sortOrder,
        page: parsed.page,
        take: parsed.take,
        horizon: parsed.horizon,
        start_month: parsed.start_month,
        start_year: parsed.start_year,
        month: parsed.month,
        year: parsed.year,
        is_others: parsed.is_others,
        export_columns: parsed.export_columns,
        ...(exportRequest && parsed.export_mode !== undefined ? { export_mode: parsed.export_mode } : {}),
    };
};

export const list = (params: QueryForecastDTO): Promise<PaginatedResponse<ResponseForecastDTO, QueryForecastDTO>> =>
    apiFetch<PaginatedResponse<ResponseForecastDTO, QueryForecastDTO>>(BASE, { searchParams: toParams(params) })
        .then((response) => ({ ...response, items: ResponseForecastSchema.array().parse(response.items) }));

export const exportCsv = (params: QueryForecastDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/export`, { searchParams: toParams(params, true), headers: { Accept: "text/csv" } });

export const run = (
    body: Pick<RequestForecastDTO, "fg_slug" | "horizon" | "model_used"> &
        Required<Pick<RequestForecastDTO, "start_month" | "start_year">>,
): Promise<ResponseForecastRunEnqueueDTO> =>
    apiFetch<ResponseForecastRunEnqueueDTO>(`${BASE}/run`, { method: "POST", json: body })
        .then((response) => ResponseForecastRunEnqueueSchema.parse(response));

export const getRunStatus = (jobId: string): Promise<ResponseForecastRunStatusDTO> =>
    apiFetch<ResponseForecastRunStatusDTO>(`${BASE}/run/${encodeURIComponent(jobId)}`)
        .then((response) => ResponseForecastRunStatusSchema.parse(response));

export const manualUpdate = (
    body: Required<Pick<RequestForecastDTO, "fg_slug" | "month" | "year">> &
        (
            | {
                  final_forecast: NonNullable<RequestForecastDTO["final_forecast"]>;
                  additional_ratio?: never;
              }
            | {
                  final_forecast?: never;
                  additional_ratio: NonNullable<RequestForecastDTO["additional_ratio"]>;
              }
        ),
): Promise<ResponseForecastMutationDTO> =>
    apiFetch<ResponseForecastMutationDTO>(`${BASE}/manual-update`, { method: "PATCH", json: body }).then((response) => ResponseForecastMutationSchema.parse(response));

export const upsertSafetyRatio = (
    body: Required<Pick<RequestForecastDTO, "fg_slug" | "month" | "year" | "add_ss_ratio">>,
): Promise<ResponseForecastMutationDTO> =>
    apiFetch<ResponseForecastMutationDTO>(`${BASE}/safety-ratio`, { method: "PATCH", json: body }).then((response) => ResponseForecastMutationSchema.parse(response));

export const finalize = (
    body: Required<Pick<RequestForecastDTO, "month" | "year">>,
): Promise<ResponseForecastCountDTO> =>
    apiFetch<ResponseForecastCountDTO>(`${BASE}/finalize`, { method: "PATCH", json: body }).then((response) => ResponseForecastCountSchema.parse(response));

export const finalizeOthers = (
    body: Required<Pick<RequestForecastDTO, "month" | "year">>,
): Promise<ResponseForecastCountDTO> =>
    apiFetch<ResponseForecastCountDTO>(`${BASE}/others/finalize`, { method: "PATCH", json: body }).then((response) => ResponseForecastCountSchema.parse(response));

export const updateOthersSafetyPercentage = (
    body: Required<Pick<RequestForecastDTO, "fg_slug" | "safety_percentage">>,
): Promise<ResponseForecastMutationDTO> =>
    apiFetch<ResponseForecastMutationDTO>(`${BASE}/others/safety-percentage`, { method: "PATCH", json: body }).then((response) => ResponseForecastMutationSchema.parse(response));

export const deleteByPeriod = (
    params: Required<Pick<QueryForecastDTO, "month" | "year">>,
): Promise<ResponseForecastResetDTO> =>
    apiFetch<ResponseForecastResetDTO>(`${BASE}/period`, { method: "DELETE", searchParams: toParams(params) }).then((response) => ResponseForecastResetSchema.parse(response));

export const resetByFg = (
    fg_slug: string,
    params: Required<Pick<QueryForecastDTO, "month" | "year">>,
): Promise<ResponseForecastResetDTO> =>
    apiFetch<ResponseForecastResetDTO>(`${BASE}/reset/${encodeURIComponent(fg_slug)}`, { method: "DELETE", searchParams: toParams(params) }).then((response) => ResponseForecastResetSchema.parse(response));

export const bulkReset = (
    body: Required<Pick<RequestForecastDTO, "fg_slugs" | "month" | "year">>,
): Promise<ResponseForecastResetDTO> =>
    apiFetch<ResponseForecastResetDTO>(`${BASE}/bulk-reset`, { method: "PATCH", json: body }).then((response) => ResponseForecastResetSchema.parse(response));

export const bulkResetOthers = (
    body: Required<Pick<RequestForecastDTO, "fg_slugs" | "month" | "year">>,
): Promise<ResponseForecastResetDTO> =>
    apiFetch<ResponseForecastResetDTO>(`${BASE}/others/bulk-reset`, { method: "PATCH", json: body }).then((response) => ResponseForecastResetSchema.parse(response));
```

### useForecast

Source: `apps/web/src/features/forecast/use.forecast.ts`; imports, route constants and keys remain defined in that module and its query factory.

```ts
export function useForecast(params: QueryForecastDTO) {
    const list = useQuery(forecastQueries.list(params));
    return {
        forecasts: list.data,
        isLoading: list.isLoading,
        isError: list.isError,
        isFetching: list.isFetching,
        refetch: list.refetch,
    };
}
```

### useFormForecastManualUpdate

Source: `apps/web/src/features/forecast/use.forecast.ts`; imports, route constants and keys remain defined in that module and its query factory.

```ts
export function useFormForecastManualUpdate() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecast();
    return useMutation<
        ResponseForecastMutationDTO,
        ApiClientError,
        Required<Pick<RequestForecastDTO, "fg_slug" | "month" | "year">> &
            (
                | {
                      final_forecast: NonNullable<RequestForecastDTO["final_forecast"]>;
                      additional_ratio?: never;
                  }
                | {
                      final_forecast?: never;
                      additional_ratio: NonNullable<RequestForecastDTO["additional_ratio"]>;
                  }
            )
    >({
        mutationKey: ["forecast", "manual-update"],
        mutationFn: (body) => forecastService.manualUpdate(body),
        onSuccess: () => {
            setNotif({ title: "Manual Override", message: "Forecast diperbarui" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal memperbarui forecast" }),
    });
}
```

### useActionRunForecast

Source: `apps/web/src/features/forecast/use.forecast.ts`; imports, route constants and keys remain defined in that module and its query factory.

```ts
export function useActionRunForecast() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const [jobId, setJobId] = useState<string | null>(null);
    const mutation = useMutation<
        ResponseForecastRunEnqueueDTO,
        ApiClientError,
        Pick<RequestForecastDTO, "fg_slug" | "horizon" | "model_used"> &
            Required<Pick<RequestForecastDTO, "start_month" | "start_year">>
    >({
        mutationKey: ["forecast", "run"],
        mutationFn: (body) => forecastService.run(body),
        onSuccess: (data) => {
            setJobId(data.jobId);
            setNotif({ title: "Run Forecast", message: "Forecast run masuk antrean" });
        },
        onError: (err) => setError({ message: err.message || "Gagal menjalankan forecast" }),
    });
    const clearJob = useCallback(() => setJobId(null), []);
    return { ...mutation, jobId, clearJob };
}
```

### useForecastTableState

Source: `apps/web/src/features/forecast/use.forecast.ts`; imports, route constants and keys remain defined in that module and its query factory.

```ts
export function useForecastTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });

    const patch = useCallback(
        (next: Partial<QueryForecastDTO>) =>
            navigate({ search: (prev) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const commitSearch = useCallback((value: string) => {
        void patch({ search: value || undefined, page: 1 });
    }, [patch]);
    const { value: searchInput, setValue: setSearch } = useDebouncedUrlInput(search.search ?? "", commitSearch);

    const sortBy = search.sortBy ?? "code";
    const sortOrder = search.sortOrder ?? "asc";
    const onSort = useCallback(
        (key: string) => {
            const nextSortBy = key as QueryForecastDTO["sortBy"];
            const nextSortOrder =
                sortBy === key && sortOrder === "asc" ? "desc" : "asc";
            patch({ sortBy: nextSortBy, sortOrder: nextSortOrder, page: 1 });
        },
        [sortBy, sortOrder, patch],
    );

    const horizon = search.horizon ?? 4;
    const currentPeriod = getCurrentPeriod();
    const start_month = search.start_month ?? currentPeriod.month;
    const start_year = search.start_year ?? currentPeriod.year;

    const setStatus = useCallback(
        (status: QueryForecastDTO["status"] | null) => patch({ status: status ?? undefined, page: 1 }),
        [patch],
    );
    const setPageSize = useCallback((take: number) => patch({ take, page: 1 }), [patch]);
    const setHorizon = useCallback((horizon: number) => patch({ horizon, page: 1 }), [patch]);
    const setStartPeriod = useCallback(
        (start_month: number, start_year: number) =>
            patch({ start_month, start_year, page: 1 }),
        [patch],
    );

    const queryParams = useMemo<z.infer<typeof QueryForecastSchema>>(
        () => ({
            page: search.page ?? 1,
            take: search.take ?? 25,
            search: search.search ?? undefined,
            sortBy,
            sortOrder,
            horizon: search.horizon ?? 4,
            start_month: search.start_month ?? undefined,
            start_year: search.start_year ?? undefined,
            status: search.status,
            month: search.month,
            year: search.year,
        }),
        [search, sortBy, sortOrder],
    );

    return {
        search: searchInput,
        setSearch,
        sortBy,
        sortOrder,
        onSort,
        status: search.status,
        setStatus,
        queryParams,
        horizon,
        start_month,
        start_year,
        setPage: (p: number) => patch({ page: p }),
        setPageSize,
        setHorizon,
        setStartPeriod,
    };
}
```

### useForecastQuery

Source: `apps/web/src/features/forecast/use.forecast.ts`; imports, route constants and keys remain defined in that module and its query factory.

```ts
export function useForecastQuery(params: QueryForecastDTO) {
    const query = useForecast(params);
    return {
        data: query.forecasts?.items ?? [],
        meta: query.forecasts,
        ...query,
    };
}
```


## Historical percentage parameters

List/detail percent columns follow the selected anchor period. A Percentage row
with `percentage_snapshot_available: true` returns its saved ACUAN/EDAR/SAFETY;
master edits do not change finalized values. ACUAN may legitimately be null and
EDAR/SAFETY may be zero. If the flag is false, render all three values unavailable
instead of displaying master fallback numbers. The shared report builder uses
the same rule for selected-column CSV/PDF. MODEL and responses without the flag
keep their existing percentage-field behavior. No endpoint, request, permission
or error-code changes are introduced.


Unfinalized DRAFT/ADJUSTED Percentage rows display current Master percentages,
including legacy rows without snapshots. Only FINALIZED Percentage rows select
stored parameter history and expose snapshot availability. Filtering another
month selects that month's status/history; table, CSV and PDF share this source.


### Finalize snapshot capture and period button state

PATCH `/finalize` copies the displayed Master ACUAN/EDAR/SAFETY for each
DRAFT/ADJUSTED Percentage row into its snapshot in the same transaction that
locks the period. This also covers drafts created before the snapshot migration.
Run snapshots are draft seeds; finalized percentage history is the Master value
captured at finalization. Already FINALIZED rows are excluded: retry returns
count 0 and does not recapture percentages, quantities or Safety Stock.

GET `/` (including `is_others=true`) now exposes optional `period_finalized`
metadata. It is true only when the period has Forecast rows and no remaining
DRAFT/ADJUSTED row in its finalization scope. General scope includes Others;
Others scope keeps its existing eligibility checks. Search, status filters and
pagination do not narrow this aggregate. The page button shows "Sudah Finalized"
and disables when true; it is also disabled while loading. Existing permissions,
requests and error codes remain unchanged. A single aggregate read adds one
constant database call; CSV exports skip that display-only aggregate.

### Outlet Safety Stock column

`ResponseForecastDTO.safety_stock_outlet` is a nonnegative integer, defaulting to
0 when parsing older responses. Show it as `Safety Stock Outlet` in FG units,
separately from warehouse/Forecast safety stock. The backend owns the fixed 80%
calculation from M−1 Sales; frontend must not calculate it using table rows or
Outlet localStorage preferences. Use report column ID `safety_stock_outlet` for
CSV/PDF. Uploading Sales invalidates Forecast cache; BARDAT does not affect it.
