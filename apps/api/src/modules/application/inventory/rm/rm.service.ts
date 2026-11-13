import type { RequestRMReportDTO, ResponseRMReportDTO } from "./rm.schema.js";
import { assertReportSize, assertSelectedMembership } from "../../../../lib/table-report.js";
import prisma from "../../../../config/prisma.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { getOrCreateUnit, getOrCreateRMCategory } from "../../../../lib/get-or-create.js";
import { BadRequestError, NotFoundError, ForbiddenError, ConflictError } from "../../../../lib/errors.js";
import { isPrismaUniqueError, isPrismaNotFoundError, isPrismaForeignKeyError } from "../../../../lib/prisma-errors.js";
import { assertSupplierLinkLimit, generateRMSlug, resolveSuppliers, syncSuppliers } from "../shared/rm-write.shared.js";
import { trashRawMaterial, restoreRawMaterial, enqueueRawMaterialTrashSync, type RemovedAnchorGroupItem } from "../shared/rm-trash.shared.js";
import { SUPPLIER_CATEGORY, takeDomainLock } from "../../../../lib/locks.js";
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
import { assertPairConsistent, lockPairForRm, pairOthersLockedError, throwPairWriteError } from "../shared/pair-invariant.shared.js";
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
    paired_fg: { select: { code: true, name: true, deleted_at: true } },
} as const;

export type RMWithRelations = Prisma.RawMaterialGetPayload<{ include: typeof RM_INCLUDE }>;

export type SupplierReadAccess = { general: boolean; fragrance: boolean };
const unrestrictedSupplierAccess: SupplierReadAccess = { general: true, fragrance: true };
const canReadSupplier = (isFragrance: boolean, access: SupplierReadAccess): boolean => isFragrance ? access.fragrance : access.general;
const assertFragranceMaterialWrite = async (tx: Prisma.TransactionClient, rmId: string | undefined, suppliers: RequestRMDTO["suppliers"], access: SupplierReadAccess): Promise<void> => {
    if (access.fragrance) return;
    const slugs = suppliers?.flatMap(item => item.supplier_slug ? [item.supplier_slug] : []) ?? [];
    const linked = rmId ? await tx.supplierMaterial.count({ where: { raw_material_id: rmId, supplier: { is_fragrance: true } } }) : 0;
    const incoming = slugs.length ? await tx.supplier.count({ where: { slug: { in: slugs }, is_fragrance: true } }) : 0;
    if (linked || incoming) throw new ForbiddenError("Tidak memiliki akses untuk mengubah material ini.");
};
type ReportAccess = { includeForecast: boolean; supplierAccess?: SupplierReadAccess };

export const mapResponse = (row: RMWithRelations, access: SupplierReadAccess = unrestrictedSupplierAccess): ResponseRMDTO => ({
    slug:             row.slug,
    barcode:          row.barcode,
    name:             row.name,
    min_stock:        row.min_stock != null ? Number(row.min_stock) : null,
    unit:             row.unit?.name ?? null,
    raw_mat_category: row.raw_mat_category
        ? { slug: row.raw_mat_category.slug, name: row.raw_mat_category.name }
        : null,
    can_edit: access.fragrance || !row.supplier_materials.some(sm => sm.supplier.is_fragrance),
    suppliers: row.supplier_materials.filter(sm => canReadSupplier(sm.supplier.is_fragrance, access)).map((sm) => ({
        supplier_slug:     sm.supplier.slug,
        supplier_name:     sm.supplier.name,
        supplier_country:  sm.supplier.country,
        supplier_source:   sm.supplier.source,
        supplier_currency: sm.supplier.currency,
        currency:          sm.currency,
        unit_price:        Number(sm.unit_price),
        min_buy:           sm.min_buy != null ? Number(sm.min_buy) : null,
        lead_time:         sm.lead_time,
        is_preferred:      sm.is_preferred,
    })),
    is_others: row.is_others,
    z_value: row.forecast_param?.z_value != null ? Number(row.forecast_param.z_value) : DEFAULT_RM_Z_VALUE,
    paired_fg: row.paired_fg && row.paired_fg.deleted_at === null ? { code: row.paired_fg.code, name: row.paired_fg.name } : null,
    is_paired: row.paired_fg_id !== null,
    updated_by: row.updated_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
});

