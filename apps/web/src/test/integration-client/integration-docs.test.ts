import { describe, expect, test } from "vitest";
import {
    INTEGRATION_OPENAPI_RAW, integrationApiDoc, parseIntegrationOpenApi,
} from "@/features/integration-client/integration-docs.openapi";
import { buildIntegrationSamples } from "@/features/integration-client/integration-docs.samples";

describe("integration API docs model (from docs/integration/openapi.v1.json)", () => {
    test("lists the catalog and outlet stock endpoints under the documented server path and bearer format", () => {
        expect(integrationApiDoc.serverPath).toBe("/api/integration/v1");
        expect(integrationApiDoc.bearerFormat).toBe("erp_<prefix>_<secret>");
        // The warehouse, forecast group, and outlet read endpoints have their own tests in integration-docs.panel.test.tsx (plan N4).
        expect(integrationApiDoc.endpoints.filter((e) => e.tag !== "warehouse" && e.tag !== "forecast-group" && e.tag !== "outlet").map((e) => [e.method, e.path, e.operationId, e.tag, e.itemSchema])).toEqual([
            ["GET", "/catalog/finished-goods", "listCatalogFinishedGoods", "catalog", "IntegrationFG"],
            ["GET", "/catalog/finished-goods/page", "listCatalogFinishedGoodsPage", "catalog", "IntegrationFGPageRow"],
            ["GET", "/catalog/finished-goods/filter-options", "listCatalogFinishedGoodsFilterOptions", "catalog", "IntegrationFGFilterOptions"],
            ["GET", "/catalog/outlets", "listCatalogOutlets", "catalog", "IntegrationOutlet"],
            ["GET", "/outlets/{code}/stock", "getOutletStock", "outlet-stock", "IntegrationOutletStockItem"],
        ]);
    });

    test("query params keep spec order and render their constraints", () => {
        const fg = integrationApiDoc.endpoints[0]!;
        expect(fg.params.map((p) => p.name)).toEqual(["updated_since", "cursor", "take", "codes", "search"]);
        const take = fg.params.find((p) => p.name === "take")!;
        expect(take).toMatchObject({ type: "integer", required: false, constraints: "min 1 · maks 500 · default 100" });
        expect(fg.params.every((p) => p.in === "query")).toBe(true);
        expect(fg.envelopeFields).toEqual([]);
        expect(fg.params.find((p) => p.name === "updated_since")!.type).toBe("string (date-time)");
        expect(fg.responses.map((r) => r.status)).toEqual(["200", "400", "401", "403", "422", "429"]);
    });

    test("outlet stock endpoint keeps the path param, the 404 response, and its envelope fields", () => {
        const stock = integrationApiDoc.endpoints.find((e) => e.operationId === "getOutletStock")!;
        expect(stock.params.map((p) => [p.name, p.in, p.required])).toEqual([
            ["code", "path", true], ["fg_codes", "query", false], ["take", "query", false], ["cursor", "query", false],
        ]);
        expect(stock.responses.map((r) => r.status)).toEqual(["200", "400", "401", "403", "404", "422", "429", "503"]);
        expect(stock.envelopeFields.map((f) => [f.name, f.type])).toEqual([
            ["outlet", "IntegrationOutletStockOutlet"],
            ["last_updated_at", "string (date-time) | null"],
        ]);
        expect(integrationApiDoc.schemas.IntegrationOutletStockItem!.map((f) => f.name)).toEqual(["fg_code", "fg_name", "qty", "updated_at"]);
    });

    test("the finished goods schemas have no slug field and describe code as the item SKU (BR20, AC1)", () => {
        const names = (schema: string) => integrationApiDoc.schemas[schema]!.map((f) => f.name);
        for (const schema of ["IntegrationFG", "IntegrationFGPageRow"]) {
            expect(names(schema), schema).toContain("code");
            expect(names(schema), schema).not.toContain("slug");
        }
        expect(names("IntegrationOutletStockItem")).not.toContain("fg_slug");
        // Outlet rows keep their own slug: S11 changes only the finished goods rows.
        expect(names("IntegrationOutlet")).toContain("slug");
        const code = integrationApiDoc.schemas.IntegrationFG!.find((f) => f.name === "code")!;
        expect(code.description).toMatch(/SKU/);
    });

    test("schema fields expose nullable unions, formats and enums", () => {
        const fields = Object.fromEntries(integrationApiDoc.schemas.IntegrationFG!.map((f) => [f.name, f]));
        expect(fields.size).toMatchObject({ type: "number (double) | null", required: true });
        expect(fields.deleted_at!.type).toBe("string (date-time) | null");
        expect(fields.category!.type).toBe("string | null");
        expect(fields.gender!.enumValues).toEqual(["WOMEN", "MEN", "UNISEX"]);
        expect(integrationApiDoc.schemas.Error!.find((f) => f.name === "details")!.required).toBe(false);
    });

    test("a post path parses: the GET list skips it and the write list exposes it", () => {
        const raw = JSON.parse(INTEGRATION_OPENAPI_RAW) as { paths: Record<string, unknown> };
        raw.paths["/stock-documents"] = {
            post: {
                operationId: "postStockDocument", summary: "Kirim dokumen stok", tags: ["stock-document"],
                requestBody: { required: true, content: { "application/json": { schema: { type: "object" } } } },
                responses: { "200": { description: "OK" } },
            },
        };

        const parsed = parseIntegrationOpenApi(JSON.stringify(raw));

        expect(parsed.endpoints.map((e) => e.operationId)).toEqual(integrationApiDoc.endpoints.map((e) => e.operationId));
        expect(parsed.writeEndpoints).toEqual([
            { method: "POST", path: "/stock-documents", operationId: "postStockDocument", summary: "Kirim dokumen stok", tag: "stock-document" },
        ]);
    });

    test("the generated document and the endpoint list have no purchase order path (BR19)", () => {
        const raw = JSON.parse(INTEGRATION_OPENAPI_RAW) as { paths: Record<string, unknown> };
        expect(Object.keys(raw.paths).filter((path) => path.includes("purchase-order"))).toEqual([]);

        const parsed = parseIntegrationOpenApi(INTEGRATION_OPENAPI_RAW);

        expect(parsed.endpoints.map((e) => e.tag)).not.toContain("purchase-order");
    });

    test("a detail GET whose 200 data is one object parses with its schema name; pages stay pages", () => {
        const raw = JSON.parse(INTEGRATION_OPENAPI_RAW) as { paths: Record<string, unknown> };
        raw.paths["/widgets/{widget_id}"] = {
            get: {
                operationId: "getWidget", summary: "Detail widget", tags: ["widget"],
                parameters: [{ name: "widget_id", in: "path", required: true, schema: { type: "string", minLength: 1, maxLength: 20 } }],
                responses: {
                    "200": { description: "OK", content: { "application/json": { schema: {
                        type: "object", properties: { status: { type: "string" }, data: { $ref: "#/components/schemas/IntegrationFG" } },
                    } } } },
                    "404": { description: "Tidak ditemukan" },
                },
            },
        };

        const parsed = parseIntegrationOpenApi(JSON.stringify(raw));
        const detail = parsed.endpoints.find((e) => e.operationId === "getWidget");

        expect(detail).toMatchObject({ method: "GET", path: "/widgets/{widget_id}", tag: "widget", itemSchema: "IntegrationFG", response: "object", envelopeFields: [] });
        expect(detail?.params).toEqual([{ name: "widget_id", in: "path", type: "string", required: true, description: undefined, constraints: "min 1 karakter · maks 20 karakter" }]);
        // The detail reads and the filter options answer with one object; every other document endpoint is a page.
        const objectReads = ["getWidget","listCatalogFinishedGoodsFilterOptions", "getWarehouse", "getOutlet"];
        expect(parsed.endpoints.filter((e) => !objectReads.includes(e.operationId)).every((e) => e.response === "page")).toBe(true);
    });

    test("a GET whose 200 data is neither a page nor an object reference is rejected", () => {
        const raw = JSON.parse(INTEGRATION_OPENAPI_RAW) as { paths: Record<string, unknown> };
        raw.paths["/odd"] = {
            get: {
                operationId: "getOdd", summary: "Odd", tags: ["odd"], parameters: [],
                responses: { "200": { description: "OK", content: { "application/json": { schema: { type: "object", properties: { data: { type: "string" } } } } } } },
            },
        };

        expect(() => parseIntegrationOpenApi(JSON.stringify(raw))).toThrow(/getOdd/);
    });

    test("a path without get or post is rejected", () => {
        const raw = JSON.parse(INTEGRATION_OPENAPI_RAW) as { paths: Record<string, unknown> };
        raw.paths["/nothing"] = {};

        expect(() => parseIntegrationOpenApi(JSON.stringify(raw))).toThrow();
    });

    test("raw document is valid JSON for download and a malformed document is rejected", () => {
        expect(JSON.parse(INTEGRATION_OPENAPI_RAW).openapi).toBe("3.1.0");
        expect(() => parseIntegrationOpenApi("{}")).toThrow();
        expect(() => parseIntegrationOpenApi("not json")).toThrow();
    });
});

