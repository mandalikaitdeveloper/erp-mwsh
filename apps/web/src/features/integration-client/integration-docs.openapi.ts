import { z } from "zod";
// Sumber tunggal dokumentasi: file yang di-generate backend (`bun run integration:openapi`), bukan salinan teks.
import rawOpenApi from "@/../../../docs/integration/openapi.v1.json?raw";

type JsonSchemaNode = {
    type?: string | string[];
    format?: string;
    enum?: string[];
    const?: unknown;
    anyOf?: JsonSchemaNode[];
    $ref?: string;
    description?: string;
    minimum?: number;
    maximum?: number;
    minLength?: number;
    maxLength?: number;
    default?: unknown;
    properties?: Record<string, JsonSchemaNode>;
    required?: string[];
    items?: JsonSchemaNode;
};

const NodeSchema: z.ZodType<JsonSchemaNode> = z.lazy(() => z.looseObject({
    type: z.union([z.string(), z.array(z.string())]).optional(),
    format: z.string().optional(),
    enum: z.array(z.string()).optional(),
    const: z.unknown().optional(),
    anyOf: z.array(NodeSchema).optional(),
    $ref: z.string().optional(),
    description: z.string().optional(),
    minimum: z.number().optional(),
    maximum: z.number().optional(),
    minLength: z.number().optional(),
    maxLength: z.number().optional(),
    default: z.unknown().optional(),
    properties: z.record(z.string(), NodeSchema).optional(),
    required: z.array(z.string()).optional(),
    items: NodeSchema.optional(),
}));

const OperationSchema = z.object({
    operationId: z.string(),
    summary: z.string(),
    tags: z.array(z.string()).min(1),
    parameters: z.array(z.object({
        name: z.string(), in: z.enum(["query", "path"]), required: z.boolean(), description: z.string().optional(), schema: NodeSchema,
    })),
    responses: z.record(z.string(), z.object({
        description: z.string(),
        content: z.object({ "application/json": z.object({ schema: NodeSchema }) }).optional(),
    })),
});

// A write operation (POST) is listed by name only; its body contract lives in the README and the OpenAPI file.
const WriteOperationSchema = z.object({
    operationId: z.string(),
    summary: z.string(),
    tags: z.array(z.string()).min(1),
});

const PathItemSchema = z.object({ get: OperationSchema.optional(), post: WriteOperationSchema.optional() })
    .refine((item) => item.get !== undefined || item.post !== undefined, "OpenAPI: path tanpa operasi get atau post");

const DocumentSchema = z.object({
    openapi: z.string(),
    info: z.object({ title: z.string(), version: z.string(), description: z.string() }),
    servers: z.array(z.object({ url: z.string() })).min(1),
    paths: z.record(z.string(), PathItemSchema),
    components: z.object({
        schemas: z.record(z.string(), NodeSchema),
        securitySchemes: z.object({ apiKey: z.object({ bearerFormat: z.string() }) }),
    }),
});

export type DocField = { name: string; type: string; required: boolean; description?: string; enumValues?: string[] };
export type DocParam = { name: string; in: "query" | "path"; type: string; required: boolean; description?: string; constraints: string };
export type DocResponse = { status: string; description: string };
// page = { items, next_cursor, server_time }; object = one record in data (a detail such as one warehouse).
export type DocResponseKind = "page" | "object";
export type DocEndpoint = {
    method: "GET"; path: string; operationId: string; summary: string; tag: string;
    params: DocParam[]; itemSchema: string; response: DocResponseKind; envelopeFields: DocField[]; responses: DocResponse[];
};
export type DocWriteEndpoint = { method: "POST"; path: string; operationId: string; summary: string; tag: string };
export type IntegrationApiDoc = {
    title: string; version: string; description: string; serverPath: string; bearerFormat: string;
    endpoints: DocEndpoint[]; writeEndpoints: DocWriteEndpoint[]; schemas: Record<string, DocField[]>;
};

const refName = (ref: string): string => ref.split("/").pop() ?? ref;

const typeLabel = (node: JsonSchemaNode): string => {
    if (node.$ref) return refName(node.$ref);
    if (node.anyOf) return node.anyOf.map(typeLabel).join(" | ");
    if (node.const !== undefined) return JSON.stringify(node.const);
    const types = Array.isArray(node.type) ? node.type : node.type ? [node.type] : ["any"];
    return types.map((t) => (t !== "null" && node.format ? `${t} (${node.format})` : t)).join(" | ");
};

