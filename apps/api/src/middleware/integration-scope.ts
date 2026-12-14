import type { MiddlewareHandler } from "hono";
import type { IntegrationScopeDTO } from "@erp/shared/integration/scope";
import { ForbiddenError } from "../lib/errors.js";
import type { IntegrationClientContext } from "../types/index.js";

export const requireScope = (scope: IntegrationScopeDTO): MiddlewareHandler<{ Variables: { integrationClient: IntegrationClientContext } }> =>
    async (c, next) => {
        if (!c.get("integrationClient").scopes.includes(scope)) {
            throw new ForbiddenError(`Scope required: ${scope}`, "INTEGRATION_FORBIDDEN_SCOPE");
        }
        await next();
    };
