import { expect, test } from "bun:test";
import { buildIntegrationOpenApi, serializeIntegrationOpenApi } from "../../lib/integration-openapi.js";

const DOC_PATH = new URL("../../../../../docs/integration/openapi.v1.json", import.meta.url);

test("committed OpenAPI document matches the generator (run `bun run integration:openapi`)", async () => {
    expect(await Bun.file(DOC_PATH).text()).toBe(serializeIntegrationOpenApi());
});

test("document is OpenAPI 3.1 with the catalog, outlet stock, stock document, and purchase order operations behind bearer auth", () => {
    const doc = buildIntegrationOpenApi();
    const params = doc.paths["/catalog/finished-goods"].get.parameters.map((param) => param.name);
    expect(params).toEqual(["updated_since", "cursor", "take", "codes", "search"]);
    expect(doc.openapi).toBe("3.1.0");
    expect(Object.keys(doc.paths).sort()).toEqual([
        "/catalog/finished-goods", "/catalog/finished-goods/filter-options", "/catalog/finished-goods/page", "/catalog/outlets", "/forecast-groups", "/outlets", "/outlets/{code}", "/outlets/{code}/stock", "/purchase-orders", "/purchase-orders/{po_number}", "/stock-documents", "/warehouses", "/warehouses/{slug}",
    ]);
    expect(doc.components.securitySchemes.apiKey).toMatchObject({ type: "http", scheme: "bearer" });
    expect(doc.security).toEqual([{ apiKey: [] }]);
});

test("every $ref resolves and item schemas are strict with date-time fields", () => {
    const doc = buildIntegrationOpenApi();
    const refs = [...JSON.stringify(doc).matchAll(/"\$ref":"#\/components\/schemas\/([A-Za-z]+)"/g)].map((m) => m[1]!);
    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) expect(doc.components.schemas).toHaveProperty(ref);

    const fg = doc.components.schemas.IntegrationFG as { additionalProperties?: boolean; required?: string[]; properties?: Record<string, { format?: string }> };
    expect(fg.additionalProperties).toBe(false);
    expect(fg.required).toEqual(expect.arrayContaining(["slug", "code", "name", "status", "updated_at", "deleted_at"]));
    expect(fg.properties?.updated_at?.format).toBe("date-time");
    expect(fg.properties).not.toHaveProperty("id");
    expect(JSON.stringify(doc.components.schemas)).not.toContain("$schema");
});

test("non-integer numbers are declared double so Go/TS clients do not fall back to float32", () => {
    type Node = { type?: unknown; format?: string; anyOf?: Node[] };
    const doubleOf = (node: Node | undefined): string | undefined =>
        node?.format ?? node?.anyOf?.find((branch) => branch.type === "number")?.format;
    const schemas = buildIntegrationOpenApi().components.schemas as Record<string, { properties?: Record<string, Node> }>;
    expect(doubleOf(schemas.IntegrationOutlet?.properties?.latitude)).toBe("double");
    expect(doubleOf(schemas.IntegrationOutlet?.properties?.longitude)).toBe("double");
    expect(doubleOf(schemas.IntegrationFG?.properties?.size)).toBe("double");
});

test("429 documentation matches the real limiter: blocked code listed, stale 'kegagalan auth' gone, codes limit stated (review I1/I3)", () => {
    const text = JSON.stringify(buildIntegrationOpenApi());
    expect(text).toContain("RATE_LIMIT_BLOCKED");
    expect(text).not.toContain("kegagalan auth");
    expect(text).toContain("1900");
});

test("codes length limits document both rejections: 1901–2000 is 422, >2000 is 400 INVALID_INPUT (review F1)", () => {
    const op = buildIntegrationOpenApi().paths["/catalog/finished-goods"].get;
    const codes = op.parameters.find((param) => param.name === "codes");
    expect(codes?.description).toContain("1901–2000 karakter → 422");
    expect(codes?.description).toContain("lebih dari 2000 karakter → 400 INVALID_INPUT");
    expect(op.responses["400"].description).toContain("INVALID_INPUT");
});

