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
    for (const name of ["IntegrationFG", "IntegrationOutlet"]) {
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
