import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { errorHandler } from "../../middleware/error.handler.js";
import { requireAnyScope } from "../../middleware/integration-scope.js";
import type { IntegrationClientContext } from "../../types/index.js";

const PO_SCOPES = [
    "integration:purchase-order:fragrance:read", "integration:purchase-order:import:read", "integration:purchase-order:local:read",
] as const;

function appWithScopes(scopes: string[]) {
    const app = new Hono<{ Variables: { integrationClient: IntegrationClientContext } }>();
    app.onError(errorHandler);
    app.use("*", async (c, next) => {
        c.set("integrationClient", { id: "client-id", code: "it_scope", scopes, keyId: "key-id" });
        await next();
    });
    app.get("/purchase-orders", requireAnyScope(PO_SCOPES), (c) => c.json({ ok: true }));
    return app;
}

describe("requireAnyScope", () => {
    test("passes a client that holds one of the scopes", async () => {
        const res = await appWithScopes(["integration:purchase-order:local:read"]).request("/purchase-orders");

        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ ok: true });
    });

    test("passes a client that holds every scope", async () => {
        const res = await appWithScopes([...PO_SCOPES, "integration:catalog:read"]).request("/purchase-orders");

        expect(res.status).toBe(200);
    });

    test("answers 403 INTEGRATION_FORBIDDEN_SCOPE to a client that holds none of the scopes", async () => {
        const res = await appWithScopes(["integration:catalog:read", "integration:stock:write"]).request("/purchase-orders");

        expect(res.status).toBe(403);
        expect(await res.json()).toMatchObject({ success: false, code: "INTEGRATION_FORBIDDEN_SCOPE" });
    });

    test("answers 403 to a client with an empty scope list", async () => {
        const res = await appWithScopes([]).request("/purchase-orders");

        expect(res.status).toBe(403);
    });
});
