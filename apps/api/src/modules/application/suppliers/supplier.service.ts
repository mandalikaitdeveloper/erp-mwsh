import type { RequestSupplierReportDTO, ResponseSupplierReportDTO } from "./supplier.schema.js";
import { assertReportSize, assertSelectedMembership } from "../../../lib/table-report.js";
import prisma from "../../../config/prisma.js";
import { Prisma, type Supplier } from "@prisma/client";
import { GetPagination } from "../../../lib/utils/pagination.js";
import { chunk } from "../../../lib/utils/chunk.js";
import { normalizeSlug } from "../../../lib/utils/normalize-slug.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../lib/errors.js";
import { isPrismaForeignKeyError } from "../../../lib/prisma-errors.js";
import { workbookToCsvBuffer } from "../../../lib/csv.js";
import type { PaginatedResponse } from "../../../types/index.js";
import type {
    RequestSupplierDTO,
    ResponseSupplierDTO,
    QuerySupplierDTO,
    ResponseSupplierExportRowsDTO,
} from "./supplier.schema.js";
import ExcelJS from "exceljs";
import {
    SUPPLIER_EXPORT_ALL_HEADERS,
    SUPPLIER_EXPORT_COLUMN_KEYS,
} from "./import/import.schema.js";
import { enqueueSupplierSheetSync } from "../../../queues/supplier-sheet.queue.js";
import { buildSupplierCode } from "../../../lib/supplier-code.js";
import { SUPPLIER_CATEGORY, takeDomainLock } from "../../../lib/locks.js";
import { beginSupplierWrite, finishSupplierWrite } from "../forecast/internal/sign-off/recommendation-group-move.shared.js";

// ── Private helpers ──────────────────────────────────────────────────────────

const isUniqueConflict = (err: Prisma.PrismaClientKnownRequestError, field: string): boolean => {
    const target = err.meta?.target;
    if (
        (Array.isArray(target) && target.includes(field)) ||
        (typeof target === "string" && target.includes(field))
    ) {
        return true;
    }
    if (typeof err.message === "string") {
        return (
            err.message.includes(`(\`${field}\`)`) ||
            err.message.includes(`(${field})`) ||
            err.message.includes(`_${field}_key`)
        );
    }
    return false;
};

export const buildCode = (name: string): Promise<string> => buildSupplierCode(name, prisma);

const mapResponse = (row: Supplier): ResponseSupplierDTO => ({
    code:       row.code,
    name:       row.name,
    slug:       row.slug,
    addresses:  row.addresses,
    country:    row.country,
    phone:      row.phone,
    source:     row.source,
    currency:   row.currency,
    updated_by: row.updated_by,
    deleted_at: row.deleted_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
});

// D05: the keys are the shared enum of the query; each key names its column.
const SUPPLIER_SORT_COLUMN: Record<NonNullable<QuerySupplierDTO["sortBy"]>, keyof Prisma.SupplierOrderByWithRelationInput> = {
    name: "name", country: "country", updated_at: "updated_at", created_at: "created_at",
};

const buildReportWhere = (query: QuerySupplierDTO): Prisma.SupplierWhereInput => ({
        is_fragrance: false,
        deleted_at: query.trash ? { not: null } : null,
        ...(query.source === undefined ? {} : { source: query.source }),
        ...(query.search && {
            OR: [
                { code:    { contains: query.search, mode: "insensitive" } },
                { name:    { contains: query.search, mode: "insensitive" } },
                { country: { contains: query.search, mode: "insensitive" } },
                { phone:   { contains: query.search, mode: "insensitive" } },
            ],
        }),
});

// ── Exported service functions ───────────────────────────────────────────────

export const list = async (
    query: QuerySupplierDTO,
): Promise<PaginatedResponse<ResponseSupplierDTO, QuerySupplierDTO>> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));

    const where = buildReportWhere(query);

    const sortKey = SUPPLIER_SORT_COLUMN[query.sortBy ?? "updated_at"];
    const sortDir = query.sortOrder === "asc" ? "asc" : "desc";
    const orderBy: Prisma.SupplierOrderByWithRelationInput[] = [{ [sortKey]: sortDir }, { slug: "asc" }];

    const [items, total] = await Promise.all([
        prisma.supplier.findMany({ where, skip, take, orderBy }),
        prisma.supplier.count({ where }),
    ]);

    return {
        items: items.map(mapResponse),
        total,
        page: Number(query.page ?? 1),
        take,
        query,
    };
};

