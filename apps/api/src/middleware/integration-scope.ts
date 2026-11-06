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

// Passes a client that holds at least one of the scopes; the service narrows the data to the
// scopes held (docs/modules/integration/purchase-order BR2).
export const requireAnyScope = (scopes: readonly IntegrationScopeDTO[]): MiddlewareHandler<{ Variables: { integrationClient: IntegrationClientContext } }> =>
    async (c, next) => {
        const held = c.get("integrationClient").scopes;
        if (!scopes.some((scope) => held.includes(scope))) {
            throw new ForbiddenError(`Scope required: one of ${scopes.join(", ")}`, "INTEGRATION_FORBIDDEN_SCOPE");
        }
        await next();
    };