export const buildRMWhere = (query: QueryRMDTO, access: SupplierReadAccess = unrestrictedSupplierAccess): Prisma.RawMaterialWhereInput => ({
    // An exact barcode also finds an RM in Trash: the Edit FG pair section names it (FG README P3, P5).
    ...(query.barcode === undefined ? { deleted_at: query.trash ? { not: null } : null } : { barcode: query.barcode }),
    ...(typeof query.paired === "boolean" ? { paired_fg_id: query.paired ? { not: null } : null } : {}),
    ...(typeof query.is_others === "boolean" ? { is_others: query.is_others } : {}),
    ...(query.category_slug && { raw_mat_category: { slug: query.category_slug } }),
    ...(query.unit_slug     && { unit: { slug: query.unit_slug } }),
    ...(query.supplier_slug && { supplier_materials: { some: { supplier: { slug: query.supplier_slug, OR: [...(access.general ? [{ is_fragrance: false }] : []), ...(access.fragrance ? [{ is_fragrance: true }] : [])] } } } }),
    ...(query.search && {
        OR: [
            { name:    { contains: query.search, mode: "insensitive" } },
            { barcode: { contains: query.search, mode: "insensitive" } },
            { unit:    { name: { contains: query.search, mode: "insensitive" } } },
            { raw_mat_category: { name: { contains: query.search, mode: "insensitive" } } },
            { supplier_materials: { some: { supplier: { name: { contains: query.search, mode: "insensitive" }, OR: [...(access.general ? [{ is_fragrance: false }] : []), ...(access.fragrance ? [{ is_fragrance: true }] : [])] } } } },
        ],
    }),
});

export const buildRMOrderBy = (query: QueryRMDTO): Prisma.RawMaterialOrderByWithRelationInput[] => {
    const dir = query.sortOrder ?? "desc";
    switch (query.sortBy) {
        case "category":   return [{ raw_mat_category: { name: dir } }, { slug: "asc" }];
        case "barcode":    return [{ barcode: dir }, { slug: "asc" }];
        case "name":       return [{ name: dir }, { slug: "asc" }];
        case "created_at": return [{ created_at: dir }, { slug: "asc" }];
        default:           return [{ updated_at: dir }, { slug: "asc" }];
    }
};

export const list = async (
    query: QueryRMDTO,
    access: SupplierReadAccess = unrestrictedSupplierAccess,
): Promise<PaginatedResponse<ResponseRMDTO, QueryRMDTO>> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));
    const where   = buildRMWhere(query, access);
    const orderBy = buildRMOrderBy(query);

    const [items, total] = await Promise.all([
        prisma.rawMaterial.findMany({ where, skip, take, orderBy, include: RM_INCLUDE }),
        prisma.rawMaterial.count({ where }),
    ]);

    return {
        items: items.map(row => mapResponse(row, access)),
        total,
        page:  Number(query.page ?? 1),
        take,
        query,
    };
};

export const detail = async (slug: string, access: SupplierReadAccess = unrestrictedSupplierAccess): Promise<ResponseRMDTO> => {
    const rm = await prisma.rawMaterial.findFirst({
        where:   { slug, deleted_at: null },
        include: RM_INCLUDE,
    });
    if (!rm) throw new NotFoundError("Raw material tidak ditemukan");
    return mapResponse(rm, access);
};

