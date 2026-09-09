import prisma from "../../../../config/prisma.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import { getOrCreateUnit, getOrCreateRMCategory } from "../../../../lib/get-or-create.js";
import { BadRequestError, NotFoundError } from "../../../../lib/errors.js";
import { isPrismaUniqueError, isPrismaNotFoundError } from "../../../../lib/prisma-errors.js";
import { workbookToCsvBuffer } from "../../../../lib/csv.js";
import { Prisma } from "@prisma/client";
import type { PaginatedResponse } from "../../../../types/index.js";
import type {
    RequestRMDTO,
    ResponseRMDTO,
    QueryRMDTO,
    RequestSupplierMaterialDTO,
    ResponseRMExportRowsDTO,
} from "./rm.schema.js";
import { DEFAULT_RM_Z_VALUE } from "./rm.schema.js";
import ExcelJS from "exceljs";
import { enqueueRMSheetSync } from "./sheet/sheet.queue.js";
import {
    RM_EXPORT_ALL_HEADERS,
    RM_EXPORT_COLUMN_KEYS,
    RM_EXPORT_MAX_ROWS,
} from "./import/import.schema.js";

export const RM_INCLUDE = {
    unit: true,
    raw_mat_category: true,
    supplier_materials: { include: { supplier: true } },
    forecast_param: true,
} as const;

export type RMWithRelations = Prisma.RawMaterialGetPayload<{ include: typeof RM_INCLUDE }>;

export const mapResponse = (row: RMWithRelations): ResponseRMDTO => ({
    slug:             row.slug,
    barcode:          row.barcode,
    name:             row.name,
    min_stock:        row.min_stock != null ? Number(row.min_stock) : null,
    unit:             row.unit?.name ?? null,
    raw_mat_category: row.raw_mat_category
        ? { slug: row.raw_mat_category.slug, name: row.raw_mat_category.name }
        : null,
    suppliers: row.supplier_materials.map((sm) => ({
        supplier_slug:     sm.supplier.slug,
        supplier_name:     sm.supplier.name,
        supplier_country:  sm.supplier.country,
        supplier_source:   sm.supplier.source,
        supplier_currency: sm.supplier.currency,
        unit_price:        Number(sm.unit_price),
        min_buy:           sm.min_buy != null ? Number(sm.min_buy) : null,
        lead_time:         sm.lead_time,
        is_preferred:      sm.is_preferred,
    })),
    is_others: row.is_others,
    z_value: row.forecast_param?.z_value != null ? Number(row.forecast_param.z_value) : DEFAULT_RM_Z_VALUE,
    updated_by: row.updated_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
});

export const buildRMWhere = (query: QueryRMDTO): Prisma.RawMaterialWhereInput => ({
    deleted_at: query.trash ? { not: null } : null,
    ...(typeof query.is_others === "boolean" ? { is_others: query.is_others } : {}),
    ...(query.category_slug && { raw_mat_category: { slug: query.category_slug } }),
    ...(query.unit_slug     && { unit: { slug: query.unit_slug } }),
    ...(query.supplier_slug && { supplier_materials: { some: { supplier: { slug: query.supplier_slug } } } }),
    ...(query.search && {
        OR: [
            { name:    { contains: query.search, mode: "insensitive" } },
            { barcode: { contains: query.search, mode: "insensitive" } },
            { unit:    { name: { contains: query.search, mode: "insensitive" } } },
            { raw_mat_category: { name: { contains: query.search, mode: "insensitive" } } },
            { supplier_materials: { some: { supplier: { name: { contains: query.search, mode: "insensitive" } } } } },
        ],
    }),
});

export const buildRMOrderBy = (query: QueryRMDTO): Prisma.RawMaterialOrderByWithRelationInput => {
    const dir = query.sortOrder ?? "desc";
    switch (query.sortBy) {
        case "category":   return { raw_mat_category: { name: dir } };
        case "barcode":    return { barcode: dir };
        case "name":       return { name: dir };
        case "created_at": return { created_at: dir };
        default:           return { updated_at: dir };
    }
};

