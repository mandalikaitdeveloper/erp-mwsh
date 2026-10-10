# Forecast Settings — frontend integration

Import canonical modules directly: `@erp/shared/forecast/settings/{settings,group,percentage,bootstrap,history,fg-option}.schema`, plus enums from `@erp/shared`. Request JSON uses strict numbers/booleans; form inputs convert before transport. No local Request/Response/Param mirrors. [Backend contract](README.md) owns routing and error definitions.

## Field mapping and permissions

| Field/state | Frontend requirement |
| --- | --- |
| `forecast_method`, `fg_forecast_active` | Saved engine/activation, distinct from draft engine selection and a run's statistical model |
| `sales_history_months`, `safety_window_months` | 1–12, zero months included in applicable averaging windows |
| `outlet_service_level` | One of the shared `SAFETY_STOCK_SERVICE_LEVELS` (default 80); the Z used for Outlet Safety Stock in Forecast FG, RM planning and BOM |
| `use_lead_time` | MODEL safety factor; does not change PERCENTAGE safety |
| `auto_selection_metric`, `auto_mape_threshold` | Current active/inactive contract; active FG threshold is null |
| Group `version` | Capture with draft name/members; never substitute background-refreshed version |
| ACUAN, EDAR, structure | Separate matching BE field permissions; frontend gates remain UX |
| Growth `value` | At most two decimals, -100..999.99; null delete, zero configured; duplicate months rejected |
| History filters | URL owns page, actor/entity/action/date/group filters; refresh/deep links preserve page |

## Flow

```mermaid
flowchart LR
  Server[Shared query response] --> Baseline[Draft and baseline version]
  Baseline --> Edit[User edits]
  Edit --> Save[Validated permission-gated save]
  Save --> Success[Reset complete own baseline and invalidate queries]
  Save --> Conflict[Keep draft and display conflict]
  Refetch[Background update] --> Dirty{Draft dirty?}
  Dirty -->|No| Baseline
  Dirty -->|Yes| Preserve[Preserve edits; explicit reload]
```

Group stale saves return 409 and retain the draft. Global background refresh does not unconditionally reset dirty input or silently change draft engine callbacks. Explicit reload replaces the whole draft; successful own save updates its baseline. Failed saves preserve edits.

Groups/history use navigation-aware debounce: initial page 3 remains page 3; only an actual user filter change resets page. Back/forward synchronizes input, URL and query without writing a stale value over the URL.

## Transport, queries, errors and verification

The functional Settings service uses existing SSR-safe `apiFetch`; shared response schemas parse the actual wire payload. `settingsQueries` is the one queryOptions factory for loaders/hooks. Writes invalidate relevant global/groups/Growth/history keys; no per-member fetch or duplicate query-key implementation is introduced.