export const create = async (data: RequestRMDTO, actorEmail: string, access: SupplierReadAccess = unrestrictedSupplierAccess): Promise<ResponseRMDTO> => {
    try {
        const rm = await prisma.$transaction(async (tx) => {
            // BR18: the supplier list sets the preferred link, so it serializes with bulk WO approval first.
            if (data.suppliers?.length) await takeDomainLock(tx, SUPPLIER_CATEGORY);
            await assertFragranceMaterialWrite(tx, undefined, data.suppliers, access);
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
                await syncSuppliers(tx, created.id, await resolveSuppliers(tx, data.suppliers));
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
        return mapResponse(rm, access);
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
    access: SupplierReadAccess = unrestrictedSupplierAccess,
): Promise<ResponseRMDTO> => {
    try {
        const rm = await prisma.$transaction(async (tx) => {
            // BR18: before the RM row lock, so the global order stays advisory lock → rows.
            if (data.suppliers !== undefined) await takeDomainLock(tx, SUPPLIER_CATEGORY);
            const existing = await tx.rawMaterial.findFirst({ where: { slug, deleted_at: null } });
            if (!existing) throw new NotFoundError("Raw material tidak ditemukan");
            // S05: reject before any supplier lookup, inline create, or lock.
            await assertFragranceMaterialWrite(tx, existing.id, data.suppliers, access);
            // D14: the supplier rows before the RM row, as PO submit locks them.
            const suppliers = data.suppliers !== undefined ? await resolveSuppliers(tx, data.suppliers) : undefined;
            // FG README P13: the paired FG row, then the RM row (an unpaired RM locks only its row).
            const pair = await lockPairForRm(tx, existing.id);
            // Again under the RM lock: a fragrance link can commit between the first check and the lock.
            await assertFragranceMaterialWrite(tx, existing.id, data.suppliers, access);
            // rm-supplier-limit BR5: under the RM lock, so the stored link count cannot change.
            if (suppliers !== undefined) await assertSupplierLinkLimit(tx, existing.id, suppliers);

            const unitId = data.unit !== undefined
                ? (await getOrCreateUnit(tx, data.unit)).id
                : undefined;
            if (pair) {
                assertPairConsistent({
                    fg_unit_id: pair.fg_unit_id,
                    rm_unit_id: unitId ?? pair.rm_unit_id,
                    rm_is_others: data.is_others ?? pair.rm_is_others,
                });
            }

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

            if (suppliers !== undefined) {
                await syncSuppliers(tx, existing.id, suppliers);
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
        // The pair locks can wait for a recipe save, Prodev, or a PO approve (FG paired RM security F1).
        }, { maxWait: 5_000, timeout: 15_000 });

        void enqueueRMSheetSync({ action: "upsert", rawMaterialId: rm.id });
        return mapResponse(rm, access);
    } catch (err) {
        if (isPrismaUniqueError(err)) {
            throw new BadRequestError("Barcode telah digunakan, tolong ubah dengan barcode lainnya");
        }
        return throwPairWriteError(err);
    }
};

export const setForecastEligibility = async (
    slugs: string[],
    isOthers: boolean,
    actorEmail: string,
    access: SupplierReadAccess = unrestrictedSupplierAccess,
): Promise<{ affected: number }> => {
    const { active, result } = await prisma.$transaction(async tx => {
    await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM raw_materials WHERE slug = ANY(${slugs}::text[]) ORDER BY id FOR UPDATE`;
    if (!access.fragrance && await tx.rawMaterial.count({ where: { slug: { in: slugs }, supplier_materials: { some: { supplier: { is_fragrance: true } } } } })) {
        throw new ForbiddenError("Tidak memiliki akses untuk mengubah material ini.");
    }
    // FG README P13: under the RM locks no pair can start on these RM (a pair locks its RM too).
    if (isOthers && await tx.rawMaterial.count({ where: { slug: { in: slugs }, deleted_at: null, paired_fg_id: { not: null } } })) {
        throw pairOthersLockedError();
    }
    const active = await tx.rawMaterial.findMany({
        where: { slug: { in: slugs }, deleted_at: null },
        select: { id: true },
    });
    const result = await tx.rawMaterial.updateMany({
        where: { id: { in: active.map((rm) => rm.id) } },
        data: { is_others: isOthers, updated_by: actorEmail },
    });
    return { active, result };
    });
    for (const rm of active) {
        void enqueueRMSheetSync({ action: "upsert", rawMaterialId: rm.id });
    }
    return { affected: result.count };
};

export const softDelete = async (
    slug: string,
    actorEmail: string,
): Promise<{ deleted: boolean; removed_anchor_group_item: RemovedAnchorGroupItem | null }> => {
    const { rm, item } = await prisma.$transaction(async (tx) => {
        // Lock first, read after: an anchor group save holds this row FOR SHARE while it adds the RM (D14).
        await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM raw_materials WHERE slug = ${slug} FOR UPDATE`;
        const existing = await tx.rawMaterial.findFirst({ where: { slug } });
        if (!existing)           throw new NotFoundError("Raw material tidak ditemukan");
        if (existing.deleted_at) throw new BadRequestError("Raw material sudah berada pada status deleted");
        const item = await trashRawMaterial(tx, existing.id, actorEmail);
        return { rm: existing, item };
    });
    enqueueRawMaterialTrashSync("delete", rm);
    return { deleted: true, removed_anchor_group_item: item };
};

export const restore = async (slug: string, actorEmail: string): Promise<{ restored: boolean }> => {
    const rm = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM raw_materials WHERE slug = ${slug} FOR UPDATE`;
        const existing = await tx.rawMaterial.findFirst({ where: { slug } });
        if (!existing)            throw new NotFoundError("Raw material tidak ditemukan");
        if (!existing.deleted_at) throw new BadRequestError("Raw material tidak berada pada status deleted");
        await restoreRawMaterial(tx, existing.id, actorEmail);
        return existing;
    });
    enqueueRawMaterialTrashSync("upsert", rm);
    return { restored: true };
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
        if (isPrismaForeignKeyError(err)) throw new ConflictError("Raw material masih memiliki data yang direferensikan dan tidak dapat dihapus permanen.", "RM_DELETE_RESTRICTED");
        throw err;
    }
};

export const clean = async (_actorEmail: string): Promise<{ deleted: number }> => {
    const count = await prisma.rawMaterial.count({ where: { deleted_at: { not: null } } });
    if (count === 0) throw new BadRequestError("Tidak ada raw material yang akan dihapus");
    try {
        const result = await prisma.rawMaterial.deleteMany({ where: { deleted_at: { not: null } } });
        return { deleted: result.count };
    } catch (err) {
        if (isPrismaForeignKeyError(err)) throw new ConflictError("Sebagian raw material masih memiliki data yang direferensikan dan tidak dapat dihapus permanen.", "RM_DELETE_RESTRICTED");
        throw err;
    }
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
const reportOrderSql = (query: QueryRMDTO): Prisma.Sql => {
    const direction = query.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    let column = Prisma.sql`"row"."updated_at"`;
    switch (query.sortBy) {
        case "updated_at": column = Prisma.sql`"row"."updated_at"`; break;
        case "created_at": column = Prisma.sql`"row"."created_at"`; break;
        case "name": column = Prisma.sql`"row"."name"`; break;
        case "barcode": column = Prisma.sql`"row"."barcode"`; break;
        case "category": column = Prisma.sql`"category"."name"`; break;
    }
    return Prisma.sql`${column} ${direction}, "row"."slug" ASC`;
};

const resolveRMExportRows = async (
    query: QueryRMDTO,
    rates: RatesMap,
    options: ReportAccess,
    selectedIds?: readonly string[],
    db: Prisma.TransactionClient = prisma,
): Promise<{ allowedKeys: Array<keyof typeof RM_EXPORT_ALL_HEADERS>; rows: RMExportRow[] }> => {
    const where = buildRMWhere(query, options.supplierAccess);
    const batches = selectedIds
        ? Array.from({ length: Math.ceil(selectedIds.length / 1000) }, (_, i) => selectedIds.slice(i * 1000, (i + 1) * 1000))
        : [undefined];
    const scopedWhere = (ids: readonly string[] | undefined): Prisma.RawMaterialWhereInput =>
        ids ? { AND: [where, { slug: { in: [...ids] } }] } : where;
    const totals = await Promise.all(batches.map((ids) => db.rawMaterial.count({ where: scopedWhere(ids) })));
    const total = totals.reduce((sum, count) => sum + count, 0);
    assertReportSize(total);
    if (selectedIds && total !== selectedIds.length) assertSelectedMembership(selectedIds, []);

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

    const readItems = (ids: readonly string[] | undefined) => db.rawMaterial.findMany({
        where: scopedWhere(ids),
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
    let items = (await Promise.all(batches.map(readItems))).flat();
    if (selectedIds) {
        assertSelectedMembership(selectedIds, items.map((row) => row.slug));
        const slugs = items.map((row) => row.slug);
        const ordered = await db.$queryRaw<Array<{ slug: string }>>(Prisma.sql`
            SELECT "row"."slug" FROM "raw_materials" AS "row"
            LEFT JOIN "raw_mat_categories" AS "category" ON "category"."id" = "row"."raw_mat_categories_id"
            WHERE "row"."slug" = ANY(${slugs}::text[])
            ORDER BY ${reportOrderSql(query)}
        `);
        const bySlug = new Map(items.map((row) => [row.slug, row]));
        items = ordered.map(({ slug }) => {
            const row = bySlug.get(slug);
            if (!row) throw new BadRequestError("Data laporan berubah. Refresh dan coba lagi.");
            return row;
        });
    }

    const rows = items.map((rm): RMExportRow => {
        const preferred = rm.supplier_materials.find(item => canReadSupplier(item.supplier.is_fragrance, options.supplierAccess ?? unrestrictedSupplierAccess)) ?? null;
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
            currency:  preferred?.currency              ?? "",
            priceIdr:  preferred
                ? toIdr(preferred.unit_price.toNumber(), preferred.currency, rates)
                : 0,
            updatedBy: rm.updated_by ?? "",
        };
    });

    return { allowedKeys, rows };
};

export const exportCsv = async (
    query: QueryRMDTO,
    rates: RatesMap,
    options: ReportAccess,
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
    options: ReportAccess,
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

export const reportRows = async (request: RequestRMReportDTO, rates: RatesMap, options: ReportAccess): Promise<ResponseRMReportDTO> => prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    const query = { ...request.query, ...(request.columns ? { visibleColumns: request.columns.join(",") } : {}) };
    const { allowedKeys, rows } = await resolveRMExportRows(query, rates, options, request.scope === "SELECTED" ? request.selected_ids : undefined, tx);
    if (allowedKeys.length === 0) throw new BadRequestError("Tidak ada kolom laporan yang diizinkan.");
    return { title: "Raw Materials", columns: allowedKeys.map((key) => ({ key, label: RM_EXPORT_ALL_HEADERS[key as keyof typeof RM_EXPORT_ALL_HEADERS] })), rows: rows.map((row) => Object.fromEntries(allowedKeys.map((key) => [key, row[key] ?? null]))), total: rows.length };
}, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 10_000, timeout: 120_000 });

export const reportCsv = async (request: RequestRMReportDTO, rates: RatesMap, options: ReportAccess): Promise<Buffer> => {
    const report = await reportRows(request, rates, options);
    const escape = (value: string | number | boolean | null): string => {
        const text = value === null ? "" : String(value);
        const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
        return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
    };
    const lines = [report.columns.map((column) => escape(column.label)).join(","), ...report.rows.map((row) => report.columns.map((column) => escape(row[column.key] ?? null)).join(","))];
    return Buffer.from(`\uFEFF${lines.join("\r\n")}\r\n`, "utf8");
};