const constraintsOf = (node: JsonSchemaNode): string => [
    node.minimum !== undefined && `min ${node.minimum}`,
    node.maximum !== undefined && `maks ${node.maximum}`,
    node.minLength !== undefined && `min ${node.minLength} karakter`,
    node.maxLength !== undefined && `maks ${node.maxLength} karakter`,
    node.default !== undefined && `default ${String(node.default)}`,
].filter((part): part is string => typeof part === "string").join(" · ");

const fieldsOf = (node: JsonSchemaNode): DocField[] =>
    Object.entries(node.properties ?? {}).map(([name, prop]) => ({
        name,
        type: typeLabel(prop),
        required: node.required?.includes(name) ?? false,
        description: prop.description,
        enumValues: prop.enum,
    }));

const dataOf = (operation: z.infer<typeof OperationSchema>): JsonSchemaNode | undefined =>
    operation.responses["200"]?.content?.["application/json"].schema.properties?.data;

// Halaman 200 = { status, data: { items: [$ref], next_cursor, server_time } }; detail 200 = { status, data: $ref }.
const itemSchemaOf = (operation: z.infer<typeof OperationSchema>): { itemSchema: string; response: DocResponseKind } => {
    const data = dataOf(operation);
    const pageRef = data?.properties?.items?.items?.$ref;
    if (pageRef) return { itemSchema: refName(pageRef), response: "page" };
    if (data?.$ref) return { itemSchema: refName(data.$ref), response: "object" };
    throw new Error(`OpenAPI: ${operation.operationId} tidak punya schema item pada response 200`);
};

// Field data selain halaman standar; katalog tidak punya, stok outlet punya outlet dan last_updated_at.
const PAGE_FIELDS = new Set(["items", "next_cursor", "server_time"]);
const envelopeFieldsOf = (operation: z.infer<typeof OperationSchema>): DocField[] => {
    const data = dataOf(operation);
    return data ? fieldsOf(data).filter((field) => !PAGE_FIELDS.has(field.name)) : [];
};

// Removed in S4-1 BR19. The generated document still lists the purchase order paths until the backend
// track regenerates it; the panel must not show them.
const REMOVED_TAGS: readonly string[] = ["purchase-order"];

export const parseIntegrationOpenApi = (raw: string): IntegrationApiDoc => {
    const doc = DocumentSchema.parse(JSON.parse(raw));
    return {
        title: doc.info.title,
        version: doc.info.version,
        description: doc.info.description,
        serverPath: doc.servers[0]!.url,
        bearerFormat: doc.components.securitySchemes.apiKey.bearerFormat,
        endpoints: Object.entries(doc.paths).flatMap(([path, { get }]) => (get && !REMOVED_TAGS.includes(get.tags[0]!) ? [{
            method: "GET" as const,
            path,
            operationId: get.operationId,
            summary: get.summary,
            tag: get.tags[0]!,
            params: get.parameters.map((param) => ({
                name: param.name, in: param.in, type: typeLabel(param.schema), required: param.required,
                description: param.description, constraints: constraintsOf(param.schema),
            })),
            ...itemSchemaOf(get),
            envelopeFields: envelopeFieldsOf(get),
            responses: Object.entries(get.responses).map(([status, response]) => ({ status, description: response.description })),
        }] : [])),
        writeEndpoints: Object.entries(doc.paths).flatMap(([path, { post }]) => (post ? [{
            method: "POST" as const, path, operationId: post.operationId, summary: post.summary, tag: post.tags[0]!,
        }] : [])),
        schemas: Object.fromEntries(Object.entries(doc.components.schemas).map(([name, node]) => [name, fieldsOf(node)])),
    };
};

export const INTEGRATION_OPENAPI_RAW: string = rawOpenApi;
export const INTEGRATION_OPENAPI_FILENAME = "erp-integration-openapi.v1.json";
export const integrationApiDoc: IntegrationApiDoc = parseIntegrationOpenApi(rawOpenApi);

// Dua daftar katalog berkursor (finished goods dan outlet) berbagi parameter; endpoint katalog per halaman tidak.
export const isCursorCatalog = (endpoint: DocEndpoint): boolean =>
    endpoint.tag === "catalog" && endpoint.params.some((param) => param.name === "cursor");

// Bila semua endpoint memakai parameter yang sama (urutan & nama), tampilkan sekali saja.
export const sharedParamsOf = (endpoints: DocEndpoint[]): DocParam[] | null => {
    const [first, ...rest] = endpoints;
    if (!first) return null;
    const key = (params: DocParam[]) => params.map((p) => `${p.name}:${p.type}:${p.constraints}`).join("|");
    return rest.every((endpoint) => key(endpoint.params) === key(first.params)) ? first.params : null;
};
