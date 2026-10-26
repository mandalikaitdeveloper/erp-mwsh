import { describe, expect, test } from "vitest";
import {
    INTEGRATION_OPENAPI_RAW, integrationApiDoc, parseIntegrationOpenApi,
} from "@/features/integration-client/integration-docs.openapi";
import { buildIntegrationSamples } from "@/features/integration-client/integration-docs.samples";

describe("integration API docs model (from docs/integration/openapi.v1.json)", () => {
    test("lists the catalog and outlet stock endpoints under the documented server path and bearer format", () => {
        expect(integrationApiDoc.serverPath).toBe("/api/integration/v1");
        expect(integrationApiDoc.bearerFormat).toBe("erp_<prefix>_<secret>");
        expect(integrationApiDoc.endpoints.map((e) => [e.method, e.path, e.operationId, e.tag, e.itemSchema])).toEqual([
            ["GET", "/catalog/finished-goods", "listCatalogFinishedGoods", "catalog", "IntegrationFG"],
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
        expect(integrationApiDoc.schemas.IntegrationOutletStockItem!.map((f) => f.name)).toEqual(["fg_slug", "fg_code", "fg_name", "qty", "updated_at"]);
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
        const { sharedParamsOf } = await import("@/features/integration-client/integration-docs.openapi");
        const catalog = integrationApiDoc.endpoints.filter((e) => e.tag === "catalog");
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

    test("every item schema has a short plain-language purpose for its endpoint", async () => {
        const { ENDPOINT_PURPOSE } = await import("@/features/integration-client/integration-docs.content");
        for (const endpoint of integrationApiDoc.endpoints) expect(ENDPOINT_PURPOSE[endpoint.operationId], endpoint.operationId).toBeTruthy();
    });
});