export const detail = async (slug: string): Promise<ResponseSupplierDTO> => {
    const row = await prisma.supplier.findUnique({ where: { slug } });
    if (!row || row.deleted_at !== null || row.is_fragrance) throw new NotFoundError("Supplier tidak ditemukan");
    return mapResponse(row);
};

export const create = async (
    data: RequestSupplierDTO,
    actorEmail: string,
): Promise<ResponseSupplierDTO> => {
    const slug = normalizeSlug(data.name);
    const code = data.code?.toUpperCase() ?? await buildCode(data.name);

    try {
        const row = await prisma.supplier.create({
            data: { ...data, code, slug, is_fragrance: false, updated_by: actorEmail },
        });
        void enqueueSupplierSheetSync({ action: "upsert", supplierId: row.id, slug: row.slug });
        return mapResponse(row);
    } catch (err: unknown) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
            if (isUniqueConflict(err, "code"))
                throw new BadRequestError(
                    data.code ? "Code supplier sudah digunakan" : "Gagal generate code unik, coba lagi",
                );
            if (isUniqueConflict(err, "phone"))
                throw new BadRequestError("Nomor telepon supplier sudah digunakan");
            throw new BadRequestError("Nama supplier sudah digunakan");
        }
        throw err;
    }
};

export const update = async (
    slug: string,
    data: Partial<RequestSupplierDTO>,
    actorEmail: string,
): Promise<ResponseSupplierDTO> => {
    const { code: rawCode, ...restData } = data;
    const normalizedCode = rawCode?.toUpperCase();

    try {
        const row = await prisma.$transaction(async (tx) => {
            // BR18: an update can change source, so it serializes with bulk WO approval first.
            await takeDomainLock(tx, SUPPLIER_CATEGORY);
            const existing = await tx.supplier.findUnique({
                where: { slug },
                select: { id: true, source: true, is_fragrance: true, deleted_at: true },
            });
            if (!existing || existing.deleted_at !== null || existing.is_fragrance)
                throw new NotFoundError("Supplier tidak ditemukan");
            // Recommendation approval BR3, A14, PD1: a source change moves the General WOs of every item that prefers this
            // supplier. The unit locks, the supplier row, and the item rows come after the domain lock (flow.md → Lock order).
            const move = await beginSupplierWrite(tx, [
                { id: existing.id, source: restData.source ?? existing.source, isFragrance: false, deleted: false },
            ]);
            const updated = await tx.supplier.update({
                where: { slug },
                data:  {
                    ...restData,
                    ...(normalizedCode !== undefined && { code: normalizedCode }),
                    // slug TIDAK pernah diubah — immutable after create
                    updated_by: actorEmail,
                },
            });
            await finishSupplierWrite(tx, move, actorEmail);
            return updated;
        });
        void enqueueSupplierSheetSync({ action: "upsert", supplierId: row.id, slug: row.slug });
        return mapResponse(row);
    } catch (err: unknown) {
        if (err instanceof Prisma.PrismaClientKnownRequestError) {
            if (err.code === "P2025") throw new NotFoundError("Supplier tidak ditemukan");
            if (err.code === "P2002") {
                if (isUniqueConflict(err, "code"))  throw new BadRequestError("Code supplier sudah digunakan");
                if (isUniqueConflict(err, "phone")) throw new BadRequestError("Nomor telepon supplier sudah digunakan");
                throw new BadRequestError("Nama supplier sudah digunakan");
            }
        }
        throw err;
    }
};

export const softDelete = async (
    slug: string,
    actorEmail: string,
): Promise<{ deleted: boolean }> => {
    const existing = await prisma.$transaction(async (tx) => {
        await takeDomainLock(tx, SUPPLIER_CATEGORY);
        const row = await tx.supplier.findUnique({ where: { slug } });
        if (!row || row.is_fragrance) throw new NotFoundError("Supplier tidak ditemukan");
        if (row.deleted_at !== null) throw new BadRequestError("Supplier sudah ada di trash");
        // Recommendation approval BR3, A14, PD1: the planning group reads only live suppliers, so a delete moves WOs.
        const move = await beginSupplierWrite(tx, [{ id: row.id, source: row.source, isFragrance: false, deleted: true }]);

        const result = await tx.supplier.updateMany({
            where: { slug, deleted_at: null, is_fragrance: false },
            data:  { deleted_at: new Date(), updated_by: actorEmail },
        });
        if (result.count === 0) throw new BadRequestError("Supplier sudah ada di trash");
        await finishSupplierWrite(tx, move, actorEmail);
        return row;
    });
    void enqueueSupplierSheetSync({ action: "delete", supplierId: existing.id, slug });
    return { deleted: true };
};

