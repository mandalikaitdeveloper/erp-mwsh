import { expect, test } from "bun:test";
import { buildIntegrationOpenApi, serializeIntegrationOpenApi } from "../../lib/integration-openapi.js";

const DOC_PATH = new URL("../../../../../docs/integration/openapi.v1.json", import.meta.url);

test("committed OpenAPI document matches the generator (run `bun run integration:openapi`)", async () => {
    expect(await Bun.file(DOC_PATH).text()).toBe(serializeIntegrationOpenApi());
});

test("document is OpenAPI 3.1 with both catalog operations behind bearer auth", () => {
    const doc = buildIntegrationOpenApi();
    const params = doc.paths["/catalog/finished-goods"].get.parameters.map((param) => param.name);
    expect(params).toEqual(["updated_since", "cursor", "take", "codes", "search"]);
    expect(doc.openapi).toBe("3.1.0");
    expect(Object.keys(doc.paths).sort()).toEqual(["/catalog/finished-goods", "/catalog/outlets"]);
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
