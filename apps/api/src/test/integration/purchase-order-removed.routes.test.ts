import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import { buildIntegrationOpenApi } from "../../lib/integration-openapi.js";
import { flushRedis } from "../setup.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "./integration.fixture.js";

// S4-1 BR19, AC20: the integration purchase order endpoints are removed.
const BASE = "/api/integration/v1/purchase-orders";
let authHeader: { Authorization: string };

beforeAll(async () => {
    await cleanupIntegrationClients();
    await flushRedis();
    // The key holds the old purchase order scope and is valid.
    authHeader = (await createIntegrationClientWithKey({ code: "po_removed", scopes: ["integration:purchase-order:local:read", "integration:catalog:read"] })).authHeader;
});
beforeEach(flushRedis);
afterAll(cleanupIntegrationClients);

describe("removed purchase order endpoints (BR19, AC20)", () => {
    test("AC20: GET /purchase-orders answers 404 to a valid key with the old scope", async () => {
        const res = await app.request(BASE, { headers: authHeader });

        expect(res.status).toBe(404);
    });

    test("AC20: GET /purchase-orders/{po_number} answers 404 to a valid key with the old scope", async () => {
        const res = await app.request(`${BASE}/PO-202611-0142`, { headers: authHeader });

        expect(res.status).toBe(404);
    });

    test("AC20: the OpenAPI document has no purchase order path, schema, or tag", () => {
        const doc = buildIntegrationOpenApi();
        const text = JSON.stringify(doc);

        expect(Object.keys(doc.paths).some((path) => path.includes("purchase-order"))).toBe(false);
        expect(text).not.toContain("IntegrationPurchaseOrder");
        expect(text).not.toContain("purchase-order");
    });
});
