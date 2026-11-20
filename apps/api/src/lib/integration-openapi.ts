import { z } from "zod";
import { zDate } from "@erp/shared/lib/boundary";
import {
    INTEGRATION_FG_PAGE_MAX_TAKE, ResponseIntegrationFGFilterOptionsSchema, ResponseIntegrationFGPageRowSchema,
    ResponseIntegrationFGSchema,
} from "@erp/shared/integration/catalog/fg/fg.schema";
import { FG_STATUS, GENDER, OUTLET_TYPE, WAREHOUSE_TYPE } from "@erp/shared/enums";
import {
    INTEGRATION_OUTLET_PAGE_MAX_TAKE, INTEGRATION_OUTLET_SORT_KEYS, ResponseIntegrationOutletDetailSchema,
    ResponseIntegrationOutletPageRowSchema, ResponseIntegrationOutletSupplierSchema,
} from "@erp/shared/integration/outlet/outlet.schema";
import {
    INTEGRATION_FORECAST_GROUP_PAGE_MAX_TAKE,
    ResponseIntegrationForecastGroupMemberSchema, ResponseIntegrationForecastGroupSectionSchema,
} from "@erp/shared/integration/forecast-group/forecast-group.schema";
import {
    INTEGRATION_WAREHOUSE_PAGE_MAX_TAKE, ResponseIntegrationWarehouseDetailSchema,
    ResponseIntegrationWarehouseOutletSchema, ResponseIntegrationWarehousePageRowSchema,
} from "@erp/shared/integration/warehouse/warehouse.schema";
import { WAREHOUSE_SORT_KEYS } from "@erp/shared/warehouse/warehouse.schema";
import { ResponseIntegrationOutletSchema } from "@erp/shared/integration/catalog/outlet/outlet.schema";
import {
    ResponseIntegrationOutletStockItemSchema, ResponseIntegrationOutletStockOutletSchema,
} from "@erp/shared/integration/outlet-stock/outlet-stock.schema";
import {
    RequestIntegrationStockDocumentSchema, ResponseIntegrationStockDocumentSchema,
} from "@erp/shared/integration/stock-document/stock-document.schema";
import { ResponseIntegrationPurchaseOrderSchema } from "@erp/shared/integration/purchase-order/purchase-order.schema";

type JsonSchema = Record<string, unknown>;

