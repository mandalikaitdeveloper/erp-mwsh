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

// Deskripsi per field (ASD-STE100: kalimat pendek, satu makna per istilah). Disisipkan di sini agar kontrak Zod tidak berubah.
const COMMON_FIELDS: Record<string, string> = {
    slug: "ID stabil dari record. Pakai sebagai kunci upsert. Nilai tidak berubah bila nama berubah.",
    code: "Kode record. Nilai tidak berubah.",
    name: "Nama record.",
    created_at: "Waktu ERP membuat record.",
    updated_at: "Waktu perubahan terakhir. Incremental sync memakai nilai ini.",
    deleted_at: "Waktu ERP menghapus record. Bila terisi, hapus atau sembunyikan record di sisi Anda.",
};
const FIELD_DESCRIPTIONS: Record<string, Record<string, string>> = {
    IntegrationFG: {
        ...COMMON_FIELDS,
        code: "Kode SKU finished goods. Nilai tidak berubah.",
        gender: "Target gender produk.",
        status: "Status produk. ERP tetap mengirim produk DISCONTINUE.",
        size: "Ukuran produk dalam angka. Null bila ukuran tidak ada.",
        category: "Nama kategori. Null bila kategori tidak ada.",
        unit: "Nama unit, misalnya PCS. Null bila unit tidak ada.",
        description: "Deskripsi produk. Null bila deskripsi tidak ada.",
        is_others: "Tanda Others di master finished goods ERP.",
    },
    IntegrationOutlet: {
        ...COMMON_FIELDS,
        code: "Kode outlet. Nilai tidak berubah.",
        type: "Tipe outlet.",
        phone: "Nomor telepon outlet. Null bila nomor tidak ada.",
        address: "Alamat outlet. Null bila alamat tidak ada.",
        latitude: "Koordinat lintang. Null bila koordinat tidak ada.",
        longitude: "Koordinat bujur. Null bila koordinat tidak ada.",
    },
};

const withFieldDescriptions = (name: string, schema: JsonSchema): JsonSchema => {
    const properties = schema.properties as Record<string, JsonSchema> | undefined;
    if (!properties) return schema;
    const described = Object.fromEntries(Object.entries(properties).map(([field, prop]) => {
        const description = FIELD_DESCRIPTIONS[name]?.[field];
        return [field, description ? { ...prop, description } : prop];
    }));
    return { ...schema, properties: described };
};

const pageSchema = (item: string) => ({
    type: "object", additionalProperties: false, required: ["items", "next_cursor", "server_time"],
    description: "Satu halaman data. Full sync (tanpa updated_since) mengirim record aktif, urut slug. Incremental sync (dengan updated_since) mengirim semua perubahan, urut updated_at lalu slug. Incremental sync juga mengirim record yang dihapus (deleted_at terisi).",
    properties: {
        items: { type: "array", items: ref(item) },
        next_cursor: { type: ["string", "null"], description: "Cursor untuk halaman berikutnya. Bila null, halaman ini adalah halaman terakhir." },
        server_time: { type: "string", format: "date-time", description: "Waktu server saat ERP memproses request. Simpan nilai dari halaman pertama sebagai watermark." },
    },
});

const PARAMETERS = [
    { name: "updated_since", in: "query", required: false, description: "Waktu ISO-8601. Bila diisi, ERP mengirim record dengan updated_at lebih besar dari nilai ini. ERP juga mengirim record yang dihapus.", schema: { type: "string", format: "date-time" } },
    { name: "cursor", in: "query", required: false, description: "Isi dengan next_cursor dari halaman sebelumnya. Pakai mode sync yang sama (full atau incremental).", schema: { type: "string" } },
    { name: "take", in: "query", required: false, description: "Jumlah record per halaman.", schema: { type: "integer", minimum: 1, maximum: 500, default: 100 } },
    { name: "codes", in: "query", required: false, description: "Daftar code, dipisah koma. Isi 1–100 code yang unik. Panjang total maksimal 1900 karakter. Panjang 1901–2000 karakter → 422 VALIDATION_ERROR. Panjang lebih dari 2000 karakter → 400 INVALID_INPUT dari sanitizer global. Bila daftar terlalu panjang, bagi daftar menjadi beberapa request.", schema: { type: "string", maxLength: 1900 } },
    { name: "search", in: "query", required: false, description: "Cari teks di code atau name. Huruf besar dan huruf kecil dianggap sama.", schema: { type: "string", minLength: 1, maxLength: 100 } },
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
        "400": errorResponse("INVALID_INPUT. Satu query param lebih dari 2000 karakter atau berisi null byte. Sanitizer global menolak request sebelum validasi schema. Response tidak berisi details."),
        "401": errorResponse("INTEGRATION_UNAUTHORIZED. Key tidak ada, salah format, tidak dikenal, sudah di-revoke, atau sudah kedaluwarsa."),
        "403": errorResponse("INTEGRATION_CLIENT_SUSPENDED: admin menangguhkan client. INTEGRATION_FORBIDDEN_SCOPE: client tidak punya scope untuk endpoint ini."),
        "422": errorResponse("VALIDATION_ERROR. Query tidak valid. Lihat details untuk field yang salah."),
        "429": { ...errorResponse("RATE_LIMIT_EXCEEDED: client atau IP melewati batas request. RATE_LIMIT_BLOCKED: ERP memblokir IP sementara karena IP terus melewati batas global. Tunggu sesuai header Retry-After (detik), lalu ulangi request."), headers: { "Retry-After": { schema: { type: "integer" } } } },
    },
});

export const buildIntegrationOpenApi = () => ({
    openapi: "3.1.0",
    info: {
        title: "ERP Integration API",
        version: "1.0.0",
        description: "API server-to-server untuk aplikasi internal. Panggil API ini hanya dari server backend Anda. Kirim header Authorization: Bearer erp_<prefix>_<secret>. Abaikan field yang tidak dikenal.",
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
            IntegrationFG: withFieldDescriptions("IntegrationFG", toSchema(ResponseIntegrationFGSchema)),
            IntegrationOutlet: withFieldDescriptions("IntegrationOutlet", toSchema(ResponseIntegrationOutletSchema)),
            Error: {
                type: "object",
                required: ["success", "error", "message", "code", "requestId"],
                properties: {
                    success: { const: false },
                    error: { type: "string" },
                    message: { type: "string" },
                    code: { type: "string", description: "Kode error yang stabil: INVALID_INPUT, INTEGRATION_UNAUTHORIZED, INTEGRATION_CLIENT_SUSPENDED, INTEGRATION_FORBIDDEN_SCOPE, VALIDATION_ERROR, RATE_LIMIT_EXCEEDED, RATE_LIMIT_BLOCKED." },
                    requestId: { type: "string", description: "ID request. Sertakan ID ini saat Anda melapor masalah." },
                    details: { description: "Daftar masalah per field. Hanya ada pada VALIDATION_ERROR." },
                },
            },
        },
    },
});

export const serializeIntegrationOpenApi = (): string => `${JSON.stringify(buildIntegrationOpenApi(), null, 2)}\n`;
