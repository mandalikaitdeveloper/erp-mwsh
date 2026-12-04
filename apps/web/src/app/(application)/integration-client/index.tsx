import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { QueryIntegrationClientSchema } from "@erp/shared/integration/client/client.schema";
import { integrationClientQueries } from "@/features/integration-client/integration-client.queries";
import { IntegrationClientList } from "@/features/integration-client/components";

export const Route = createFileRoute("/(application)/integration-client/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.system.integrationRead),
    validateSearch: (search) => parseListSearch(QueryIntegrationClientSchema, search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(integrationClientQueries.list(deps.search)),
    component: IntegrationClientList,
});
