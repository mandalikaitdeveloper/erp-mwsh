# Forecast RM — Frontend Integration (BE -> FE contract)

The authoritative schemas live in `@erp/shared/forecast/rm/rm-forecast.schema`; the frontend imports them directly.

## Endpoint Summary

| Method | Path | Permission | Status | FE owner |
|---|---|---|---|---|
| GET | `/forecast/rm` | `forecast:rm:read` | 200 | Forecast RM page |
| GET | `/forecast/rm/:rm_slug` | `forecast:rm:read` | 200 | Forecast RM detail |
| GET | `/forecast/rm/workorders` | `forecast:rm:read` | 200 | Purchase Work Order picker reuse |
| GET | `/purchase/po/open/by-rm/:rm_slug` | `purchase:po:read` | 200 | Forecast Open PO drill-down |

## Shared Schema Imports

```ts
import {
  ForecastRmWorkOrderQuerySchema,
  ResponseForecastRmSchema,
  ResponseForecastRmWorkOrderListItemSchema,
  type ForecastRmWorkOrderQueryDTO,
  type ResponseForecastRmDTO,
  type ResponseForecastRmWorkOrderListItemDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
```

`ResponseForecastRmDTO` exposes server-owned `open_po_quantity`, `available_stock`, and `recommendation_quantity`. The frontend does not recompute these fields.

## Work Order Picker Ownership

`GET /forecast/rm/workorders` is Forecast-owned and reused by Purchase PO form source selection.

Coverage meanings:

| Coverage | Meaning |
|---|---|
| `OPEN` | Remaining quantity is available for new PO allocation |
| `RESERVED` | Draft PO allocations exist, but ordered coverage is not final |
| `COVERED` | Ordered PO coverage has consumed the Work Order quantity |

Preferred supplier fields are hints for Purchase UI defaults; Purchase still validates supplier, currency, unit price, minimum buy, and override rules on save.

Minimal service:

```ts
import {
  ResponseForecastRmWorkOrderListItemSchema,
  type ForecastRmWorkOrderQueryDTO,
  type ResponseForecastRmWorkOrderListItemDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import { apiFetch } from "@/lib/api";

export const listWorkOrders = (
  params: ForecastRmWorkOrderQueryDTO,
): Promise<ResponseForecastRmWorkOrderListItemDTO[]> =>
  apiFetch("/api/app/forecast/rm/workorders", {
    query: params,
    schema: ResponseForecastRmWorkOrderListItemSchema.array(),
  });
```

Minimal query option / hook:

```ts
export const forecastRmKeys = {
  all: ["forecast-rm"] as const,
  workOrders: (params: ForecastRmWorkOrderQueryDTO) => [...forecastRmKeys.all, "workorders", params] as const,
};

export const forecastRmQueries = {
  workOrders: (params: ForecastRmWorkOrderQueryDTO) => queryOptions({
    queryKey: forecastRmKeys.workOrders(params),
    queryFn: () => rmService.listWorkOrders(params),
  }),
};

export function useForecastRmWorkOrders(params: ForecastRmWorkOrderQueryDTO) {
  const query = useQuery(forecastRmQueries.workOrders(params));
  return { ...query, rows: query.data ?? [] };
}
```

## Open PO Drill-Down

Forecast RM list/detail receives `open_po_quantity` from the backend. The page must not issue N+1 Open-by-RM requests for every row. It calls `GET /purchase/po/open/by-rm/:rm_slug` only when the user opens the drill-down dialog and has `purchase:po:read`.

```mermaid
flowchart TD
    LIST[Forecast RM list] -->|server-owned aggregate| CELL[Open PO value]
    CELL -->|has purchase:po:read + user click| QUERY[purchasePoQueries.openByRm]
    QUERY --> DIALOG[PO source-line dialog]
    CELL -->|no purchase:po:read| TEXT[read-only number]
```

Drill-down response uses `ResponsePurchaseOrderOpenByRmSchema` from `@erp/shared/purchase/po/po.schema`.

## Invalidation

Purchase PO order/amend/cancel and receipt/reversal mutations invalidate both namespaces:

- `purchase-po`
- `forecast-rm`

Inventory RM stock invalidation is also required for receipt/reversal because receipt posting affects RM stock snapshots.

## UX Edge Cases

- Work Order picker handles loading, error, empty, and data states explicitly.
- Search/filter is server-backed through `ForecastRmWorkOrderQueryDTO`; debounce is a UI concern.
- Stale PO mutations return 409; frontend refetches detail and asks the user to reapply edits.
- Receipt/reversal retry must reuse the original `idempotency_key`; changing payload under the same key receives 409.
- Non-system roles are not auto-granted Purchase or Forecast permissions; sidebar, routes, and actions must check permission keys explicitly.

## Immutable finalized periods

Finalize now publishes a scope-wide period snapshot. Saved context overrides current mode/windows; later anchor periods remain writable. See [history contract](../history/frontend-integration.md) for requests, scoped permissions, provenance, legacy behavior and recovery. Ordinary archived reads/exports use saved values; malformed or incomplete archives never fall back to current calculations.