export const list = async (
    query: QueryRMDTO,
): Promise<PaginatedResponse<ResponseRMDTO, QueryRMDTO>> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));
    const where   = buildRMWhere(query);
    const orderBy = buildRMOrderBy(query);

    const [items, total] = await Promise.all([
        prisma.rawMaterial.findMany({ where, skip, take, orderBy, include: RM_INCLUDE }),
        prisma.rawMaterial.count({ where }),
    ]);

    return {
        items: (items as RMWithRelations[]).map(mapResponse),
        total,
        page:  Number(query.page ?? 1),
        take,
        query,
    };
};

export const detail = async (slug: string): Promise<ResponseRMDTO> => {
    const rm = await prisma.rawMaterial.findFirst({
        where:   { slug, deleted_at: null },
        include: RM_INCLUDE,
    });
    if (!rm) throw new NotFoundError("Raw material tidak ditemukan");
    return mapResponse(rm as RMWithRelations);
};

const generateRMSlug = async (tx: Prisma.TransactionClient, name: string): Promise<string> => {
    const base = normalizeSlug(name);
    let slug = base;
    let counter = 2;
    while (await tx.rawMaterial.findFirst({ where: { slug } })) {
        if (counter > 100) throw new BadRequestError("Gagal generate slug unik — terlalu banyak duplikasi");
        slug = `${base}-${counter++}`;
    }
    return slug;
};

const resolveSupplierBySlug = async (tx: Prisma.TransactionClient, slug: string): Promise<number> => {
    const supplier = await tx.supplier.findFirst({ where: { slug } });
    if (!supplier) throw new NotFoundError("Supplier tidak ditemukan");
    if (supplier.deleted_at !== null) {
        throw new BadRequestError("Supplier sudah dihapus, restore dulu via halaman Supplier");
    }
    return supplier.id;
};

const getOrCreateSupplier = async (
    tx: Prisma.TransactionClient,
    ref: { name: string; country: string; source?: string; currency?: string; addresses?: string | null; phone?: string | null },
): Promise<number> => {
    const slug = normalizeSlug(ref.name);
    const existing = await tx.supplier.findUnique({ where: { slug }, select: { id: true, deleted_at: true } });
    if (existing) {
        if (existing.deleted_at !== null) {
            throw new BadRequestError("Supplier sudah dihapus, restore dulu via halaman Supplier");
        }
        return existing.id;
    }
    const { buildCode } = await import("../../suppliers/supplier.service.js");
    const code = await buildCode(ref.name, tx);
    const created = await tx.supplier.create({
        data: {
            code,
            name: ref.name, slug,
            country:   ref.country,
            source:    (ref.source   as "LOCAL" | "IMPORT") ?? "LOCAL",
            currency:  (ref.currency as "IDR" | "USD" | "CNY" | "EUR" | "JPY") ?? "IDR",
            addresses: ref.addresses ?? null,
            phone:     ref.phone     ?? null,
        },
        select: { id: true },
    });
    return created.id;
};

const syncSuppliers = async (
    tx: Prisma.TransactionClient,
    rawMaterialId: string,
    suppliers: RequestSupplierMaterialDTO[],
): Promise<void> => {
    await tx.$queryRaw(Prisma.sql`
        SELECT id FROM "raw_materials" WHERE id = ${rawMaterialId} FOR UPDATE
    `);
    await tx.$queryRaw(Prisma.sql`
        SELECT sm.id
        FROM "supplier_materials" sm
        WHERE sm.raw_material_id = ${rawMaterialId}
        ORDER BY sm.raw_material_id, sm.id
        FOR UPDATE OF sm
    `);
    const resolvedIds: number[] = [];

    if (suppliers.some((entry) => entry.is_preferred)) {
        await tx.supplierMaterial.updateMany({
            where: { raw_material_id: rawMaterialId, is_preferred: true },
            data: { is_preferred: false },
        });
    }

    for (const entry of suppliers) {
        const supplierId = entry.supplier_slug
            ? await resolveSupplierBySlug(tx, entry.supplier_slug)
            : await getOrCreateSupplier(tx, entry.supplier!);

        resolvedIds.push(supplierId);

        await tx.supplierMaterial.upsert({
            where:  { supplier_id_raw_material_id: { supplier_id: supplierId, raw_material_id: rawMaterialId } },
            create: {
                supplier_id:     supplierId,
                raw_material_id: rawMaterialId,
                unit_price:      Number(entry.unit_price),
                min_buy:         entry.min_buy != null ? Number(entry.min_buy) : null,
                lead_time:       entry.lead_time != null ? Number(entry.lead_time) : null,
                is_preferred:    entry.is_preferred ?? false,
            },
            update: {
                unit_price:   Number(entry.unit_price),
                min_buy:      entry.min_buy != null ? Number(entry.min_buy) : null,
                lead_time:    entry.lead_time != null ? Number(entry.lead_time) : null,
                is_preferred: entry.is_preferred ?? false,
            },
        });
    }

    await tx.supplierMaterial.deleteMany({
        where: { raw_material_id: rawMaterialId, supplier_id: { notIn: resolvedIds } },
    });
};