describe("integration code samples", () => {
    test("every sample targets the given base URL and reads the key from env, never a literal key", () => {
        const samples = buildIntegrationSamples("https://erp.example.com/api/integration/v1");
        expect(samples.map((s) => s.id)).toEqual(["curl", "typescript", "go"]);
        for (const sample of samples) {
            expect(sample.code).toContain("https://erp.example.com/api/integration/v1");
            expect(sample.code).toContain("ERP_API_KEY");
            expect(sample.code).not.toMatch(/erp_[a-z0-9]{8}_/);
        }
    });

    test("the TypeScript sample upserts finished goods by code and never reads fg_slug (BR20)", () => {
        const ts = buildIntegrationSamples("https://erp.example.com/api/integration/v1").find((s) => s.id === "typescript")!.code;

        expect(ts).toContain("upsertByKey");
        expect(ts).toContain("item.code");
        expect(ts).not.toContain("upsertBySlug");
        expect(ts).not.toContain("fg_slug");
        // The outlet feed keeps its slug key. Two row types let the key function pick it without a non-null assertion.
        expect(ts).toContain("type FinishedGoodRow");
        expect(ts).toContain("type OutletRow");
        expect(ts).toMatch(/"slug" in item \? item\.slug : item\.code/);
        expect(ts).not.toContain("slug!");
        expect(ts).not.toContain("slug?:");
    });

    test("TypeScript and Go samples are backend jobs: key from server env, no browser APIs or public VITE_ env", () => {
        const samples = buildIntegrationSamples("https://erp.example.com/api/integration/v1");
        const ts = samples.find((s) => s.id === "typescript")!.code;
        expect(ts).toContain("process.env.ERP_API_KEY");
        expect(ts).toContain("AbortSignal.timeout");
        expect(ts).toMatch(/loadWatermark|saveWatermark/);
        for (const sample of samples) {
            expect(sample.code).not.toMatch(/\bwindow\.|localStorage|document\.|VITE_|NEXT_PUBLIC_|import\.meta\.env/);
        }
        expect(samples.find((s) => s.id === "go")!.code).toContain('os.Getenv("ERP_API_KEY")');
    });
});

