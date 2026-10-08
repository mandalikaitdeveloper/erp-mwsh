# Outlet JSON View — Frontend Integration

Shared contract: `@erp/shared/outlet/view/view.schema`; kinds reuse
`@erp/shared/outlet/upload/upload.schema`. No local wire mirror.

| FE route | API GET | Read key | Upload control key |
| --- | --- | --- | --- |
| `/outlet/sales` | `/outlet/sales/grid` | outlet:sales:read | outlet:sales:upload |
| `/outlet/bardat` | `/outlet/bardat/grid` | outlet:bardat:read | outlet:bardat:upload |

Query month/year explicit in URL; default uses Asia/Jakarta. date must match
period. search/outlet_code/product_code/page/take share the schema. Filter change
resets page; period change clears incompatible date; reset uses current period.
Typed Router validateSearch and navigation retain reload/back/forward state.

Transport `features/outlet/view/view.service.ts` uses apiFetch, no-store, schema
validation and kind/query echo verification. API errors preserve ApiClientError;
invalid wire data becomes sanitized 502. No ad-hoc auth refresh or browser storage.

Query factory `view.queries.ts`: [outlet-view, account ID, kind, validated query],
staleTime 0, refetchOnMount/windowFocus always, retry false. Hook uses skipToken
when account/read permission is absent, including manual refresh. Loader uses
ensureQueryData with revalidateIfStale. Upload success invalidates matching kind
without automatic refetch for upload-only users; view mount/focus/Refresh rereads.

Read-only scope has READ/TableState/PageCorrection hooks; WRITE/ACTION hooks N/A.
Existing upload useActionOutletUpload retains all behavior and adds view cache
invalidation. No fake CRUD hooks are needed. Actual service/query/hook source is
appended below as executable contract reference, not copied into FE schemas.

<!-- frontend-source:start -->

### view.service.ts

```ts
import { apiFetch, ApiClientError } from "@/lib/api";
import { ResponseOutletViewSchema, type QueryOutletViewDTO, type ResponseOutletViewDTO } from "@erp/shared/outlet/view/view.schema";
import type { OutletUploadKindDTO } from "@erp/shared/outlet/upload/upload.schema";

export const grid = async (kind: OutletUploadKindDTO, query: QueryOutletViewDTO): Promise<ResponseOutletViewDTO> => {
    const value = await apiFetch<unknown>(`/outlet/${kind === "SALES" ? "sales" : "bardat"}/grid`, { searchParams: query, cache: "no-store" });
    const parsed = ResponseOutletViewSchema.safeParse(value);
    if (!parsed.success || parsed.data.kind !== kind) throw new ApiClientError(502, "Respons data outlet tidak valid. Coba lagi.");
    const result = parsed.data.query;
    if (result.month !== query.month || result.year !== query.year || result.page !== query.page || result.take !== query.take || result.date !== query.date || result.search !== query.search || result.outlet_code !== query.outlet_code || result.product_code !== query.product_code) {
        throw new ApiClientError(502, "Respons tidak sesuai filter data outlet. Coba lagi.");
    }
    return parsed.data;
};
```

### view.queries.ts

```ts
import { queryOptions } from "@tanstack/react-query";
import type { QueryOutletViewDTO } from "@erp/shared/outlet/view/view.schema";
import type { OutletUploadKindDTO } from "@erp/shared/outlet/upload/upload.schema";
import * as viewService from "./view.service";

export const VIEW_QUERY_ROOT = ["outlet-view"] as const;
export const viewQueries = {
    grid: (accountScope: string, kind: OutletUploadKindDTO, query: QueryOutletViewDTO) => queryOptions({
        queryKey: [...VIEW_QUERY_ROOT, accountScope, kind, query],
        queryFn: () => viewService.grid(kind, query),
        staleTime: 0,
        refetchOnMount: "always",
        refetchOnWindowFocus: "always",
        retry: false,
    }),
};
```

### use.view.ts

```ts
import { useCallback, useEffect } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useDebouncedUrlInput } from "@/shared/hooks";
import type { QueryOutletViewDTO } from "@erp/shared/outlet/view/view.schema";
import type { OutletUploadKindDTO } from "@erp/shared/outlet/upload/upload.schema";
import { viewQueries } from "./view.queries";
import { changeViewQuery, currentPeriod, validPage } from "./view-state";

export function useOutletView(kind: OutletUploadKindDTO, query: QueryOutletViewDTO) {
    const user = useAtomValue(currentUserAtom);
    const permissions = usePermissions();
    const options = viewQueries.grid(user?.id ?? "", kind, query);
    const allowed = !!user && permissions.has(kind === "SALES" ? PERMISSIONS.outlet.salesRead : PERMISSIONS.outlet.bardatRead);
    return useQuery({ ...options, queryFn: allowed ? options.queryFn : skipToken });
}
export function useOutletViewTableState(query: QueryOutletViewDTO, navigate: (next: QueryOutletViewDTO, replace?: boolean) => void) {
    const patch = useCallback((next: Partial<QueryOutletViewDTO>) => navigate(changeViewQuery(query, next)), [query, navigate]);
    const commitSearch = useCallback((search: string) => patch({ search: search.trim() || undefined }), [patch]);
    const input = useDebouncedUrlInput(query.search ?? "", commitSearch);
    const reset = () => {
        input.setValue("");
        navigate({ ...currentPeriod(), page: 1, take: 25 });
    };
    return { patch, reset, search: input.value, setSearch: input.setValue };
}
export function useOutletViewPageCorrection(query: QueryOutletViewDTO, total: number | undefined, navigate: (next: QueryOutletViewDTO, replace?: boolean) => void) {
    useEffect(() => {
        if (total === undefined) return;
        const page = validPage(query.page, total, query.take);
        if (page !== query.page) navigate({ ...query, page }, true);
    }, [query, total, navigate]);
}
```

<!-- frontend-source:end -->

Grid row fields product_code/product_name/values; column fields
key/outlet_code/outlet_name/date. Nullable names show fallback, dates remain
calendar strings. UI groups date child columns beneath one outlet header using
colSpan; quantity formatting uses 21 significant digits so tiny positive values
never become displayed zero through a fixed decimal-place cap.
total counts unique filtered FG, page_column_totals covers
current page, filtered_total_quantity covers entire filtered dataset.
Options come from entire source period before filters, including historical
masters. Null revision/has_data false means no upload; has_data true + total zero
means no matches. Missing cell blank; quantity 0 visible.

Error UI supports retry and reset. Loading/refreshing states do not relabel old
period data as new. Footer explicitly `Total halaman`. No editing or export.
Route guard, Can and sidebar use shared keys; backend remains auth boundary.

UIT: [read-only view checklist](../../../../../../docs/testing/outlet-data-view-fe-uit.md).

Grid requests are limited to 30/minute per connection IP independently for Sales
and BARDAT. On 429 `RATE_LIMIT_EXCEEDED`, wait for the sliding window before Retry;
do not automatically retry in a loop. Proxy/NAT users share the connection-IP
budget. Response data and upload refresh behavior remain unchanged.
Browser verification skipped by explicit user instruction; build does not prove UI.