// zDate (union Date | ISO string) → string date-time di wire; tanpa override hasilnya {} (unrepresentable).
// A request body uses io "input": its objects stay open, so a client may send fields that ERP ignores.
const toSchema = (schema: z.ZodType, io: "input" | "output" = "output"): JsonSchema => {
    const { $schema: _dialect, ...rest } = z.toJSONSchema(schema, {
        io,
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
    IntegrationFGPageRow: {
        ...COMMON_FIELDS,
        code: "Kode SKU finished goods. Nilai tidak berubah.",
        gender: "Target gender produk.",
        status: "Status produk. Daftar halaman mengirim semua status, termasuk DISCONTINUE.",
        size: "Ukuran produk dalam angka. Null bila ukuran tidak ada.",
        category: "Nama kategori. Null bila kategori tidak ada.",
        unit: "Nama unit, misalnya PCS. Null bila unit tidak ada.",
        is_others: "Tanda Others di master finished goods ERP.",
        deleted_at: "Selalu null. Daftar halaman hanya mengirim record aktif.",
    },
    IntegrationFGFilterOptions: {
        categories: "Kategori finished goods dari master ERP, urut name lalu slug. Maksimal 500. Pakai slug sebagai nilai category_slug.",
        sizes: "Ukuran finished goods dari master ERP, urut angka naik. Maksimal 500. Pakai nilai ini sebagai size.",
    },
    IntegrationOutlet: {
        ...COMMON_FIELDS,
        code: "Kode outlet, kunci outlet di dokumen stok. ERP mengunci kode ini selama outlet diatur untuk client integrasi; di luar itu admin ERP dapat mengubahnya.",
        type: "Tipe outlet.",
        phone: "Nomor telepon outlet. Null bila nomor tidak ada.",
        address: "Alamat outlet. Null bila alamat tidak ada.",
        latitude: "Koordinat lintang. Null bila koordinat tidak ada.",
        longitude: "Koordinat bujur. Null bila koordinat tidak ada.",
    },
    IntegrationOutletStockOutlet: {
        slug: "ID stabil outlet. Nilai tidak berubah bila nama atau code berubah.",
        code: "Code outlet saat ini.",
        name: "Nama outlet.",
        type: "Tipe outlet.",
    },
    IntegrationOutletStockItem: {
        fg_slug: "ID stabil finished goods. Nilai sama dengan slug di katalog finished goods.",
        fg_code: "Kode SKU finished goods. Nilai tidak berubah.",
        fg_name: "Nama finished goods.",
        qty: "Stok layak jual saat ini (kondisi GOOD). Stok reject tidak dihitung. Nilai 0 atau kurang berarti stok tidak tersedia. Nilai negatif berasal dari dokumen stok.",
        updated_at: "Waktu tulis terakhir pada data stok yang menentukan qty. Null bila ERP tidak punya data stok FG ini di outlet ini.",
    },
    IntegrationStockDocument: {
        document_id: "UUID dokumen dari aplikasi Anda. Kunci idempotensi per client. Nilai sama dengan header Idempotency-Key.",
        kind: "Jenis dokumen. ERP menyimpan nilai ini sebagai reason di setiap movement.",
        part: "Isi hanya bila satu dokumen sumber dipecah menjadi beberapa dokumen. ERP menerapkan setiap part sendiri.",
        source: "Asal dokumen. ERP menyimpan nilai ini sebagai informasi.",
        location: "Outlet tempat stok berubah, dengan code outlet ERP. Hanya type outlet. Code harus ada, tidak terhapus, dan diatur untuk client ini oleh admin ERP.",
        occurred_at: "Waktu kejadian dengan zona waktu. ERP menentukan bulan stok dari nilai ini (Asia/Jakarta). Maksimal 6 bulan ke belakang dan 24 jam ke depan; waktu di depan memakai bulan server.",
        recorded_at: "Waktu aplikasi Anda menerima kejadian. ERP menyimpan nilai ini sebagai informasi.",
        ref: "Dokumen sumber di aplikasi Anda. ERP menyimpan nilai ini sebagai informasi.",
        lines: "Baris stok, 1–200. Hanya fg_code dan qty yang mengubah stok. qty adalah perubahan bertanda; 0 tidak mengubah stok. Tanda qty mengikuti kind: sale, transfer_out, dan write_off ≤ 0; refund, transfer_in, transfer_cancel, dan receipt ≥ 0.",
        tenders: "Pembayaran. ERP menyimpan nilai ini sebagai informasi.",
        customer_ref: "ID pelanggan di aplikasi Anda. ERP menyimpan nilai ini sebagai informasi.",
    },
    IntegrationPurchaseOrder: {
        slug: "ID stabil PO. Pakai sebagai kunci upsert. Nilai tidak berubah.",
        po_number: "Nomor PO dari ERP, misalnya PO-202611-0142. ERP memberi nomor saat PO disetujui. Nilai tidak berubah.",
        status: "Status PO. Daftar hanya mengirim ORDERED dan PARTIALLY_RECEIVED. Detail juga mengirim RECEIVED dan CANCELLED.",
        category: "Jenis PO menurut supplier saat ini: FRAGRANCE, IMPORT, atau LOCAL. Client hanya membaca jenis PO yang dicentang admin ERP.",
        version: "Naik setiap kali PO berubah, termasuk penerimaan dan perubahan PO.",
        po_date: "Tanggal PO. Baca bagian tanggal saja.",
        expected_delivery_date: "Tanggal kirim rencana PO. Null bila tidak diisi. Baca bagian tanggal saja.",
        ordered_at: "Waktu PO disetujui, dalam UTC. Null bila tidak ada.",
        updated_at: "Waktu perubahan terakhir PO, dalam UTC.",
        supplier: "Supplier PO: code, nama, dan sumber (LOCAL atau IMPORT).",
        destination_warehouse: "Gudang tujuan PO. Null bila tidak diisi.",
        items: "Semua baris PO, urut waktu dibuat lalu id. Minimal satu baris.",
    },
    IntegrationPurchaseOrderItem: {
        slug: "ID stabil baris PO. Pakai sebagai kunci upsert baris.",
        rm: "Raw material baris: slug, code, nama, satuan, dan kategori. Code diambil dari snapshot baris, lalu barcode RM saat ini, lalu null.",
        ordered_qty: "Qty yang dipesan. Lebih dari 0, maksimal 2 desimal.",
        cancelled_qty: "Qty yang dibatalkan. Nilai 0 atau lebih.",
        received_qty: "Qty yang diterima: penerimaan bersih ditambah koreksi hitung bersih. Nilai 0 atau lebih.",
        missing_qty: "Qty kurang dari penerimaan lama sebelum QC. Nilai 0 pada data baru.",
        open_qty: "Qty sisa: ordered dikurangi cancelled, received, dan missing, minimal 0. Nilai sama dengan qty sisa di detail PO ERP.",
        expected_delivery_date: "Tanggal kirim rencana baris. Null bila tidak diisi.",
    },
    IntegrationWarehousePageRow: {
        slug: "ID stabil gudang. Pakai sebagai kunci baris. Nilai tidak berubah bila nama berubah.",
        name: "Nama gudang.",
        type: "Tipe gudang. Satu gudang punya satu tipe atau lebih: FINISH_GOODS, RAW_MATERIAL, atau keduanya.",
        address: "Alamat gudang. Null bila alamat tidak ada.",
        latitude: "Koordinat lintang. Null bila koordinat tidak ada.",
        longitude: "Koordinat bujur. Null bila koordinat tidak ada.",
        updated_at: "Waktu perubahan terakhir gudang.",
    },
    IntegrationWarehouse: {
        slug: "ID stabil gudang. Nilai tidak berubah bila nama berubah.",
        name: "Nama gudang.",
        type: "Tipe gudang. Satu gudang punya satu tipe atau lebih: FINISH_GOODS, RAW_MATERIAL, atau keduanya.",
        stock_role: "Peran stok gudang di ERP.",
        address: "Alamat gudang. Null bila alamat tidak ada.",
        latitude: "Koordinat lintang. Null bila koordinat tidak ada.",
        longitude: "Koordinat bujur. Null bila koordinat tidak ada.",
        created_at: "Waktu ERP membuat gudang.",
        updated_at: "Waktu perubahan terakhir gudang.",
        outlets: "Outlet aktif yang disuplai gudang ini, urut nama outlet. Maksimal 500.",
    },
    IntegrationWarehouseOutlet: {
        slug: "ID stabil outlet. Nilai tidak berubah bila nama atau code berubah.",
        code: "Code outlet saat ini.",
        name: "Nama outlet.",
        type: "Tipe outlet.",
        priority: "Prioritas gudang ini untuk outlet itu, bilangan bulat dari ERP. Tampilkan nilai apa adanya.",
    },
    IntegrationOutletPageRow: {
        slug: "ID stabil outlet. Pakai sebagai kunci baris. Nilai tidak berubah bila nama atau code berubah.",
        code: "Code outlet saat ini. Pakai code ini di path detail outlet.",
        name: "Nama outlet.",
        type: "Tipe outlet: RETAIL, ONLINE, atau POPUP.",
        phone: "Nomor telepon outlet. Null bila nomor tidak ada.",
        updated_at: "Waktu perubahan terakhir outlet.",
        suppliers: "Gudang aktif yang menyuplai outlet ini, urut priority naik, lalu nama gudang, lalu slug gudang. Maksimal 100.",
    },
    IntegrationOutletDetail: {
        slug: "ID stabil outlet. Nilai tidak berubah bila nama atau code berubah.",
        code: "Code outlet saat ini.",
        name: "Nama outlet.",
        type: "Tipe outlet: RETAIL, ONLINE, atau POPUP.",
        phone: "Nomor telepon outlet. Null bila nomor tidak ada.",
        address: "Alamat outlet. Null bila alamat tidak ada.",
        latitude: "Koordinat lintang. Null bila koordinat tidak ada.",
        longitude: "Koordinat bujur. Null bila koordinat tidak ada.",
        created_at: "Waktu ERP membuat outlet.",
        updated_at: "Waktu perubahan terakhir outlet.",
        suppliers: "Gudang aktif yang menyuplai outlet ini, urut priority naik, lalu nama gudang, lalu slug gudang. Maksimal 100.",
    },
    IntegrationOutletSupplier: {
        slug: "ID stabil gudang. Nilai tidak berubah bila nama berubah.",
        name: "Nama gudang.",
        priority: "Prioritas gudang ini untuk outlet itu, bilangan bulat dari ERP. Tampilkan nilai apa adanya.",
    },
    IntegrationForecastGroupSection: {
        kind: "GROUP untuk grup forecast ERP. UNGROUPED untuk bagian terakhir berisi FG tanpa grup.",
        id: "ID stabil grup (UUID, opak). Pakai sebagai kunci baris. Nilai tidak berubah bila nama berubah. Null untuk UNGROUPED.",
        name: "Nama grup. Null untuk UNGROUPED; tampilkan label sendiri.",
        member_count: "Jumlah FG yang belum dihapus di bagian ini, semua status, sebelum batas members. Di UNGROUPED dengan search, jumlah FG yang cocok.",
        members: "FG anggota, urut role (MAIN_BOTTLE, VIAL, ATOMIZER, SINGLE, tanpa role) lalu code. Maksimal 500 per bagian, 5.000 per halaman, dan 3 MiB JSON anggota per halaman. Bagian setelah batas halaman mengirim array kosong; bandingkan panjang array dengan member_count.",
    },
    IntegrationForecastGroupMember: {
        slug: "ID stabil FG. Pakai sebagai kunci baris.",
        code: "Kode SKU FG.",
        name: "Nama FG.",
        role: "Role FG di grupnya: MAIN_BOTTLE, VIAL, ATOMIZER, atau SINGLE. Null bila FG tidak punya role.",
        status: "Status FG di ERP. FG DISCONTINUE tetap muncul.",
    },
    IntegrationStockDocumentResult: {
        document_id: "document_id dari request.",
        status: "applied: ERP menerapkan dokumen sekarang. replayed: ERP sudah menerapkan dokumen ini sebelumnya.",
        movement_ids: "movement_id semua baris, urut baris. Baris dengan qty 0 juga ada.",
    },
};

// The PO lines become their own component, so docs and clients see one named line schema.
const withItemsRef = (schema: JsonSchema, item: string): JsonSchema => {
    const properties = schema.properties as Record<string, JsonSchema> | undefined;
    if (!properties?.items) return schema;
    return { ...schema, properties: { ...properties, items: { ...properties.items, items: ref(item) } } };
};
const purchaseOrderItemSchema = (): JsonSchema => {
    const items = (toSchema(ResponseIntegrationPurchaseOrderSchema).properties as Record<string, JsonSchema>).items as JsonSchema;
    return items.items as JsonSchema;
};

// The supplied outlets become their own component, like the PO lines.
const withOutletsRef = (schema: JsonSchema): JsonSchema => {
    const properties = schema.properties as Record<string, JsonSchema>;
    return { ...schema, properties: { ...properties, outlets: { ...properties.outlets, items: ref("IntegrationWarehouseOutlet") } } };
};

// The suppliers become their own component, like the supplied outlets.
const withSuppliersRef = (schema: JsonSchema): JsonSchema => {
    const properties = schema.properties as Record<string, JsonSchema>;
    return { ...schema, properties: { ...properties, suppliers: { ...properties.suppliers, items: ref("IntegrationOutletSupplier") } } };
};

// The section members become their own component, like the PO lines.
const withMembersRef = (schema: JsonSchema): JsonSchema => {
    const properties = schema.properties as Record<string, JsonSchema>;
    return { ...schema, properties: { ...properties, members: { ...properties.members, items: ref("IntegrationForecastGroupMember") } } };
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

const ERROR_400 = errorResponse("INVALID_INPUT. Satu query param lebih dari 2000 karakter atau berisi null byte. Sanitizer global menolak request sebelum validasi schema. Response tidak berisi details.");
const ERROR_401 = errorResponse("INTEGRATION_UNAUTHORIZED. Key tidak ada, salah format, tidak dikenal, sudah di-revoke, atau sudah kedaluwarsa.");
const ERROR_403 = errorResponse("INTEGRATION_CLIENT_SUSPENDED: admin menangguhkan client. INTEGRATION_FORBIDDEN_SCOPE: client tidak punya scope untuk endpoint ini.");
const ERROR_503 = { ...errorResponse("INTEGRATION_BUSY. Koneksi database ERP sedang penuh. Tunggu sesuai header Retry-After (detik), lalu ulangi request."), headers: { "Retry-After": { schema: { type: "integer" } } } };
const ERROR_429 = { ...errorResponse("RATE_LIMIT_EXCEEDED: client atau IP melewati batas request. RATE_LIMIT_BLOCKED: ERP memblokir IP sementara karena IP terus melewati batas global. Tunggu sesuai header Retry-After (detik), lalu ulangi request."), headers: { "Retry-After": { schema: { type: "integer" } } } };

const successResponse = (data: JsonSchema) => ({
    description: "OK",
    content: {
        "application/json": {
            schema: {
                type: "object", additionalProperties: false, required: ["status", "data"],
                properties: { status: { const: "success" }, data },
            },
        },
    },
});

const operation = (operationId: string, summary: string, item: string) => ({
    operationId,
    summary,
    tags: ["catalog"],
    parameters: PARAMETERS,
    responses: {
        "200": successResponse(pageSchema(item)),
        "400": ERROR_400,
        "401": ERROR_401,
        "403": ERROR_403,
        "422": errorResponse("VALIDATION_ERROR. Query tidak valid. Lihat details untuk field yang salah."),
        "429": ERROR_429,
    },
});

const FG_PAGE_PARAMETERS = [
    { name: "page", in: "query", required: false, description: "Nomor halaman, mulai dari 1. Nilai (page - 1) * take maksimal 2147483647. Halaman di luar data memberi items kosong dan total yang sama.", schema: { type: "integer", minimum: 1, maximum: 2147483647, default: 1 } },
    { name: "take", in: "query", required: false, description: "Jumlah record per halaman.", schema: { type: "integer", minimum: 1, maximum: INTEGRATION_FG_PAGE_MAX_TAKE, default: 25 } },
    { name: "search", in: "query", required: false, description: "Cari teks di code atau name. Huruf besar dan huruf kecil dianggap sama. Karakter % dan _ berlaku sebagai wildcard, sama seperti daftar finished goods di ERP.", schema: { type: "string", minLength: 1, maxLength: 100 } },
    { name: "category_slug", in: "query", required: false, description: "Slug kategori dari filter-options. Slug yang tidak ada memberi hasil kosong.", schema: { type: "string", minLength: 1, maxLength: 100 } },
    { name: "size", in: "query", required: false, description: "Ukuran produk dalam angka, dari filter-options. Ukuran yang tidak ada memberi hasil kosong.", schema: { type: "integer", minimum: 1, maximum: 2147483647 } },
    { name: "status", in: "query", required: false, description: "Status produk. Tanpa nilai ini ERP mengirim semua status.", schema: { type: "string", enum: [...FG_STATUS] } },
    { name: "gender", in: "query", required: false, description: "Target gender produk.", schema: { type: "string", enum: [...GENDER] } },
];

const fgPageData = {
    type: "object", additionalProperties: false, required: ["items", "total", "page", "take"],
    description: "Satu halaman finished goods aktif, urut updated_at terbaru lebih dulu, lalu slug. Record yang dihapus tidak ada di daftar ini dan tidak masuk total.",
    properties: {
        items: { type: "array", maxItems: INTEGRATION_FG_PAGE_MAX_TAKE, items: ref("IntegrationFGPageRow") },
        total: { type: "integer", minimum: 0, maximum: 2147483647, description: "Jumlah semua record yang cocok dengan filter, di semua halaman." },
        page: { type: "integer", minimum: 1, maximum: 2147483647, description: "Nomor halaman dari request." },
        take: { type: "integer", minimum: 1, maximum: INTEGRATION_FG_PAGE_MAX_TAKE, description: "Jumlah record per halaman dari request." },
    },
};

const fgPageOperation = {
    operationId: "listCatalogFinishedGoodsPage",
    summary: "Halaman finished goods dengan filter",
    description: "Halaman finished goods aktif untuk tampilan daftar. Semua filter berlaku bersamaan. Endpoint ini butuh scope integration:catalog:read. Pakai GET /catalog/finished-goods untuk sync data lengkap.",
    tags: ["catalog"],
    parameters: FG_PAGE_PARAMETERS,
    responses: {
        "200": successResponse(fgPageData),
        "400": ERROR_400,
        "401": ERROR_401,
        "403": ERROR_403,
        "422": errorResponse("VALIDATION_ERROR. Query tidak valid, query param tidak dikenal, atau offset (page - 1) * take melewati 2147483647. cursor, updated_since, codes, dan trash tidak berlaku di endpoint ini. Lihat details."),
        "429": ERROR_429,
    },
};

const fgFilterOptionsOperation = {
    operationId: "listCatalogFinishedGoodsFilterOptions",
    summary: "Opsi filter finished goods",
    description: "Kategori dan ukuran dari master finished goods ERP untuk filter daftar. Endpoint ini butuh scope integration:catalog:read. Endpoint ini tidak punya query param.",
    tags: ["catalog"],
    parameters: [],
    responses: {
        "200": successResponse(ref("IntegrationFGFilterOptions")),
        "400": ERROR_400,
        "401": ERROR_401,
        "403": ERROR_403,
        "429": ERROR_429,
    },
};

const WAREHOUSE_PAGE_PARAMETERS = [
    { name: "page", in: "query", required: false, description: "Nomor halaman, mulai dari 1. Nilai (page - 1) * take maksimal 2147483647. Halaman di luar data memberi items kosong dan total yang sama.", schema: { type: "integer", minimum: 1, maximum: 2147483647, default: 1 } },
    { name: "take", in: "query", required: false, description: "Jumlah gudang per halaman.", schema: { type: "integer", minimum: 1, maximum: INTEGRATION_WAREHOUSE_PAGE_MAX_TAKE, default: 25 } },
    { name: "search", in: "query", required: false, description: "Cari teks di name. Huruf besar dan huruf kecil dianggap sama. Karakter % dan _ berlaku sebagai wildcard, sama seperti daftar finished goods di ERP. Nilai kosong berarti tanpa pencarian.", schema: { type: "string", maxLength: 100 } },
    { name: "type", in: "query", required: false, description: "Tipe gudang. Gudang dengan dua tipe muncul di kedua tipe.", schema: { type: "string", enum: [...WAREHOUSE_TYPE] } },
    { name: "sortBy", in: "query", required: false, description: "Kolom urut. Gudang dengan nilai sama diurut slug naik.", schema: { type: "string", enum: [...WAREHOUSE_SORT_KEYS], default: "updated_at" } },
    { name: "sortOrder", in: "query", required: false, description: "Arah urut.", schema: { type: "string", enum: ["asc", "desc"], default: "desc" } },
];

const warehousePageData = {
    type: "object", additionalProperties: false, required: ["items", "total", "page", "take"],
    description: "Satu halaman gudang aktif. Record yang dihapus tidak ada di daftar ini dan tidak masuk total.",
    properties: {
        items: { type: "array", maxItems: INTEGRATION_WAREHOUSE_PAGE_MAX_TAKE, items: ref("IntegrationWarehousePageRow") },
        total: { type: "integer", minimum: 0, maximum: 2147483647, description: "Jumlah semua gudang yang cocok dengan filter, di semua halaman." },
        page: { type: "integer", minimum: 1, maximum: 2147483647, description: "Nomor halaman dari request." },
        take: { type: "integer", minimum: 1, maximum: INTEGRATION_WAREHOUSE_PAGE_MAX_TAKE, description: "Jumlah gudang per halaman dari request." },
    },
};

const listWarehousesOperation = {
    operationId: "listWarehouses",
    summary: "Halaman gudang dengan filter",
    description: "Halaman gudang aktif untuk tampilan daftar. Semua filter berlaku bersamaan. Endpoint ini butuh scope integration:warehouse:read.",
    tags: ["warehouse"],
    parameters: WAREHOUSE_PAGE_PARAMETERS,
    responses: {
        "200": successResponse(warehousePageData),
        "400": ERROR_400,
        "401": ERROR_401,
        "403": ERROR_403,
        "422": errorResponse("VALIDATION_ERROR. Query tidak valid, query param tidak dikenal, atau offset (page - 1) * take melewati 2147483647. cursor, trash, dan stock_role tidak berlaku di endpoint ini. Lihat details."),
        "429": ERROR_429,
    },
};

const getWarehouseOperation = {
    operationId: "getWarehouse",
    summary: "Detail gudang",
    description: "Satu gudang aktif menurut slug, dengan outlet aktif yang disuplai. Endpoint ini butuh scope integration:warehouse:read.",
    tags: ["warehouse"],
    parameters: [
        { name: "slug", in: "path", required: true, description: "Slug gudang dari daftar gudang. Huruf kecil, angka, dan tanda hubung, 1–255 karakter.", schema: { type: "string", pattern: "^[a-z0-9-]{1,255}$" } },
    ],
    responses: {
        "200": successResponse(ref("IntegrationWarehouse")),
        "400": ERROR_400,
        "401": ERROR_401,
        "403": ERROR_403,
        "404": errorResponse("NOT_FOUND. Slug tidak ada, atau ERP sudah menghapus gudang itu."),
        "422": errorResponse("VALIDATION_ERROR. Slug tidak sesuai format. Lihat details."),
        "429": ERROR_429,
    },
};

const OUTLET_PAGE_PARAMETERS = [
    { name: "page", in: "query", required: false, description: "Nomor halaman, mulai dari 1. Nilai (page - 1) * take maksimal 2147483647. Halaman di luar data memberi items kosong dan total yang sama.", schema: { type: "integer", minimum: 1, maximum: 2147483647, default: 1 } },
    { name: "take", in: "query", required: false, description: "Jumlah outlet per halaman.", schema: { type: "integer", minimum: 1, maximum: INTEGRATION_OUTLET_PAGE_MAX_TAKE, default: 25 } },
    { name: "search", in: "query", required: false, description: "Cari teks di name atau code. Huruf besar dan huruf kecil dianggap sama. Karakter % dan _ berlaku sebagai wildcard, sama seperti daftar finished goods di ERP. Nilai kosong berarti tanpa pencarian.", schema: { type: "string", maxLength: 100 } },
    { name: "type", in: "query", required: false, description: "Tipe outlet. Nilai harus sama persis.", schema: { type: "string", enum: [...OUTLET_TYPE] } },
    { name: "sortBy", in: "query", required: false, description: "Kolom urut. Outlet dengan nilai sama diurut slug naik.", schema: { type: "string", enum: [...INTEGRATION_OUTLET_SORT_KEYS], default: "updated_at" } },
    { name: "sortOrder", in: "query", required: false, description: "Arah urut.", schema: { type: "string", enum: ["asc", "desc"], default: "desc" } },
];

const outletPageData = {
    type: "object", additionalProperties: false, required: ["items", "total", "page", "take"],
    description: "Satu halaman outlet aktif. Outlet yang dihapus tidak ada di daftar ini dan tidak masuk total.",
    properties: {
        items: { type: "array", maxItems: INTEGRATION_OUTLET_PAGE_MAX_TAKE, items: ref("IntegrationOutletPageRow") },
        total: { type: "integer", minimum: 0, maximum: 2147483647, description: "Jumlah semua outlet yang cocok dengan filter, di semua halaman." },
        page: { type: "integer", minimum: 1, maximum: 2147483647, description: "Nomor halaman dari request." },
        take: { type: "integer", minimum: 1, maximum: INTEGRATION_OUTLET_PAGE_MAX_TAKE, description: "Jumlah outlet per halaman dari request." },
    },
};

const listOutletsOperation = {
    operationId: "listOutlets",
    summary: "Halaman outlet dengan filter",
    description: "Halaman outlet aktif untuk tampilan daftar, dengan gudang aktif yang menyuplai tiap outlet. Semua filter berlaku bersamaan. Endpoint ini butuh scope integration:outlet:read.",
    tags: ["outlet"],
    parameters: OUTLET_PAGE_PARAMETERS,
    responses: {
        "200": successResponse(outletPageData),
        "400": ERROR_400,
        "401": ERROR_401,
        "403": ERROR_403,
        "422": errorResponse("VALIDATION_ERROR. Query tidak valid, query param tidak dikenal, atau offset (page - 1) * take melewati 2147483647. cursor, trash, updated_since, dan created_at (sebagai sortBy) tidak berlaku di endpoint ini. Lihat details."),
        "429": ERROR_429,
    },
};

const getOutletOperation = {
    operationId: "getOutlet",
    summary: "Detail outlet",
    description: "Satu outlet aktif menurut code, dengan gudang aktif yang menyuplai. Endpoint ini butuh scope integration:outlet:read.",
    tags: ["outlet"],
    parameters: [
        { name: "code", in: "path", required: true, description: "Code outlet dari daftar outlet. Huruf besar dan huruf kecil dibedakan. Code tidak boleh berisi spasi atau karakter kontrol. URL-encode karakter khusus.", schema: { type: "string", minLength: 1, maxLength: 50, pattern: "^[^\\s\\u0000-\\u001f\\u007f]+$" } },
    ],
    responses: {
        "200": successResponse(ref("IntegrationOutletDetail")),
        "400": ERROR_400,
        "401": ERROR_401,
        "403": ERROR_403,
        "404": errorResponse("NOT_FOUND. Code outlet tidak ada, atau ERP sudah menghapus outlet itu."),
        "422": errorResponse("VALIDATION_ERROR. Code kosong, lebih dari 50 karakter, atau berisi spasi atau karakter kontrol. Lihat details."),
        "429": ERROR_429,
    },
};

const FORECAST_GROUP_PAGE_PARAMETERS = [
    { name: "page", in: "query", required: false, description: "Nomor halaman bagian, mulai dari 1. Nilai (page - 1) * take maksimal 2147483647. Halaman di luar data memberi items kosong dan total yang sama.", schema: { type: "integer", minimum: 1, maximum: 2147483647, default: 1 } },
    { name: "take", in: "query", required: false, description: "Jumlah bagian per halaman. Bagian UNGROUPED dihitung satu.", schema: { type: "integer", minimum: 1, maximum: INTEGRATION_FORECAST_GROUP_PAGE_MAX_TAKE, default: 25 } },
    { name: "search", in: "query", required: false, description: "Cari teks di nama grup, code FG, atau nama FG. Huruf besar dan huruf kecil dianggap sama. Karakter %, _, dan \\ dicari sebagai teks biasa. Grup yang cocok (lewat nama atau anggota) mengirim semua anggotanya. UNGROUPED hanya mengirim FG yang cocok. Nilai kosong berarti tanpa pencarian.", schema: { type: "string", maxLength: 100 } },
];

const forecastGroupPageData = {
    type: "object", additionalProperties: false, required: ["items", "total", "page", "take"],
    description: "Satu halaman bagian grup forecast. Tidak ada angka issuance, persentase forecast, atau versi di response ini.",
    properties: {
        items: { type: "array", maxItems: INTEGRATION_FORECAST_GROUP_PAGE_MAX_TAKE, items: ref("IntegrationForecastGroupSection") },
        total: { type: "integer", minimum: 0, maximum: 2147483647, description: "Jumlah semua bagian yang cocok, di semua halaman. UNGROUPED dihitung satu bila ada FG tanpa grup." },
        page: { type: "integer", minimum: 1, maximum: 2147483647, description: "Nomor halaman dari request." },
        take: { type: "integer", minimum: 1, maximum: INTEGRATION_FORECAST_GROUP_PAGE_MAX_TAKE, description: "Jumlah bagian per halaman dari request." },
    },
};

const listForecastGroupsOperation = {
    operationId: "listForecastGroups",
    summary: "Halaman grup forecast dengan anggota",
    description: "Halaman grup forecast ERP dengan FG anggotanya, termasuk grup dari proyeksi Prodev yang masih terbuka. Bagian diurut menurut total issuance FG anggota di bulan tutup terakhir (zona Asia/Jakarta), terbesar dulu, lalu nama grup A–Z; UNGROUPED selalu terakhir. ERP tidak mengirim angka issuance. Endpoint ini butuh scope integration:forecast-group:read; scope integration:catalog:read tidak cukup.",
    tags: ["forecast-group"],
    parameters: FORECAST_GROUP_PAGE_PARAMETERS,
    responses: {
        "200": successResponse(forecastGroupPageData),
        "400": ERROR_400,
        "401": ERROR_401,
        "403": ERROR_403,
        "422": errorResponse("VALIDATION_ERROR. Query tidak valid, query param tidak dikenal, atau offset (page - 1) * take melewati 2147483647. Lihat details."),
        "429": ERROR_429,
        "503": ERROR_503,
    },
};

const OUTLET_STOCK_PARAMETERS = [
    { name: "code", in: "path", required: true, description: "Code outlet. Ambil nilai terbaru dari katalog outlet. Code tidak boleh berisi karakter kontrol. URL-encode karakter khusus.", schema: { type: "string", minLength: 1, maxLength: 50, pattern: "^[^\\u0000-\\u001f\\u007f]+$" } },
    { name: "fg_codes", in: "query", required: false, description: "Daftar code FG, dipisah koma. Isi 1–100 code yang unik. Panjang total maksimal 1900 karakter. ERP mengirim semua FG ini dalam satu response, termasuk FG dengan qty 0.", schema: { type: "string", maxLength: 1900 } },
    { name: "take", in: "query", required: false, description: "Jumlah item per halaman. Jangan kirim bersama fg_codes.", schema: { type: "integer", minimum: 1, maximum: 500, default: 100 } },
    { name: "cursor", in: "query", required: false, description: "Isi dengan next_cursor dari halaman sebelumnya. Jangan kirim bersama fg_codes.", schema: { type: "string" } },
];

const outletStockData = {
    type: "object", additionalProperties: false,
    required: ["outlet", "items", "last_updated_at", "next_cursor", "server_time"],
    description: "Stok saat ini di satu outlet. Tanpa fg_codes, ERP mengirim FG dengan qty selain 0 (termasuk negatif), urut fg_slug. Dengan fg_codes, ERP mengirim semua FG yang diminta dalam satu response.",
    properties: {
        outlet: { ...ref("IntegrationOutletStockOutlet"), description: "Outlet dari code di path." },
        items: { type: "array", items: ref("IntegrationOutletStockItem"), description: "Stok per finished goods, urut fg_slug." },
        last_updated_at: { type: ["string", "null"], format: "date-time", description: "Nilai updated_at terbesar dari semua data stok saat ini di outlet ini. Null bila outlet belum punya data stok." },
        next_cursor: { type: ["string", "null"], description: "Cursor untuk halaman berikutnya. Bila null, halaman ini adalah halaman terakhir. Nilai selalu null bila request memakai fg_codes." },
        server_time: { type: "string", format: "date-time", description: "Waktu server saat ERP memproses request." },
    },
};

const outletStockOperation = {
    operationId: "getOutletStock",
    summary: "Stok outlet saat ini",
    description: "Stok finished goods saat ini di satu outlet. Stok berubah saat admin ERP melakukan import stok FG atau adjust stok manual. Stok juga berubah saat client mengirim dokumen stok. Stok saat ini adalah saldo bulan berjalan (zona Asia/Jakarta). FG tanpa data di bulan berjalan memberi qty 0; saldo bulan lalu tidak dibawa. Koreksi ke bulan lama tidak mengubah stok saat ini. Dokumen stok dengan tanggal lama juga mengubah stok bulan-bulan sesudahnya.",
    tags: ["outlet-stock"],
    parameters: OUTLET_STOCK_PARAMETERS,
    responses: {
        "200": successResponse(outletStockData),
        "400": ERROR_400,
        "401": ERROR_401,
        "403": ERROR_403,
        "404": errorResponse("NOT_FOUND. Code outlet tidak ada, atau ERP sudah menghapus outlet itu."),
        "422": errorResponse("VALIDATION_ERROR. Param atau query tidak valid, atau fg_codes berisi code yang tidak dikenal. Lihat details."),
        "429": ERROR_429,
        "503": ERROR_503,
    },
};

const PURCHASE_ORDER_403 = errorResponse("INTEGRATION_CLIENT_SUSPENDED: admin menangguhkan client. INTEGRATION_FORBIDDEN_SCOPE: client tidak punya satu pun scope kategori PO (fragrance, import, local).");

const purchaseOrderPage = {
    type: "object", additionalProperties: false, required: ["items", "next_cursor", "server_time"],
    description: "Satu halaman PO terbuka dari kategori PO client, urut slug. Daftar ini tidak punya mode incremental.",
    properties: {
        items: { type: "array", items: ref("IntegrationPurchaseOrder") },
        next_cursor: { type: ["string", "null"], description: "Cursor untuk halaman berikutnya. Bila null, halaman ini adalah halaman terakhir." },
        server_time: { type: "string", format: "date-time", description: "Waktu server saat ERP memproses request." },
    },
};

const listPurchaseOrdersOperation = {
    operationId: "listPurchaseOrders",
    summary: "Daftar purchase order terbuka",
    description: "Daftar PO dengan status ORDERED atau PARTIALLY_RECEIVED yang punya nomor PO. Client hanya menerima PO dari kategori PO yang dicentang admin ERP. Ambil semua halaman, lalu baca detail PO yang hilang dari daftar.",
    tags: ["purchase-order"],
    parameters: [
        { name: "take", in: "query", required: false, description: "Jumlah PO per halaman.", schema: { type: "integer", minimum: 1, maximum: 100, default: 50 } },
        { name: "cursor", in: "query", required: false, description: "Isi dengan next_cursor dari halaman sebelumnya.", schema: { type: "string" } },
    ],
    responses: {
        "200": successResponse(purchaseOrderPage),
        "400": ERROR_400,
        "401": ERROR_401,
        "403": PURCHASE_ORDER_403,
        "422": errorResponse("VALIDATION_ERROR. take atau cursor tidak valid, atau query param tidak dikenal. Lihat details."),
        "429": ERROR_429,
    },
};

const getPurchaseOrderOperation = {
    operationId: "getPurchaseOrder",
    summary: "Detail purchase order",
    description: "Satu PO menurut nomor PO, dengan status ORDERED, PARTIALLY_RECEIVED, RECEIVED, atau CANCELLED. Pakai untuk PO yang hilang dari daftar.",
    tags: ["purchase-order"],
    parameters: [
        { name: "po_number", in: "path", required: true, description: "Nomor PO, misalnya PO-202611-0142. URL-encode karakter khusus.", schema: { type: "string", minLength: 1, maxLength: 20 } },
    ],
    responses: {
        "200": successResponse(ref("IntegrationPurchaseOrder")),
        "400": ERROR_400,
        "401": ERROR_401,
        "403": PURCHASE_ORDER_403,
        "404": errorResponse("NOT_FOUND. Nomor PO tidak ada, atau PO di luar kategori PO client. ERP menjawab sama untuk keduanya."),
        "422": errorResponse("VALIDATION_ERROR. Nomor PO kosong atau lebih dari 20 karakter."),
        "429": ERROR_429,
    },
};

const stockDocumentOperation = {
    operationId: "postStockDocument",
    summary: "Kirim dokumen stok",
    description: "Terapkan satu dokumen stok FG di satu outlet dalam satu transaksi. Kirim ulang dokumen yang sama dengan aman: ERP menjawab replayed dengan movement_ids yang tersimpan. Saldo GOOD boleh negatif. Dokumen dengan tanggal lama juga mengubah stok bulan-bulan sesudahnya.",
    tags: ["stock-document"],
    parameters: [
        { name: "Idempotency-Key", in: "header", required: true, description: "Nilai sama dengan document_id di body. Nilai lain atau header kosong mendapat 422.", schema: { type: "string", format: "uuid" } },
    ],
    requestBody: { required: true, content: { "application/json": { schema: ref("IntegrationStockDocument") } } },
    responses: {
        "200": successResponse(ref("IntegrationStockDocumentResult")),
        "400": errorResponse("HTTP_EXCEPTION: body bukan JSON yang valid. STOCK_QTY_OUT_OF_RANGE: saldo FG akan melewati batas angka ERP. ERP tidak mengubah stok."),
        "401": ERROR_401,
        "403": ERROR_403,
        "409": errorResponse("IDEMPOTENCY_CONFLICT. document_id sudah dipakai untuk isi dokumen lain. ERP tidak mengubah stok."),
        "413": errorResponse("PAYLOAD_TOO_LARGE. Body lebih dari 512 KB. Pecah dokumen menjadi beberapa part dengan maksimal 200 baris."),
        "422": errorResponse("VALIDATION_ERROR. Body tidak valid, header Idempotency-Key berbeda, outlet atau fg_code tidak dikenal, atau movement_id sudah dipakai. Juga: outlet belum diatur untuk client ini, atau tanda qty salah untuk kind. Juga: occurred_at lebih dari 6 bulan lalu atau lebih dari 24 jam ke depan. Lihat details. ERP tidak mengubah stok."),
        "429": ERROR_429,
        "503": ERROR_503,
    },
};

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
        "/catalog/finished-goods/page": { get: fgPageOperation },
        "/catalog/finished-goods/filter-options": { get: fgFilterOptionsOperation },
        "/catalog/outlets": { get: operation("listCatalogOutlets", "Katalog outlet", "IntegrationOutlet") },
        "/outlets": { get: listOutletsOperation },
        "/outlets/{code}": { get: getOutletOperation },
        "/forecast-groups": { get: listForecastGroupsOperation },
        "/outlets/{code}/stock": { get: outletStockOperation },
        "/purchase-orders": { get: listPurchaseOrdersOperation },
        "/purchase-orders/{po_number}": { get: getPurchaseOrderOperation },
        "/stock-documents": { post: stockDocumentOperation },
        "/warehouses": { get: listWarehousesOperation },
        "/warehouses/{slug}": { get: getWarehouseOperation },
    },
    components: {
        securitySchemes: { apiKey: { type: "http", scheme: "bearer", bearerFormat: "erp_<prefix>_<secret>" } },
        schemas: {
            IntegrationFG: withFieldDescriptions("IntegrationFG", toSchema(ResponseIntegrationFGSchema)),
            IntegrationFGPageRow: withFieldDescriptions("IntegrationFGPageRow", toSchema(ResponseIntegrationFGPageRowSchema)),
            IntegrationFGFilterOptions: withFieldDescriptions("IntegrationFGFilterOptions", toSchema(ResponseIntegrationFGFilterOptionsSchema)),
            IntegrationOutlet: withFieldDescriptions("IntegrationOutlet", toSchema(ResponseIntegrationOutletSchema)),
            IntegrationOutletPageRow: withFieldDescriptions("IntegrationOutletPageRow", withSuppliersRef(toSchema(ResponseIntegrationOutletPageRowSchema))),
            IntegrationOutletDetail: withFieldDescriptions("IntegrationOutletDetail", withSuppliersRef(toSchema(ResponseIntegrationOutletDetailSchema))),
            IntegrationOutletSupplier: withFieldDescriptions("IntegrationOutletSupplier", toSchema(ResponseIntegrationOutletSupplierSchema)),
            IntegrationOutletStockOutlet: withFieldDescriptions("IntegrationOutletStockOutlet", toSchema(ResponseIntegrationOutletStockOutletSchema)),
            IntegrationOutletStockItem: withFieldDescriptions("IntegrationOutletStockItem", toSchema(ResponseIntegrationOutletStockItemSchema)),
            IntegrationStockDocument: withFieldDescriptions("IntegrationStockDocument", toSchema(RequestIntegrationStockDocumentSchema, "input")),
            IntegrationStockDocumentResult: withFieldDescriptions("IntegrationStockDocumentResult", toSchema(ResponseIntegrationStockDocumentSchema)),
            IntegrationPurchaseOrder: withFieldDescriptions("IntegrationPurchaseOrder", withItemsRef(toSchema(ResponseIntegrationPurchaseOrderSchema), "IntegrationPurchaseOrderItem")),
            IntegrationPurchaseOrderItem: withFieldDescriptions("IntegrationPurchaseOrderItem", purchaseOrderItemSchema()),
            IntegrationWarehousePageRow: withFieldDescriptions("IntegrationWarehousePageRow", toSchema(ResponseIntegrationWarehousePageRowSchema)),
            IntegrationWarehouse: withFieldDescriptions("IntegrationWarehouse", withOutletsRef(toSchema(ResponseIntegrationWarehouseDetailSchema))),
            IntegrationWarehouseOutlet: withFieldDescriptions("IntegrationWarehouseOutlet", toSchema(ResponseIntegrationWarehouseOutletSchema)),
            IntegrationForecastGroupSection: withFieldDescriptions("IntegrationForecastGroupSection", withMembersRef(toSchema(ResponseIntegrationForecastGroupSectionSchema))),
            IntegrationForecastGroupMember: withFieldDescriptions("IntegrationForecastGroupMember", toSchema(ResponseIntegrationForecastGroupMemberSchema)),
            Error: {
                type: "object",
                required: ["success", "error", "message", "code", "requestId"],
                properties: {
                    success: { const: false },
                    error: { type: "string" },
                    message: { type: "string" },
                    code: { type: "string", description: "Kode error yang stabil: INVALID_INPUT, INTEGRATION_UNAUTHORIZED, INTEGRATION_CLIENT_SUSPENDED, INTEGRATION_FORBIDDEN_SCOPE, NOT_FOUND, IDEMPOTENCY_CONFLICT, PAYLOAD_TOO_LARGE, HTTP_EXCEPTION, STOCK_QTY_OUT_OF_RANGE, VALIDATION_ERROR, RATE_LIMIT_EXCEEDED, RATE_LIMIT_BLOCKED, INTEGRATION_BUSY." },
                    requestId: { type: "string", description: "ID request. Sertakan ID ini saat Anda melapor masalah." },
                    details: { description: "Daftar masalah per field. Hanya ada pada VALIDATION_ERROR." },
                },
            },
        },
    },
});

export const serializeIntegrationOpenApi = (): string => `${JSON.stringify(buildIntegrationOpenApi(), null, 2)}\n`;