describe("readable docs copy stays in sync with the OpenAPI document", () => {
    test("identical catalog parameter lists are shown once; differing lists are not merged", async () => {
        const { isCursorCatalog, sharedParamsOf } = await import("@/features/integration-client/integration-docs.openapi");
        const catalog = integrationApiDoc.endpoints.filter(isCursorCatalog);
        expect(catalog.map((e) => e.operationId)).toEqual(["listCatalogFinishedGoods", "listCatalogOutlets"]);
        expect(sharedParamsOf(catalog)?.map((p) => p.name)).toEqual(["updated_since", "cursor", "take", "codes", "search"]);
        expect(sharedParamsOf(integrationApiDoc.endpoints)).toBeNull();
        const [fg, outlet] = catalog;
        expect(sharedParamsOf([fg!, { ...outlet!, params: outlet!.params.slice(1) }])).toBeNull();
    });

    test("every documented parameter and error status has plain-language copy", async () => {
        const { PARAM_HINTS, ERROR_GUIDE } = await import("@/features/integration-client/integration-docs.content");
        for (const endpoint of integrationApiDoc.endpoints) {
            for (const param of endpoint.params) expect(PARAM_HINTS[param.name], param.name).toBeTruthy();
            for (const { status } of endpoint.responses.filter((r) => r.status !== "200")) {
                expect(ERROR_GUIDE.some((row) => row.statuses.includes(status)), status).toBe(true);
            }
        }
    });

    test("the take example is valid for every endpoint that takes take (code review fe r1 F1)", async () => {
        const { PARAM_HINTS } = await import("@/features/integration-client/integration-docs.content");
        const example = Number(PARAM_HINTS.take?.example.replace("take=", ""));
        const limited = integrationApiDoc.endpoints.filter((endpoint) => endpoint.params.some((param) => param.name === "take"));

        expect(limited.map((endpoint) => endpoint.operationId)).toContain("listWarehouses");
        for (const endpoint of limited) {
            const take = endpoint.params.find((param) => param.name === "take");
            const maximum = Number(/maks (\d+)/.exec(take?.constraints ?? "")?.[1]);
            expect(example, endpoint.operationId).toBeLessThanOrEqual(maximum);
        }
    });

    test("the readable copy holds no purchase order text (BR19)", async () => {
        const { ENDPOINT_PURPOSE, ERROR_GUIDE, PARAM_HINTS } = await import("@/features/integration-client/integration-docs.content");
        expect(ENDPOINT_PURPOSE.listPurchaseOrders).toBeUndefined();
        expect(ENDPOINT_PURPOSE.getPurchaseOrder).toBeUndefined();
        expect(PARAM_HINTS.po_number).toBeUndefined();
        expect(ERROR_GUIDE.find((row) => row.statuses.includes("404"))?.meaning).not.toMatch(/PO/);
    });

    test("finished goods copy names code and fg_code as the item SKU and drops slug and fg_slug (BR20)", async () => {
        const { ENDPOINT_PURPOSE, PARAM_HINTS } = await import("@/features/integration-client/integration-docs.content");

        for (const id of ["listCatalogFinishedGoods", "listCatalogFinishedGoodsPage", "getOutletStock"]) {
            expect(ENDPOINT_PURPOSE[id], id).not.toMatch(/slug/);
        }
        expect(ENDPOINT_PURPOSE.listCatalogFinishedGoods).toMatch(/SKU/);
        expect(PARAM_HINTS.codes?.use).toMatch(/SKU/);
        expect(PARAM_HINTS.fg_codes?.use).toMatch(/SKU/);
        expect(PARAM_HINTS.fg_codes?.example).not.toMatch(/FG-/);
        expect(PARAM_HINTS.codes?.example).not.toMatch(/FG-/);
    });

    test("every item schema has a short plain-language purpose for its endpoint", async () => {
        const { ENDPOINT_PURPOSE } = await import("@/features/integration-client/integration-docs.content");
        for (const endpoint of integrationApiDoc.endpoints) expect(ENDPOINT_PURPOSE[endpoint.operationId], endpoint.operationId).toBeTruthy();
    });
});