Endpoint matrix: [README](README.md#routing-and-authorization). Reads/updates/deletes/preview/history clear return 200; group create/bootstrap confirm return 201. Canonical invalid input is 422; business errors 400; missing group 404; version/ownership/stale bootstrap conflicts 409; route and field rejection 401/403. Error UI uses existing client error helpers and does not assume that local form validation is authorization.

[UIT](../../../../../../docs/testing/forecast-fg-settings-remediation-fe-uit.md) records browser execution declined by the user. Existing UI and meaningful state integration tests remain required; build success is not visual proof. No Postman cloud operation is performed.

## Source snapshots

Full service and five concern-specific hooks are copied from implemented source after verification. Imports refer to the existing query factories, cache keys, error store and shared contracts; these snippets are examples, not a second schema implementation.

<!-- verified-source-snapshots -->

### Functional service

Source: `apps/web/src/features/forecast/settings/settings.service.ts`.

```ts
import { apiFetch } from "@/lib/api";
import { z } from "zod";
import type { PaginatedResponse } from "@erp/shared";
import { ResponseForecastSettingSchema } from "@erp/shared/forecast/settings/settings.schema";
import type {
    RequestForecastSettingDTO,
    ResponseForecastSettingDTO,
} from "@erp/shared/forecast/settings/settings.schema";
import {
    QueryForecastGroupSchema,
    ResponseForecastGroupSchema,
    ResponseForecastGroupSummarySchema,
} from "@erp/shared/forecast/settings/group.schema";
import type {
    QueryForecastGroupDTO,
    RequestForecastGroupDTO,
    ResponseForecastGroupDTO,
    ResponseForecastGroupSummaryDTO,
} from "@erp/shared/forecast/settings/group.schema";
import {
    QueryForecastFgOptionSchema,
    ResponseForecastFgOptionSchema,
} from "@erp/shared/forecast/settings/fg-option.schema";
import type {
    QueryForecastFgOptionDTO,
    ResponseForecastFgOptionDTO,
} from "@erp/shared/forecast/settings/fg-option.schema";
import {
    ResponseForecastBootstrapConfirmSchema,
    ResponseForecastBootstrapSchema,
} from "@erp/shared/forecast/settings/bootstrap.schema";
import type {
    RequestForecastBootstrapDTO,
    RequestForecastBootstrapCandidateDTO,
    ResponseForecastBootstrapDTO,
    ResponseForecastBootstrapConfirmDTO,
} from "@erp/shared/forecast/settings/bootstrap.schema";
import { ResponseForecastPercentageSchema } from "@erp/shared/forecast/settings/percentage.schema";
import type {
    QueryForecastPercentageDTO,
    RequestForecastPercentageDTO,
    ResponseForecastPercentageDTO,
} from "@erp/shared/forecast/settings/percentage.schema";
import {
    QueryForecastHistorySchema,
    ResponseForecastHistorySchema,
} from "@erp/shared/forecast/settings/history.schema";
import type {
    QueryForecastHistoryDTO,
    RequestForecastHistoryClearDTO,
    ResponseForecastHistoryDTO,
} from "@erp/shared/forecast/settings/history.schema";
import {
    ResponseForecastCountSchema,
    type ResponseForecastCountDTO,
} from "@erp/shared/forecast/forecast.schema";
import {
    ResponseForecastMutationSchema,
    type ResponseForecastMutationDTO,
} from "@erp/shared/forecast/forecast.schema";

const BASE = "/forecast/settings";

type SearchParams = Record<string, string | number | boolean | null | undefined>;

const StrictResponseQuerySchema = z.record(z.string(), z.unknown())
    .superRefine((value, ctx) => {
        for (const field of ["page", "take"] as const) {
            if (!(field in value)) {
                ctx.addIssue({ code: "custom", path: [field], message: `${field} wajib ada` });
            } else if (typeof value[field] !== "number") {
                ctx.addIssue({ code: "custom", path: [field], message: `${field} harus number` });
            }
        }
    });

const parseResponseQuery = <T>(data: unknown, canonicalSchema: z.ZodType<T>): T => {
    const rawQuery = StrictResponseQuerySchema.parse(data);
    return canonicalSchema.parse(rawQuery);
};

const parsePage = <T, Q extends object>(
    data: unknown,
    itemParser: z.ZodType<T>,
    queryParser: (query: unknown) => Q,
): PaginatedResponse<T, Q> => {
    const page = z.object({
        items: z.array(itemParser),
        total: z.number().int().nonnegative(),
        page: z.number().int().positive(),
        take: z.number().int().min(1).max(100),
        query: z.unknown(),
    }).strict().parse(data);
    return { ...page, query: queryParser(page.query) };
};

/* ─── GLOBAL SETTINGS ───────────────────────────────────────────────────────── */

export const getGlobalSettings = async (): Promise<ResponseForecastSettingDTO> =>
    ResponseForecastSettingSchema.parse(await apiFetch<ResponseForecastSettingDTO>(`${BASE}`));

export const updateGlobalSettings = async (
    body: RequestForecastSettingDTO,
): Promise<ResponseForecastSettingDTO> =>
    ResponseForecastSettingSchema.parse(
        await apiFetch<ResponseForecastSettingDTO>(`${BASE}`, { method: "PUT", json: body }),
    );

/* ─── FG GROUPS ─────────────────────────────────────────────────────────────── */

export const listGroups = async (
    params: z.input<typeof QueryForecastGroupSchema> = {},
): Promise<PaginatedResponse<ResponseForecastGroupSummaryDTO, QueryForecastGroupDTO>> => {
    const parsed = QueryForecastGroupSchema.parse(params);
    const data = await apiFetch<PaginatedResponse<ResponseForecastGroupSummaryDTO, QueryForecastGroupDTO>>(
        `${BASE}/groups`,
        { searchParams: parsed as SearchParams },
    );
    return parsePage(data, ResponseForecastGroupSummarySchema, (query) =>
        parseResponseQuery(query, QueryForecastGroupSchema));
};

export const getGroup = async (id: string): Promise<ResponseForecastGroupDTO> =>
    ResponseForecastGroupSchema.parse(
        await apiFetch<ResponseForecastGroupDTO>(`${BASE}/groups/${encodeURIComponent(id)}`),
    );

export const createGroup = async (
    body: Omit<RequestForecastGroupDTO, "version">,
): Promise<ResponseForecastGroupDTO> =>
    ResponseForecastGroupSchema.parse(
        await apiFetch<ResponseForecastGroupDTO>(`${BASE}/groups`, { method: "POST", json: body }),
    );

export const updateGroup = async (
    id: string,
    body: RequestForecastGroupDTO & Required<Pick<RequestForecastGroupDTO, "version">>,
): Promise<ResponseForecastGroupDTO> =>
    ResponseForecastGroupSchema.parse(
        await apiFetch<ResponseForecastGroupDTO>(`${BASE}/groups/${encodeURIComponent(id)}`, {
            method: "PUT",
            json: body,
        }),
    );

export const deleteGroup = async (id: string): Promise<ResponseForecastMutationDTO> =>
    ResponseForecastMutationSchema.parse(
        await apiFetch<ResponseForecastMutationDTO>(`${BASE}/groups/${encodeURIComponent(id)}`, {
            method: "DELETE",
        }),
    );

/* ─── FG OPTIONS ────────────────────────────────────────────────────────────── */

export const listFgOptions = async (
    params: z.input<typeof QueryForecastFgOptionSchema> = {},
): Promise<PaginatedResponse<ResponseForecastFgOptionDTO, QueryForecastFgOptionDTO>> => {
    const parsed = QueryForecastFgOptionSchema.parse(params);
    const data = await apiFetch<PaginatedResponse<ResponseForecastFgOptionDTO, QueryForecastFgOptionDTO>>(
        `${BASE}/fg-options`,
        { searchParams: parsed as SearchParams },
    );
    return parsePage(data, ResponseForecastFgOptionSchema, (query) =>
        parseResponseQuery(query, QueryForecastFgOptionSchema));
};

/* ─── BOOTSTRAP ─────────────────────────────────────────────────────────────── */

export const previewBootstrap = async (
    body: RequestForecastBootstrapDTO,
): Promise<ResponseForecastBootstrapDTO> =>
    ResponseForecastBootstrapSchema.parse(
        await apiFetch<ResponseForecastBootstrapDTO>(`${BASE}/groups/bootstrap-preview`, {
            method: "POST",
            json: body,
        }),
    );

export const confirmBootstrap = async (
    body: { groups: RequestForecastBootstrapCandidateDTO[]; reason?: string },
): Promise<ResponseForecastBootstrapConfirmDTO> =>
    ResponseForecastBootstrapConfirmSchema.parse(
        await apiFetch<ResponseForecastBootstrapConfirmDTO>(`${BASE}/groups/bootstrap-confirm`, {
            method: "POST",
            json: body,
        }),
    );

/* ─── PERCENTAGES ───────────────────────────────────────────────────────────── */

export const getPercentages = async (
    params: QueryForecastPercentageDTO,
): Promise<ResponseForecastPercentageDTO[]> =>
    ResponseForecastPercentageSchema.array().parse(
        await apiFetch<ResponseForecastPercentageDTO[]>(`${BASE}/percentages`, {
            searchParams: params as SearchParams,
        }),
    );

export const updatePercentages = async (
    body: RequestForecastPercentageDTO,
): Promise<ResponseForecastPercentageDTO[]> =>
    ResponseForecastPercentageSchema.array().parse(
        await apiFetch<ResponseForecastPercentageDTO[]>(`${BASE}/percentages`, {
            method: "PUT",
            json: body,
        }),
    );

/* ─── HISTORY ───────────────────────────────────────────────────────────────── */

export const listHistory = async (
    params: z.input<typeof QueryForecastHistorySchema> = {},
): Promise<PaginatedResponse<ResponseForecastHistoryDTO, QueryForecastHistoryDTO>> => {
    const parsed = QueryForecastHistorySchema.parse(params);
    const data = await apiFetch<PaginatedResponse<ResponseForecastHistoryDTO, QueryForecastHistoryDTO>>(
        `${BASE}/history`,
        { searchParams: parsed as SearchParams },
    );
    return parsePage(data, ResponseForecastHistorySchema, (query) =>
        parseResponseQuery(query, QueryForecastHistorySchema));
};

/* ─── CLEAR HISTORY ─────────────────────────────────────────────────────────── */

export const clearHistory = async (
    body: RequestForecastHistoryClearDTO,
): Promise<ResponseForecastCountDTO> =>
    ResponseForecastCountSchema.parse(
        await apiFetch<ResponseForecastCountDTO>(`${BASE}/history/clear`, { method: "POST", json: body }),
    );
```

### useGlobalSettings

Source: `apps/web/src/features/forecast/settings/use.settings.ts`; imports, route constants and keys remain defined in that module and its query factory.

```ts
export function useGlobalSettings() {
    return useQuery(settingsQueries.global());
}
```

### useFormSettingsGlobal

Source: `apps/web/src/features/forecast/settings/use.settings.ts`; imports, route constants and keys remain defined in that module and its query factory.

```ts
export function useFormSettingsGlobal() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    const mutation = useMutation<ResponseForecastSettingDTO, ApiClientError, RequestForecastSettingDTO>({
        mutationFn: (body) => settingsService.updateGlobalSettings(body),
        onSuccess: () => {
            setNotif({ title: "Pengaturan Forecast", message: "Pengaturan global berhasil disimpan" });
            qc.invalidateQueries({ queryKey: settingsKeys.global(), type: "all" });
            invalidateForecastData(qc);
            qc.invalidateQueries({ queryKey: [...settingsKeys.all, "history"], type: "all" });
        },
        onError: (err) => setError({ message: err.message || "Gagal menyimpan pengaturan global" }),
    });

    return mutation;
}
```

### useActionSettingsBootstrap

Source: `apps/web/src/features/forecast/settings/use.settings.ts`; imports, route constants and keys remain defined in that module and its query factory.

```ts
export function useActionSettingsBootstrap() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    const preview = useMutation<
        ResponseForecastBootstrapDTO,
        ApiClientError,
        { search?: string }
    >({
        mutationFn: (body) => settingsService.previewBootstrap(body),
        onError: (err) => setError({ message: err.message || "Gagal memuat saran grup" }),
    });

    const confirm = useMutation<
        ResponseForecastBootstrapConfirmDTO,
        ApiClientError,
        { groups: RequestForecastBootstrapCandidateDTO[]; reason?: string }
    >({
        mutationFn: (body) => settingsService.confirmBootstrap(body),
        onSuccess: () => {
            setNotif({ title: "Konfirmasi Bootstrap", message: "Grup berhasil dibuat dari saran" });
            qc.invalidateQueries({ queryKey: [...settingsKeys.all, "groups"], type: "all" });
            qc.invalidateQueries({ queryKey: [...settingsKeys.all, "history"], type: "all" });
            invalidateForecastData(qc);
        },
        onError: (err) => setError({ message: err.message || "Gagal mengonfirmasi saran grup" }),
    });

    return { preview, confirm };
}
```

### useGroupTableState

Source: `apps/web/src/features/forecast/settings/use.settings.ts`; imports, route constants and keys remain defined in that module and its query factory.

```ts
export function useGroupTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });

    const patch = useCallback(
        (next: Partial<ForecastSettingsRouteSearch>) =>
            navigate({ search: (prev) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const commitSearch = useCallback((value: string) => {
        void patch({ search: value || undefined, page: 1 });
    }, [patch]);
    const { value: searchInput, setValue: setSearchInput, debounced: debouncedSearch } =
        useDebouncedUrlInput(search.search ?? "", commitSearch);

    const queryParams = useMemo<QueryForecastGroupDTO>(
        () => ({
            page: search.page ?? 1,
            take: search.take ?? 25,
            search: search.search ?? undefined,
        }),
        [search],
    );

    return {
        search: searchInput,
        setSearch: setSearchInput,
        queryParams,
        setPage: (page: number) => patch({ page }),
        setPageSize: (take: number) => patch({ take, page: 1 }),
        debouncedSearch,
    };
}
```

### useGroupsQuery

Source: `apps/web/src/features/forecast/settings/use.settings.ts`; imports, route constants and keys remain defined in that module and its query factory.

```ts
export function useGroupsQuery(params: QueryForecastGroupDTO) {
    const query = useGroups(params);
    return {
        data: query.data?.items ?? [],
        meta: query.data,
        isLoading: query.isLoading,
        isError: query.isError,
        isFetching: query.isFetching,
        refetch: query.refetch,
    };
}
```