export const restore = async (
    slug: string,
    actorEmail: string,
): Promise<{ restored: boolean }> => {
    const existing = await prisma.$transaction(async (tx) => {
        await takeDomainLock(tx, SUPPLIER_CATEGORY);
        const row = await tx.supplier.findUnique({ where: { slug } });
        if (!row || row.is_fragrance) throw new NotFoundError("Supplier tidak ditemukan");
        if (row.deleted_at === null) throw new BadRequestError("Supplier tidak ada di trash");
        // Recommendation approval BR3, A14, PD1: a restore gives the supplier back to the items that prefer it.
        const move = await beginSupplierWrite(tx, [{ id: row.id, source: row.source, isFragrance: false, deleted: false }]);

        const result = await tx.supplier.updateMany({
            where: { slug, deleted_at: { not: null }, is_fragrance: false },
            data:  { deleted_at: null, updated_by: actorEmail },
        });
        if (result.count === 0) throw new BadRequestError("Supplier tidak ada di trash");
        await finishSupplierWrite(tx, move, actorEmail);
        return row;
    });
    void enqueueSupplierSheetSync({ action: "upsert", supplierId: existing.id, slug });
    return { restored: true };
};

export const cleanTrash = async (
    _actorEmail: string,
): Promise<{ deleted: number }> => {
    try {
        const result = await prisma.$transaction(async (tx) => {
            await takeDomainLock(tx, SUPPLIER_CATEGORY);
            return tx.supplier.deleteMany({ where: { deleted_at: { not: null }, is_fragrance: false } });
        });
        return { deleted: result.count };
    } catch (error) {
        // Security F4: the Restrict FK of item_suppliers and supplier_materials refuses the purge.
        // The transaction rolled back, so nothing is deleted.
        if (isPrismaForeignKeyError(error)) {
            throw new ConflictError(
                "Sebagian supplier di Sampah masih dipakai item atau bahan baku. Hapus tautan supplier itu dulu.",
                "CONFLICT",
            );
        }
        throw error;
    }
};

type SupplierExportRow = Record<string, string | number>;

// Shared by exportCsv (CSV download) and exportRows (JSON, for the FE print
// column-picker) — same where/count-guard/sort/fetch, only the output format
// differs downstream.
const reportOrderSql = (query: QuerySupplierDTO): Prisma.Sql => {
    const direction = query.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    let column = Prisma.sql`"row"."updated_at"`;
    switch (query.sortBy) {
        case "updated_at": column = Prisma.sql`"row"."updated_at"`; break;
        case "created_at": column = Prisma.sql`"row"."created_at"`; break;
        case "name": column = Prisma.sql`"row"."name"`; break;
        case "country": column = Prisma.sql`"row"."country"`; break;
    }
    return Prisma.sql`${column} ${direction}, "row"."slug" ASC`;
};