export const create = async (data: RequestRMDTO, actorEmail: string): Promise<ResponseRMDTO> => {
    try {
        const rm = await prisma.$transaction(async (tx) => {
            const slug     = await generateRMSlug(tx, data.name);
            const unitId   = (await getOrCreateUnit(tx, data.unit)).id;
            const catId    = data.raw_mat_category
                ? (await getOrCreateRMCategory(tx, data.raw_mat_category)).id
                : null;

            const created = await tx.rawMaterial.create({
                data: {
                    slug,
                    barcode:               data.barcode ?? null,
                    name:                  data.name,
                    min_stock:             data.min_stock != null ? Number(data.min_stock) : null,
                    unit_id:               unitId,
                    raw_mat_categories_id: catId,
                    is_others:             data.is_others ?? false,
                    updated_by:            actorEmail,
                },
                include: RM_INCLUDE,
            });

            if (data.suppliers?.length) {
                await syncSuppliers(tx, created.id, data.suppliers);
            }

            await tx.rawMaterialForecastParam.create({
                data: { rm_id: created.id, z_value: data.z_value ?? DEFAULT_RM_Z_VALUE },
            });

            return tx.rawMaterial.findFirstOrThrow({
                where:   { id: created.id },
                include: RM_INCLUDE,
            });
        });

        void enqueueRMSheetSync({ action: "upsert", rawMaterialId: rm.id });
        return mapResponse(rm as RMWithRelations);
    } catch (err) {
        if (isPrismaUniqueError(err)) {
            throw new BadRequestError("Barcode telah digunakan, tolong ubah dengan barcode lainnya");
        }
        throw err;
    }
};

export const update = async (
    slug: string,
    data: Partial<RequestRMDTO>,
    actorEmail: string,
): Promise<ResponseRMDTO> => {
    try {
        const rm = await prisma.$transaction(async (tx) => {
            const existing = await tx.rawMaterial.findFirst({ where: { slug, deleted_at: null } });
            if (!existing) throw new NotFoundError("Raw material tidak ditemukan");

            const unitId = data.unit !== undefined
                ? (await getOrCreateUnit(tx, data.unit)).id
                : undefined;

            const catId = data.raw_mat_category !== undefined
                ? data.raw_mat_category
                    ? (await getOrCreateRMCategory(tx, data.raw_mat_category)).id
                    : null
                : undefined;

            await tx.rawMaterial.update({
                where: { id: existing.id },
                data: {
                    ...(data.barcode          !== undefined && { barcode:               data.barcode }),
                    ...(data.name             !== undefined && { name:                  data.name }),
                    ...(data.min_stock        !== undefined && { min_stock:             data.min_stock != null ? Number(data.min_stock) : null }),
                    ...(unitId                !== undefined && { unit_id:               unitId }),
                    ...(catId                 !== undefined && { raw_mat_categories_id: catId }),
                    ...(data.is_others        !== undefined && { is_others:             data.is_others }),
                    updated_by: actorEmail,
                },
            });

            if (data.suppliers !== undefined) {
                await syncSuppliers(tx, existing.id, data.suppliers);
            }

            if (data.z_value !== undefined) {
                const zValue = data.z_value ?? DEFAULT_RM_Z_VALUE;
                await tx.rawMaterialForecastParam.upsert({
                    where: { rm_id: existing.id },
                    update: { z_value: zValue },
                    create: { rm_id: existing.id, z_value: zValue },
                });
            }

            return tx.rawMaterial.findFirstOrThrow({
                where:   { id: existing.id },
                include: RM_INCLUDE,
            });
        });

        void enqueueRMSheetSync({ action: "upsert", rawMaterialId: rm.id });
        return mapResponse(rm as RMWithRelations);
    } catch (err) {
        if (isPrismaUniqueError(err)) {
            throw new BadRequestError("Barcode telah digunakan, tolong ubah dengan barcode lainnya");
        }
        throw err;
    }
};