test("every catalog field has a description and every description sentence has at most 25 words (ASD-STE100)", () => {
    const doc = buildIntegrationOpenApi();
    const schemas = doc.components.schemas as Record<string, { properties?: Record<string, { description?: string }> }>;
    for (const name of ["IntegrationFG", "IntegrationFGPageRow", "IntegrationFGFilterOptions", "IntegrationOutlet", "IntegrationOutletStockItem", "IntegrationOutletStockOutlet", "IntegrationPurchaseOrder", "IntegrationPurchaseOrderItem", "IntegrationWarehousePageRow", "IntegrationWarehouse", "IntegrationWarehouseOutlet"]) {
        for (const [field, prop] of Object.entries(schemas[name]?.properties ?? {})) {
            expect(prop.description, `${name}.${field}`).toBeTruthy();
        }
    }
    const descriptions = [...JSON.stringify(doc).matchAll(/"description":"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]!);
    expect(descriptions.length).toBeGreaterThan(20);
    for (const text of descriptions) {
        for (const sentence of text.split(/(?<=\.)\s+/)) {
            expect(sentence.split(/\s+/).filter(Boolean).length, sentence).toBeLessThanOrEqual(25);
        }
    }
});


test("outlet stock operation documents path code, fg_codes rules, 404, and the data envelope", () => {
    const doc = buildIntegrationOpenApi();
    const op = doc.paths["/outlets/{code}/stock"].get;
    expect(op.operationId).toBe("getOutletStock");
    expect(op.tags).toEqual(["outlet-stock"]);
    expect(op.parameters.map((param) => [param.name, param.in, param.required])).toEqual([
        ["code", "path", true], ["fg_codes", "query", false], ["take", "query", false], ["cursor", "query", false],
    ]);
    expect(Object.keys(op.responses)).toEqual(["200", "400", "401", "403", "404", "422", "429", "503"]);
    expect(op.responses["404"].description).toContain("NOT_FOUND");
    expect(op.responses["503"].description).toContain("INTEGRATION_BUSY");
    expect(op.responses["503"].headers).toEqual({ "Retry-After": { schema: { type: "integer" } } });
    type DataNode = { required?: string[]; properties: Record<string, { $ref?: string; items?: unknown }> };
    const data = op.responses["200"].content["application/json"].schema.properties.data as DataNode;
    expect(data.required).toEqual(["outlet", "items", "last_updated_at", "next_cursor", "server_time"]);
    expect(data.properties.items?.items).toEqual({ $ref: "#/components/schemas/IntegrationOutletStockItem" });
    expect(data.properties.outlet?.$ref).toBe("#/components/schemas/IntegrationOutletStockOutlet");
    const item = doc.components.schemas.IntegrationOutletStockItem as { additionalProperties?: boolean; properties?: Record<string, unknown> };
    expect(item.additionalProperties).toBe(false);
    expect(Object.keys(item.properties ?? {})).toEqual(["fg_slug", "fg_code", "fg_name", "qty", "updated_at"]);
    expect(JSON.stringify(doc.components.schemas.Error)).toContain("NOT_FOUND");
    expect(JSON.stringify(doc.components.schemas.Error)).toContain("INTEGRATION_BUSY");
});

test("purchase order operations document the category scopes, the 404 rule, and a strict PO without money fields", () => {
    const doc = buildIntegrationOpenApi();
    const list = doc.paths["/purchase-orders"].get;
    const detail = doc.paths["/purchase-orders/{po_number}"].get;
    expect([list.operationId, detail.operationId]).toEqual(["listPurchaseOrders", "getPurchaseOrder"]);
    expect([list.tags, detail.tags]).toEqual([["purchase-order"], ["purchase-order"]]);
    expect(list.parameters.map((param) => [param.name, param.in, param.required])).toEqual([["take", "query", false], ["cursor", "query", false]]);
    expect(list.parameters.find((param) => param.name === "take")?.schema).toEqual({ type: "integer", minimum: 1, maximum: 100, default: 50 });
    expect(detail.parameters.map((param) => [param.name, param.in, param.required])).toEqual([["po_number", "path", true]]);
    expect(Object.keys(list.responses)).toEqual(["200", "400", "401", "403", "422", "429"]);
    expect(Object.keys(detail.responses)).toEqual(["200", "400", "401", "403", "404", "422", "429"]);
    expect(list.responses["403"].description).toContain("kategori PO");
    expect(detail.responses["404"].description).toContain("kategori PO");
    type Data = { $ref?: string; properties?: { items?: { items?: unknown } } };
    expect((list.responses["200"].content["application/json"].schema.properties.data as Data).properties?.items?.items)
        .toEqual({ $ref: "#/components/schemas/IntegrationPurchaseOrder" });
    expect((detail.responses["200"].content["application/json"].schema.properties.data as Data).$ref)
        .toBe("#/components/schemas/IntegrationPurchaseOrder");

    type Node = { additionalProperties?: boolean; properties?: Record<string, { format?: string; items?: unknown; anyOf?: Array<{ format?: string }> }> };
    const schemas = doc.components.schemas as Record<string, Node>;
    const po = schemas.IntegrationPurchaseOrder;
    expect(po?.additionalProperties).toBe(false);
    expect(Object.keys(po?.properties ?? {})).toEqual([
        "slug", "po_number", "status", "category", "version", "po_date", "expected_delivery_date", "ordered_at", "updated_at",
        "supplier", "destination_warehouse", "items",
    ]);
    expect(po?.properties?.items?.items).toEqual({ $ref: "#/components/schemas/IntegrationPurchaseOrderItem" });
    const item = schemas.IntegrationPurchaseOrderItem;
    expect(item?.additionalProperties).toBe(false);
    for (const field of ["ordered_qty", "cancelled_qty", "received_qty", "missing_qty", "open_qty"]) expect(item?.properties?.[field]?.format, field).toBe("double");
    expect(JSON.stringify(schemas.IntegrationPurchaseOrder) + JSON.stringify(item)).not.toMatch(/"(total_amount|unit_price|currency|exchange_rate|created_by|ordered_by)"/);
});

test("every paged list documents the list window page × take 10000 and its 422 (BR1, Q4)", () => {
    const doc = buildIntegrationOpenApi();
    const operations = {
        "/catalog/finished-goods/page": doc.paths["/catalog/finished-goods/page"].get,
        "/warehouses": doc.paths["/warehouses"].get,
        "/outlets": doc.paths["/outlets"].get,
        "/forecast-groups": doc.paths["/forecast-groups"].get,
    };
    for (const [path, operation] of Object.entries(operations)) {
        const page = operation.parameters.find((param) => param.name === "page");
        expect(page?.schema, path).toEqual({ type: "integer", minimum: 1, maximum: 10000, default: 1 });
        expect(page?.description, path).toContain("Nilai page × take maksimal 10000.");
        expect(operation.responses["422"].description, path).toContain("page × take melewati 10000");
        expect(JSON.stringify(operation), path).not.toContain("(page - 1) * take");
    }
});

test("finished goods page and filter-options document the scope, the query bounds, and the strict row", () => {
    const doc = buildIntegrationOpenApi();
    const page = doc.paths["/catalog/finished-goods/page"].get;
    const options = doc.paths["/catalog/finished-goods/filter-options"].get;
    expect([page.operationId, options.operationId]).toEqual(["listCatalogFinishedGoodsPage", "listCatalogFinishedGoodsFilterOptions"]);
    expect(page.description).toContain("integration:catalog:read");
    expect(options.description).toContain("integration:catalog:read");
    expect(page.parameters.map((param) => param.name)).toEqual(["page", "take", "search", "category_slug", "size", "status", "gender"]);
    expect(page.parameters.find((param) => param.name === "take")?.schema).toEqual({ type: "integer", minimum: 1, maximum: 500, default: 25 });
    expect(page.parameters.find((param) => param.name === "page")?.schema).toEqual({ type: "integer", minimum: 1, maximum: 10000, default: 1 });
    expect(page.parameters.find((param) => param.name === "status")?.schema).toEqual({ type: "string", enum: ["PENDING", "ACTIVE", "FAVOURITE", "DISCONTINUE", "NEW_LAUNCHING"] });
    expect(page.parameters.find((param) => param.name === "gender")?.schema).toEqual({ type: "string", enum: ["WOMEN", "MEN", "UNISEX"] });
    expect(page.parameters.find((param) => param.name === "page")?.description).toContain("page × take maksimal 10000");
    expect(options.parameters).toEqual([]);
    expect(Object.keys(page.responses)).toEqual(["200", "400", "401", "403", "422", "429"]);
    expect(Object.keys(options.responses)).toEqual(["200", "400", "401", "403", "429"]);
    expect(page.responses["403"].description).toContain("INTEGRATION_FORBIDDEN_SCOPE");
    expect(page.responses["422"].description).toContain("cursor");
    expect(page.responses["422"].description).toContain("page × take melewati 10000");

    type Node = { required?: string[]; additionalProperties?: boolean; properties?: Record<string, { $ref?: string; items?: unknown; maxItems?: number; type?: unknown }> };
    const data = page.responses["200"].content["application/json"].schema.properties.data as Node;
    expect(data.required).toEqual(["items", "total", "page", "take"]);
    expect(data.additionalProperties).toBe(false);
    expect(data.properties?.items?.items).toEqual({ $ref: "#/components/schemas/IntegrationFGPageRow" });
    expect(data.properties?.items?.maxItems).toBe(500);
    expect((options.responses["200"].content["application/json"].schema.properties.data as { $ref?: string }).$ref)
        .toBe("#/components/schemas/IntegrationFGFilterOptions");

    const schemas = doc.components.schemas as Record<string, Node>;
    const row = schemas.IntegrationFGPageRow;
    expect(row?.additionalProperties).toBe(false);
    expect(Object.keys(row?.properties ?? {}).sort()).toEqual(
        ["category", "code", "deleted_at", "gender", "is_others", "name", "size", "slug", "status", "unit"],
    );
    expect(row?.properties).not.toHaveProperty("description");
    expect(schemas.IntegrationFGFilterOptions?.additionalProperties).toBe(false);
    expect(Object.keys(schemas.IntegrationFGFilterOptions?.properties ?? {})).toEqual(["categories", "sizes"]);
});

test("warehouse reads document the scope, the query bounds, the 404, and strict bodies without id, updated_by, or deleted_at", () => {
    const doc = buildIntegrationOpenApi();
    const list = doc.paths["/warehouses"].get;
    const detail = doc.paths["/warehouses/{slug}"].get;
    expect([list.operationId, detail.operationId]).toEqual(["listWarehouses", "getWarehouse"]);
    expect([list.tags, detail.tags]).toEqual([["warehouse"], ["warehouse"]]);
    expect(list.description).toContain("integration:warehouse:read");
    expect(detail.description).toContain("integration:warehouse:read");
    expect(list.parameters.map((param) => param.name)).toEqual(["page", "take", "search", "type", "sortBy", "sortOrder"]);
    expect(list.parameters.find((param) => param.name === "take")?.schema).toEqual({ type: "integer", minimum: 1, maximum: 500, default: 25 });
    expect(list.parameters.find((param) => param.name === "type")?.schema).toEqual({ type: "string", enum: ["FINISH_GOODS", "RAW_MATERIAL"] });
    expect(list.parameters.find((param) => param.name === "sortBy")?.schema).toEqual({ type: "string", enum: ["name", "created_at", "updated_at"], default: "updated_at" });
    expect(detail.parameters.map((param) => [param.name, param.in, param.required])).toEqual([["slug", "path", true]]);
    expect(Object.keys(list.responses)).toEqual(["200", "400", "401", "403", "422", "429"]);
    expect(Object.keys(detail.responses)).toEqual(["200", "400", "401", "403", "404", "422", "429"]);
    expect(list.responses["422"].description).toContain("stock_role");
    expect(detail.responses["404"].description).toContain("NOT_FOUND");

    type Node = { required?: string[]; additionalProperties?: boolean; properties?: Record<string, { $ref?: string; items?: unknown; maxItems?: number }> };
    const data = list.responses["200"].content["application/json"].schema.properties.data as Node;
    expect(data.required).toEqual(["items", "total", "page", "take"]);
    expect(data.properties?.items?.items).toEqual({ $ref: "#/components/schemas/IntegrationWarehousePageRow" });
    expect(data.properties?.items?.maxItems).toBe(500);
    expect((detail.responses["200"].content["application/json"].schema.properties.data as { $ref?: string }).$ref)
        .toBe("#/components/schemas/IntegrationWarehouse");

    const schemas = doc.components.schemas as Record<string, Node>;
    expect(Object.keys(schemas.IntegrationWarehousePageRow?.properties ?? {}).sort())
        .toEqual(["address", "latitude", "longitude", "name", "slug", "type", "updated_at"]);
    expect(Object.keys(schemas.IntegrationWarehouse?.properties ?? {}).sort())
        .toEqual(["address", "created_at", "latitude", "longitude", "name", "outlets", "slug", "stock_role", "type", "updated_at"]);
    expect(schemas.IntegrationWarehouse?.properties?.outlets?.items).toEqual({ $ref: "#/components/schemas/IntegrationWarehouseOutlet" });
    expect(schemas.IntegrationWarehouse?.properties?.outlets?.maxItems).toBe(500);
    expect(Object.keys(schemas.IntegrationWarehouseOutlet?.properties ?? {}).sort()).toEqual(["code", "name", "priority", "slug", "type"]);
    for (const name of ["IntegrationWarehousePageRow", "IntegrationWarehouse", "IntegrationWarehouseOutlet"]) {
        expect(schemas[name]?.additionalProperties, name).toBe(false);
        expect(JSON.stringify(schemas[name])).not.toMatch(/"(id|updated_by|deleted_at)"/);
    }
});

test("outlet reads document the scope, the query bounds, the 404, and strict bodies without id, updated_by, or deleted_at", () => {
    const doc = buildIntegrationOpenApi();
    const list = doc.paths["/outlets"].get;
    const detail = doc.paths["/outlets/{code}"].get;
    expect([list.operationId, detail.operationId]).toEqual(["listOutlets", "getOutlet"]);
    expect([list.tags, detail.tags]).toEqual([["outlet"], ["outlet"]]);
    expect(list.description).toContain("integration:outlet:read");
    expect(detail.description).toContain("integration:outlet:read");
    expect(list.parameters.map((param) => param.name)).toEqual(["page", "take", "search", "type", "sortBy", "sortOrder"]);
    expect(list.parameters.find((param) => param.name === "take")?.schema).toEqual({ type: "integer", minimum: 1, maximum: 500, default: 25 });
    expect(list.parameters.find((param) => param.name === "type")?.schema).toEqual({ type: "string", enum: ["RETAIL", "ONLINE", "POPUP"] });
    expect(list.parameters.find((param) => param.name === "sortBy")?.schema).toEqual({ type: "string", enum: ["code", "name", "type", "updated_at"], default: "updated_at" });
    expect(detail.parameters.map((param) => [param.name, param.in, param.required])).toEqual([["code", "path", true]]);
    expect(Object.keys(list.responses)).toEqual(["200", "400", "401", "403", "422", "429"]);
    expect(Object.keys(detail.responses)).toEqual(["200", "400", "401", "403", "404", "422", "429"]);
    expect(list.responses["422"].description).toContain("created_at");
    expect(detail.responses["404"].description).toContain("NOT_FOUND");

    type Node = { required?: string[]; additionalProperties?: boolean; properties?: Record<string, { $ref?: string; items?: unknown; maxItems?: number }> };
    const data = list.responses["200"].content["application/json"].schema.properties.data as Node;
    expect(data.required).toEqual(["items", "total", "page", "take"]);
    expect(data.properties?.items?.items).toEqual({ $ref: "#/components/schemas/IntegrationOutletPageRow" });
    expect(data.properties?.items?.maxItems).toBe(500);
    expect((detail.responses["200"].content["application/json"].schema.properties.data as { $ref?: string }).$ref)
        .toBe("#/components/schemas/IntegrationOutletDetail");

    const schemas = doc.components.schemas as Record<string, Node>;
    expect(Object.keys(schemas.IntegrationOutletPageRow?.properties ?? {}).sort())
        .toEqual(["code", "name", "phone", "slug", "suppliers", "type", "updated_at"]);
    expect(Object.keys(schemas.IntegrationOutletDetail?.properties ?? {}).sort())
        .toEqual(["address", "code", "created_at", "latitude", "longitude", "name", "phone", "slug", "suppliers", "type", "updated_at"]);
    for (const name of ["IntegrationOutletPageRow", "IntegrationOutletDetail"]) {
        expect(schemas[name]?.properties?.suppliers?.items, name).toEqual({ $ref: "#/components/schemas/IntegrationOutletSupplier" });
        expect(schemas[name]?.properties?.suppliers?.maxItems, name).toBe(100);
    }
    expect(Object.keys(schemas.IntegrationOutletSupplier?.properties ?? {}).sort()).toEqual(["name", "priority", "slug"]);
    for (const name of ["IntegrationOutletPageRow", "IntegrationOutletDetail", "IntegrationOutletSupplier"]) {
        expect(schemas[name]?.additionalProperties, name).toBe(false);
        expect(JSON.stringify(schemas[name])).not.toMatch(/"(id|updated_by|deleted_at)"/);
    }
});

test("outlet detail code param carries the no-whitespace, no-control-character pattern of the contract", () => {
    const code = buildIntegrationOpenApi().paths["/outlets/{code}"].get.parameters.find((param) => param.name === "code");
    const schema = code?.schema as { pattern?: string; minLength?: number; maxLength?: number };
    expect([schema.minLength, schema.maxLength]).toEqual([1, 50]);
    expect(schema.pattern).toBeDefined();
    const pattern = new RegExp(schema.pattern as string);
    expect(pattern.test("OUTLET-01")).toBe(true);
    for (const bad of ["A B", " A", "A\t", "A\n", "A\u0000", "A\u001f", "A\u007f"]) {
        expect(pattern.test(bad), JSON.stringify(bad)).toBe(false);
    }
    expect(code?.description).toContain("spasi");
});

test("outlet stock code param carries the no-control-character pattern of the contract", () => {
    const code = buildIntegrationOpenApi().paths["/outlets/{code}/stock"].get.parameters.find((param) => param.name === "code");
    const schema = code?.schema as { pattern?: string; minLength?: number; maxLength?: number };
    expect([schema.minLength, schema.maxLength]).toEqual([1, 50]);
    expect(schema.pattern).toBeDefined();
    const pattern = new RegExp(schema.pattern as string);
    expect(pattern.test("ITSTK#1")).toBe(true);
    for (const bad of ["A\t", "A\n", "A\u0000", "A\u001f", "A\u007f"]) {
        expect(pattern.test(bad), JSON.stringify(bad)).toBe(false);
    }
    expect(code?.description).toContain("karakter kontrol");
});

test("the cursor feed operation keeps its parameters and responses next to the new reads", () => {
    const op = buildIntegrationOpenApi().paths["/catalog/finished-goods"].get;
    expect(op.operationId).toBe("listCatalogFinishedGoods");
    expect(op.parameters.map((param) => param.name)).toEqual(["updated_since", "cursor", "take", "codes", "search"]);
    expect(Object.keys(op.responses)).toEqual(["200", "400", "401", "403", "422", "429"]);
});

test("outlet code is documented as editable, not as a fixed value (spec A9)", () => {
    const outlet = buildIntegrationOpenApi().components.schemas.IntegrationOutlet as { properties?: Record<string, { description?: string }> };
    expect(outlet.properties?.code?.description).toContain("dapat mengubah");
});

test("stock document operation documents the key header, the body limits, and every answer (BR2, BR16)", () => {
    const doc = buildIntegrationOpenApi();
    const op = doc.paths["/stock-documents"].post;
    expect(op.operationId).toBe("postStockDocument");
    expect(op.tags).toEqual(["stock-document"]);
    expect(op.parameters).toEqual([expect.objectContaining({ name: "Idempotency-Key", in: "header", required: true })]);
    expect(op.requestBody.content["application/json"].schema).toEqual({ $ref: "#/components/schemas/IntegrationStockDocument" });
    expect(Object.keys(op.responses)).toEqual(["200", "400", "401", "403", "409", "413", "422", "429", "503"]);
    expect(op.responses["400"].description).toContain("HTTP_EXCEPTION");
    expect(op.responses["400"].description).toContain("STOCK_QTY_OUT_OF_RANGE");
    expect(op.responses["409"].description).toContain("IDEMPOTENCY_CONFLICT");
    expect(op.responses["413"].description).toContain("512 KB");
    type Node = { required?: string[]; additionalProperties?: boolean; properties?: Record<string, Node>; items?: Node; minItems?: number; maxItems?: number; const?: unknown };
    const body = doc.components.schemas.IntegrationStockDocument as Node;
    expect(body.required).toEqual(["document_id", "kind", "location", "occurred_at", "lines"]);
    expect(body.additionalProperties).not.toBe(false);
    expect(body.properties?.lines).toMatchObject({ minItems: 1, maxItems: 200 });
    expect(body.properties?.lines?.items?.required).toEqual(["movement_id", "fg_code", "qty"]);
    expect(body.properties?.location?.properties?.type?.const).toBe("outlet");
    // The outlet code is the key of a stock document, not the slug (user decision 2026-10-26).
    expect(Object.keys(body.properties?.location?.properties ?? {})).toEqual(["type", "code"]);
    expect(body.properties?.location?.required).toEqual(["type", "code"]);
    const result = doc.components.schemas.IntegrationStockDocumentResult as Node;
    expect(result.additionalProperties).toBe(false);
    expect(result.required).toEqual(["document_id", "status", "movement_ids"]);
    for (const code of ["IDEMPOTENCY_CONFLICT", "PAYLOAD_TOO_LARGE", "HTTP_EXCEPTION", "STOCK_QTY_OUT_OF_RANGE"]) {
        expect(JSON.stringify(doc.components.schemas.Error)).toContain(code);
    }
});

test("outlet stock texts say that stock documents change the stock and that negative rows are listed (BR19)", () => {
    const op = buildIntegrationOpenApi().paths["/outlets/{code}/stock"].get;
    const data = op.responses["200"].content["application/json"].schema.properties.data as { description: string };
    expect(data.description).toContain("qty selain 0");
    expect(op.description).toContain("dokumen stok");
    expect(op.description).toContain("bulan-bulan sesudahnya");
    expect(op.description).not.toContain("Penjualan di outlet tidak mengubah stok ERP");
});

test("stock document texts name the plan-2 rules: client outlet, sign per kind, period window (BR4, BR9, BR12)", () => {
    const doc = buildIntegrationOpenApi();
    const op = doc.paths["/stock-documents"].post;
    const body = doc.components.schemas.IntegrationStockDocument as { properties?: Record<string, { description?: string }> };
    expect(op.responses["422"].description).toContain("outlet belum diatur untuk client ini");
    expect(op.responses["422"].description).toContain("tanda qty");
    expect(op.responses["422"].description).toContain("6 bulan");
    expect(body.properties?.location?.description).toContain("diatur untuk client ini");
    expect(body.properties?.location?.description).toContain("code outlet");
    expect(body.properties?.occurred_at?.description).toContain("24 jam");
    expect(body.properties?.lines?.description).toContain("tanda");
});

test("forecast group read documents the scope, the query bounds, strict sections, and no sales or forecast field", () => {
    const doc = buildIntegrationOpenApi();
    const list = doc.paths["/forecast-groups"].get;
    expect(list.operationId).toBe("listForecastGroups");
    expect(list.tags).toEqual(["forecast-group"]);
    expect(list.description).toContain("integration:forecast-group:read");
    expect(list.parameters.map((param) => param.name)).toEqual(["page", "take", "search"]);
    expect(list.parameters.find((param) => param.name === "take")?.schema).toEqual({ type: "integer", minimum: 1, maximum: 100, default: 25 });
    expect(list.parameters.find((param) => param.name === "search")?.schema).toEqual({ type: "string", maxLength: 100 });
    expect(Object.keys(list.responses)).toEqual(["200", "400", "401", "403", "422", "429", "503"]);
    expect(list.responses["422"].description).toContain("VALIDATION_ERROR");
    expect(list.responses["503"].description).toContain("INTEGRATION_BUSY");

    type Node = { required?: string[]; additionalProperties?: boolean; properties?: Record<string, { $ref?: string; items?: unknown; maxItems?: number; enum?: string[] }> };
    const data = list.responses["200"].content["application/json"].schema.properties.data as Node;
    expect(data.required).toEqual(["items", "total", "page", "take"]);
    expect(data.properties?.items?.items).toEqual({ $ref: "#/components/schemas/IntegrationForecastGroupSection" });
    expect(data.properties?.items?.maxItems).toBe(100);

    const schemas = doc.components.schemas as Record<string, Node>;
    expect(Object.keys(schemas.IntegrationForecastGroupSection?.properties ?? {}).sort()).toEqual(["id", "kind", "member_count", "members", "name"]);
    expect(schemas.IntegrationForecastGroupSection?.properties?.members?.items).toEqual({ $ref: "#/components/schemas/IntegrationForecastGroupMember" });
    expect(schemas.IntegrationForecastGroupSection?.properties?.members?.maxItems).toBe(500);
    expect(Object.keys(schemas.IntegrationForecastGroupMember?.properties ?? {}).sort()).toEqual(["code", "name", "role", "slug", "status"]);
    for (const name of ["IntegrationForecastGroupSection", "IntegrationForecastGroupMember"]) {
        expect(schemas[name]?.additionalProperties, name).toBe(false);
        expect(JSON.stringify(schemas[name])).not.toMatch(/"(qty|issuance|version|deleted_at|updated_by|distribution_percentage|safety_percentage)"/);
    }
});

test("the Warehouse stock_role enum keeps its two published values, without IN_TRANSIT (ADR 0009, H06)", () => {
    const schemas = buildIntegrationOpenApi().components.schemas as Record<string, { properties?: Record<string, { enum?: string[] }> }>;
    expect(schemas.IntegrationWarehouse?.properties?.stock_role?.enum).toEqual(["STANDARD", "QC_INCOMING"]);
    expect(JSON.stringify(buildIntegrationOpenApi())).not.toContain("IN_TRANSIT");
});