const resolveSupplierExportRows = async (
    query: QuerySupplierDTO,
    selectedIds?: readonly string[],
    db: Prisma.TransactionClient = prisma,
): Promise<{ allowedKeys: Array<keyof typeof SUPPLIER_EXPORT_ALL_HEADERS>; rows: SupplierExportRow[] }> => {
    const allKeys    = [...SUPPLIER_EXPORT_COLUMN_KEYS];
    const allowedKeys = query.visibleColumns
        ? query.visibleColumns
              .split(",")
              .map((k) => k.trim())
              .filter((k): k is keyof typeof SUPPLIER_EXPORT_ALL_HEADERS =>
                  Object.hasOwn(SUPPLIER_EXPORT_ALL_HEADERS, k),
              )
        : allKeys;

    const where = buildReportWhere(query);

    const batches = selectedIds
        ? chunk(selectedIds, 1000)
        : [undefined];
    const scopedWhere = (ids: readonly string[] | undefined): Prisma.SupplierWhereInput =>
        ids ? { AND: [where, { slug: { in: [...ids] } }] } : where;
    const totals = await Promise.all(batches.map((ids) => db.supplier.count({ where: scopedWhere(ids) })));
    const total = totals.reduce((sum, count) => sum + count, 0);
    assertReportSize(total);
    if (selectedIds && total !== selectedIds.length) assertSelectedMembership(selectedIds, []);

    const sortBy    = query.sortBy    ?? "updated_at";
    const sortOrder = query.sortOrder ?? "desc";
    const orderBy: Prisma.SupplierOrderByWithRelationInput[] = [{ [sortBy]: sortOrder }, { slug: "asc" }];

    const readItems = (ids: readonly string[] | undefined) => db.supplier.findMany({ where: scopedWhere(ids), orderBy });
    let items = (await Promise.all(batches.map(readItems))).flat();
    if (selectedIds) {
        assertSelectedMembership(selectedIds, items.map((row) => row.slug));
        const slugs = items.map((row) => row.slug);
        const ordered = await db.$queryRaw<Array<{ slug: string }>>(Prisma.sql`
            SELECT "row"."slug" FROM "suppliers" AS "row"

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

    const rows = items.map((row): SupplierExportRow => ({
        slug:       row.slug,
        code:       row.code,
        name:       row.name,
        country:    row.country    ?? "",
        phone:      row.phone      ?? "",
        currency:   row.currency,
        source:     row.source,
        addresses:  row.addresses  ?? "",
        updated_by: row.updated_by ?? "",
        created_at: row.created_at.toISOString(),
        updated_at: row.updated_at.toISOString(),
    }));

    return { allowedKeys, rows };
};

export const exportCsv = async (query: QuerySupplierDTO): Promise<Buffer> => {
    const { allowedKeys, rows } = await resolveSupplierExportRows(query);

    const wb    = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Suppliers");
    sheet.columns = allowedKeys.map((key) => ({
        header: SUPPLIER_EXPORT_ALL_HEADERS[key],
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
export const exportRows = async (query: QuerySupplierDTO): Promise<ResponseSupplierExportRowsDTO> => {
    const { allowedKeys, rows } = await resolveSupplierExportRows(query);
    return {
        columns: allowedKeys.map((key) => ({ key, label: SUPPLIER_EXPORT_ALL_HEADERS[key] })),
        // Trim each row to allowedKeys — unlike exportCsv (ExcelJS's sheet.columns
        // definition silently drops keys not listed there), rows here are plain
        // objects and would otherwise leak every field regardless of the picker.
        rows: rows.map((row) =>
            Object.fromEntries(allowedKeys.map((key) => [key, row[key] as string | number])) as Record<string, string | number>,
        ),
    };
};

export const reportRows = async (request: RequestSupplierReportDTO): Promise<ResponseSupplierReportDTO> => prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    const query = { ...request.query, ...(request.columns ? { visibleColumns: request.columns.join(",") } : {}) };
    const { allowedKeys, rows } = await resolveSupplierExportRows(query, request.scope === "SELECTED" ? request.selected_ids : undefined, tx);
    if (allowedKeys.length === 0) throw new BadRequestError("Tidak ada kolom laporan yang diizinkan.");
    return { title: "Suppliers", columns: allowedKeys.map((key) => ({ key, label: SUPPLIER_EXPORT_ALL_HEADERS[key as keyof typeof SUPPLIER_EXPORT_ALL_HEADERS] })), rows: rows.map((row) => Object.fromEntries(allowedKeys.map((key) => [key, row[key] ?? null]))), total: rows.length };
}, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 10_000, timeout: 120_000 });

export const reportCsv = async (request: RequestSupplierReportDTO): Promise<Buffer> => {
    const report = await reportRows(request);
    const escape = (value: string | number | boolean | null): string => {
        const text = value === null ? "" : String(value);
        const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
        return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
    };
    const lines = [report.columns.map((column) => escape(column.label)).join(","), ...report.rows.map((row) => report.columns.map((column) => escape(row[column.key] ?? null)).join(","))];
    return Buffer.from(`\uFEFF${lines.join("\r\n")}\r\n`, "utf8");
};
