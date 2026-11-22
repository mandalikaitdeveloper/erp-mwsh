import { queryOptions } from "@tanstack/react-query";
import type { QueryIntegrationClientDTO, QueryIntegrationStockLocationOptionDTO } from "@erp/shared/integration/client/client.schema";
import * as service from "./integration-client.service";

export const INTEGRATION_CLIENT_KEY = "integration-client";
export const integrationClientQueries = {
    list: (params: QueryIntegrationClientDTO) =>
        queryOptions({ queryKey: [INTEGRATION_CLIENT_KEY, "list", params], queryFn: () => service.list(params) }),
    detail: (code: string) =>
        queryOptions({ queryKey: [INTEGRATION_CLIENT_KEY, "detail", code], queryFn: () => service.detail(code) }),
    ssoCatalog: (code: string) =>
        queryOptions({ queryKey: [INTEGRATION_CLIENT_KEY, "sso-catalog", code], queryFn: () => service.ssoCatalog(code) }),
    // Outlet picker of the client dialog: first 20 results, stale after 30 s (ui.md → List loading mode).
    stockLocationOptions: (params: QueryIntegrationStockLocationOptionDTO) =>
        queryOptions({
            queryKey: [INTEGRATION_CLIENT_KEY, "stock-location-options", params],
            queryFn: () => service.stockLocationOptions(params),
            staleTime: 30_000,
        }),
};