export const setForecastEligibility = async (
    slugs: string[],
    isOthers: boolean,
    actorEmail: string,
): Promise<{ affected: number }> => {
    const active = await prisma.rawMaterial.findMany({
        where: { slug: { in: slugs }, deleted_at: null },
        select: { id: true },
    });
    const result = await prisma.rawMaterial.updateMany({
        where: { id: { in: active.map((rm) => rm.id) } },
        data: { is_others: isOthers, updated_by: actorEmail },
    });
    for (const rm of active) {
        void enqueueRMSheetSync({ action: "upsert", rawMaterialId: rm.id });
    }
    return { affected: result.count };
};

export const softDelete = async (slug: string, actorEmail: string): Promise<{ deleted: boolean }> => {
    const rm = await prisma.rawMaterial.findFirst({ where: { slug } });
    if (!rm)           throw new NotFoundError("Raw material tidak ditemukan");
    if (rm.deleted_at) throw new BadRequestError("Raw material sudah berada pada status deleted");
    try {
        await prisma.rawMaterial.update({
            where: { id: rm.id },
            data:  { deleted_at: new Date(), updated_by: actorEmail },
        });
        void enqueueRMSheetSync({ action: "delete", rawMaterialId: rm.id, slug: rm.slug });
        return { deleted: true };
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Raw material tidak ditemukan");
        throw err;
    }
};

export const restore = async (slug: string, actorEmail: string): Promise<{ restored: boolean }> => {
    const rm = await prisma.rawMaterial.findFirst({ where: { slug } });
    if (!rm)            throw new NotFoundError("Raw material tidak ditemukan");
    if (!rm.deleted_at) throw new BadRequestError("Raw material tidak berada pada status deleted");
    try {
        await prisma.rawMaterial.update({
            where: { id: rm.id },
            data:  { deleted_at: null, updated_by: actorEmail },
        });
        void enqueueRMSheetSync({ action: "upsert", rawMaterialId: rm.id });
        return { restored: true };
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Raw material tidak ditemukan");
        throw err;
    }
};

export const forceDelete = async (slug: string, _actorEmail: string): Promise<{ deleted: boolean }> => {
    const rm = await prisma.rawMaterial.findFirst({ where: { slug } });
    if (!rm)            throw new NotFoundError("Raw material tidak ditemukan");
    if (!rm.deleted_at) throw new BadRequestError("Pindahkan ke trash dulu sebelum hapus permanen");
    try {
        await prisma.rawMaterial.delete({ where: { id: rm.id } });
        void enqueueRMSheetSync({ action: "delete", rawMaterialId: rm.id, slug: rm.slug });
        return { deleted: true };
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Raw material tidak ditemukan");
        throw err;
    }
};

export const clean = async (_actorEmail: string): Promise<{ deleted: number }> => {
    const count = await prisma.rawMaterial.count({ where: { deleted_at: { not: null } } });
    if (count === 0) throw new BadRequestError("Tidak ada raw material yang akan dihapus");
    const result = await prisma.rawMaterial.deleteMany({ where: { deleted_at: { not: null } } });
    return { deleted: result.count };
};

type RatesMap = { USD: number; CNY: number; EUR: number; JPY: number };

const toIdr = (price: number, currency: string, rates: RatesMap): number => {
    if (currency === "IDR") return price;
    const rate = currency in rates ? rates[currency as keyof RatesMap] : null;
    return rate != null ? price * rate : 0;
};

type RMExportRow = Record<string, string | number>;

const RM_FORECAST_EXPORT_KEYS = new Set(["zValue"]);

