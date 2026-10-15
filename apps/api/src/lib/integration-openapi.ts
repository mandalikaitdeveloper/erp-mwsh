import { z } from "zod";
import { zDate } from "@erp/shared/lib/boundary";
import { ResponseIntegrationFGSchema } from "@erp/shared/integration/catalog/fg/fg.schema";
import { ResponseIntegrationOutletSchema } from "@erp/shared/integration/catalog/outlet/outlet.schema";

type JsonSchema = Record<string, unknown>;

// zDate (union Date | ISO string) → string date-time di wire; tanpa override hasilnya {} (unrepresentable).
const toSchema = (schema: z.ZodType): JsonSchema => {
    const { $schema: _dialect, ...rest } = z.toJSONSchema(schema, {
        io: "output",
        unrepresentable: "any",
        override: (ctx) => {
            if (ctx.zodSchema === zDate) {
                for (const key of Object.keys(ctx.jsonSchema)) delete ctx.jsonSchema[key];
                Object.assign(ctx.jsonSchema, { type: "string", format: "date-time" });
                return;
            }
            // Tanpa format, generator Go memilih float32 (koordinat 106.816667 terpotong); double = float64.
            const type = ctx.jsonSchema.type;
            const isNumber = type === "number" || (Array.isArray(type) && type.includes("number"));
            if (isNumber && ctx.jsonSchema.format === undefined) ctx.jsonSchema.format = "double";
        },
    });
    return rest;
};

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

const pageSchema = (item: string) => ({
    type: "object", additionalProperties: false, required: ["items", "next_cursor", "server_time"],
    description: "Full sync (tanpa updated_since): record aktif urut slug. Incremental (dengan updated_since): urut (updated_at, slug), termasuk tombstone deleted_at. next_cursor null = halaman terakhir.",
    properties: {
        items: { type: "array", items: ref(item) },
        next_cursor: { type: ["string", "null"] },
        server_time: { type: "string", format: "date-time", description: "Jam server saat request diproses. Simpan nilai halaman pertama sebuah run sebagai watermark." },
    },
});

const PARAMETERS = [
    { name: "updated_since", in: "query", required: false, description: "ISO-8601 date-time. Mengaktifkan incremental sync (record dengan updated_at > nilai ini, termasuk yang dihapus).", schema: { type: "string", format: "date-time" } },
    { name: "cursor", in: "query", required: false, description: "Nilai next_cursor dari halaman sebelumnya pada mode yang sama (full atau incremental).", schema: { type: "string" } },
    { name: "take", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 500, default: 100 } },
    { name: "codes", in: "query", required: false, description: "Daftar code dipisah koma: 1–100 kode, unik, total maksimal 1900 karakter (1901–2000 karakter → 422 VALIDATION_ERROR; lebih dari 2000 karakter → 400 INVALID_INPUT dari sanitizer global; pecah menjadi beberapa request).", schema: { type: "string", maxLength: 1900 } },
    { name: "search", in: "query", required: false, description: "Cari di code atau name (case-insensitive).", schema: { type: "string", minLength: 1, maxLength: 100 } },
];

const errorResponse = (description: string) => ({ description, content: { "application/json": { schema: ref("Error") } } });

const operation = (operationId: string, summary: string, item: string) => ({
    operationId,
    summary,
    tags: ["catalog"],
    parameters: PARAMETERS,
    responses: {
        "200": {
            description: "OK",
            content: {
                "application/json": {
                    schema: {
                        type: "object", additionalProperties: false, required: ["status", "data"],
                        properties: { status: { const: "success" }, data: pageSchema(item) },
                    },
                },
            },
        },
        "400": errorResponse("INVALID_INPUT — query param melebihi 2000 karakter atau mengandung null byte (ditolak sanitizer global sebelum validasi schema; tanpa details)."),
        "401": errorResponse("INTEGRATION_UNAUTHORIZED — key tidak ada, salah format, tidak dikenal, revoked, atau expired."),
        "403": errorResponse("INTEGRATION_CLIENT_SUSPENDED atau INTEGRATION_FORBIDDEN_SCOPE."),
        "422": errorResponse("VALIDATION_ERROR — query tidak valid (lihat details)."),
        "429": { ...errorResponse("RATE_LIMIT_EXCEEDED — batas per client terlampaui atau IP terkena batas global; RATE_LIMIT_BLOCKED — IP diblokir sementara karena terus melampaui batas global. Keduanya menyertakan Retry-After (detik)."), headers: { "Retry-After": { schema: { type: "integer" } } } },
    },
});

export const buildIntegrationOpenApi = () => ({
    openapi: "3.1.0",
    info: {
        title: "ERP Integration API",
        version: "1.0.0",
        description: "API server-to-server untuk aplikasi internal. Autentikasi: Authorization: Bearer erp_<prefix>_<secret>. Abaikan field yang tidak dikenal.",
    },
    servers: [{ url: "/api/integration/v1" }],
    security: [{ apiKey: [] }],
    paths: {
        "/catalog/finished-goods": { get: operation("listCatalogFinishedGoods", "Katalog finished goods", "IntegrationFG") },
        "/catalog/outlets": { get: operation("listCatalogOutlets", "Katalog outlet", "IntegrationOutlet") },
    },
    components: {
        securitySchemes: { apiKey: { type: "http", scheme: "bearer", bearerFormat: "erp_<prefix>_<secret>" } },
        schemas: {
            IntegrationFG: toSchema(ResponseIntegrationFGSchema),
            IntegrationOutlet: toSchema(ResponseIntegrationOutletSchema),
            Error: {
                type: "object",
                required: ["success", "error", "message", "code", "requestId"],
                properties: {
                    success: { const: false },
                    error: { type: "string" },
                    message: { type: "string" },
                    code: { type: "string", description: "Kode stabil: INVALID_INPUT, INTEGRATION_UNAUTHORIZED, INTEGRATION_CLIENT_SUSPENDED, INTEGRATION_FORBIDDEN_SCOPE, VALIDATION_ERROR, RATE_LIMIT_EXCEEDED, RATE_LIMIT_BLOCKED." },
                    requestId: { type: "string", description: "Sertakan saat melaporkan masalah." },
                    details: { description: "Hanya untuk VALIDATION_ERROR: daftar issue per field." },
                },
            },
        },
    },
});

export const serializeIntegrationOpenApi = (): string => `${JSON.stringify(buildIntegrationOpenApi(), null, 2)}\n`;
