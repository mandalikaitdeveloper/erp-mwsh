import { queryOptions } from "@tanstack/react-query";
import type { QueryIntegrationClientDTO } from "@erp/shared/integration/client/client.schema";
import * as service from "./integration-client.service";

export const INTEGRATION_CLIENT_KEY = "integration-client";
export const integrationClientQueries = {
    list: (params: QueryIntegrationClientDTO) =>
        queryOptions({ queryKey: [INTEGRATION_CLIENT_KEY, "list", params], queryFn: () => service.list(params) }),
    detail: (code: string) =>
        queryOptions({ queryKey: [INTEGRATION_CLIENT_KEY, "detail", code], queryFn: () => service.detail(code) }),
};