// Shared by exportCsv (CSV download) and exportRows (JSON, for the FE print
// column-picker) — same column resolution + Prisma fetch + row shape, only the
// output format differs downstream.
const resolveRMExportRows = async (
    query: QueryRMDTO,
    rates: RatesMap,
    options: { includeForecast: boolean },
): Promise<{ allowedKeys: Array<keyof typeof RM_EXPORT_ALL_HEADERS>; rows: RMExportRow[] }> => {
    const where = buildRMWhere(query);
    const total = await prisma.rawMaterial.count({ where });
    if (total > RM_EXPORT_MAX_ROWS) {
        throw new BadRequestError(
            `Data terlalu besar (${total} baris). Gunakan filter. Maks ${RM_EXPORT_MAX_ROWS} baris.`,
        );
    }

    const requestedKeys: Array<keyof typeof RM_EXPORT_ALL_HEADERS> = query.visibleColumns
        ? query.visibleColumns
              .split(",")
              .map((k) => k.trim())
              .filter((k): k is keyof typeof RM_EXPORT_ALL_HEADERS =>
                  Object.hasOwn(RM_EXPORT_ALL_HEADERS, k),
              )
        : RM_EXPORT_COLUMN_KEYS;
    const allowedKeys = options.includeForecast
        ? requestedKeys
        : requestedKeys.filter((k) => !RM_FORECAST_EXPORT_KEYS.has(k));

    const orderBy = buildRMOrderBy(query);

    const items = await prisma.rawMaterial.findMany({
        where,
        orderBy,
        include: {
            unit:             true,
            raw_mat_category: true,
            supplier_materials: {
                where:   { is_preferred: true },
                include: { supplier: true },
                take:    1,
            },
            forecast_param: true,
        },
    });

    const rows = items.map((rm): RMExportRow => {
        const preferred = rm.supplier_materials[0] ?? null;
        return {
            slug:      rm.slug,
            barcode:   rm.barcode            ?? "",
            name:      rm.name,
            category:  rm.raw_mat_category?.name ?? "",
            unit:      rm.unit?.name         ?? "",
            moq:       preferred?.min_buy?.toNumber()   ?? 0,
            minStock:  rm.min_stock?.toNumber()         ?? 0,
            leadTime:  preferred?.lead_time             ?? 0,
            supplier:  preferred?.supplier.code         ?? "",
            price:     preferred?.unit_price.toNumber() ?? 0,
            others: rm.is_others ? "TRUE" : "FALSE",
            zValue:    rm.forecast_param?.z_value != null
                ? rm.forecast_param.z_value.toNumber()
                : DEFAULT_RM_Z_VALUE,
            currency:  preferred?.supplier.currency     ?? "",
            priceIdr:  preferred
                ? toIdr(preferred.unit_price.toNumber(), preferred.supplier.currency, rates)
                : 0,
            updatedBy: rm.updated_by ?? "",
        };
    });

    return { allowedKeys, rows };
};

export const exportCsv = async (
    query: QueryRMDTO,
    rates: RatesMap,
    options: { includeForecast: boolean },
): Promise<Buffer> => {
    const { allowedKeys, rows } = await resolveRMExportRows(query, rates, options);

    const wb    = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Raw Materials");
    sheet.columns = allowedKeys.map((key) => ({
        header: RM_EXPORT_ALL_HEADERS[key],
        key,
        width: 20,
    }));

    rows.forEach((row) => sheet.addRow(row));

    const csvBuf = await workbookToCsvBuffer(wb);
    const bom    = Buffer.from('\uFEFF', 'utf8');
    return Buffer.concat([bom, csvBuf]);
};

// JSON counterpart of exportCsv for the FE's print-preview column picker — same
// filter/column resolution, no ExcelJS/CSV wrapping.
export const exportRows = async (
    query: QueryRMDTO,
    rates: RatesMap,
    options: { includeForecast: boolean },
): Promise<ResponseRMExportRowsDTO> => {
    const { allowedKeys, rows } = await resolveRMExportRows(query, rates, options);
    return {
        columns: allowedKeys.map((key) => ({ key, label: RM_EXPORT_ALL_HEADERS[key] })),
        // Unlike exportCsv (where ExcelJS's sheet.columns definition silently
        // drops keys not listed there), rows are returned as-is here — must trim
        // to allowedKeys ourselves or the response would leak every field
        // regardless of the requested visibleColumns subset.
        rows: rows.map((row) =>
            Object.fromEntries(
                allowedKeys.map((key) => [key, row[key]] as [string, string | number]),
            ),
        ),
    };
};
