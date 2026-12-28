import type { RequestFragranceReportDTO, ResponseFragranceReportDTO } from "./fragrance.schema.js";
import { assertReportSize, assertSelectedMembership } from "../../../../lib/table-report.js";
import prisma from "../../../../config/prisma.js";
import { Prisma, type Supplier } from "@prisma/client";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { chunk } from "../../../../lib/utils/chunk.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import { BadRequestError, NotFoundError } from "../../../../lib/errors.js";
import { workbookToCsvBuffer } from "../../../../lib/csv.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import type {
    RequestFragranceDTO,
    ResponseFragranceDTO,
    QueryFragranceDTO,
    ResponseSupplierExportRowsDTO,
} from "./fragrance.schema.js";
import ExcelJS from "exceljs";
import {
    SUPPLIER_EXPORT_ALL_HEADERS,
    SUPPLIER_EXPORT_COLUMN_KEYS,
} from "../import/import.schema.js";
import { enqueueSupplierFragranceSheetSync } from "./sheet/sheet.queue.js";
import { buildSupplierCode } from "../../../../lib/supplier-code.js";
import { SUPPLIER_CATEGORY, takeDomainLock } from "../../../../lib/locks.js";
import { beginSupplierWrite, finishSupplierWrite } from "../../forecast/internal/sign-off/recommendation-group-move.shared.js";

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

const mapResponse = (row: Supplier): ResponseFragranceDTO => ({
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
const FRAGRANCE_SORT_COLUMN: Record<NonNullable<QueryFragranceDTO["sortBy"]>, keyof Prisma.SupplierOrderByWithRelationInput> = {
    name: "name", country: "country", updated_at: "updated_at", created_at: "created_at",
};

const buildReportWhere = (query: QueryFragranceDTO): Prisma.SupplierWhereInput => ({
        is_fragrance: true,
        ...(query.source === undefined ? {} : { source: query.source }),
        deleted_at: query.trash ? { not: null } : null,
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
    query: QueryFragranceDTO,
): Promise<PaginatedResponse<ResponseFragranceDTO, QueryFragranceDTO>> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));

    const where = buildReportWhere(query);

    const sortKey = FRAGRANCE_SORT_COLUMN[query.sortBy ?? "updated_at"];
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

export const detail = async (slug: string): Promise<ResponseFragranceDTO> => {
    const row = await prisma.supplier.findUnique({ where: { slug } });
    // Guard polarity: !row.is_fragrance → 404 (opposite of main supplier service)
    if (!row || row.deleted_at !== null || !row.is_fragrance)
        throw new NotFoundError("Supplier tidak ditemukan");
    return mapResponse(row);
};

export const create = async (
    data: RequestFragranceDTO,
    actorEmail: string,
): Promise<ResponseFragranceDTO> => {
    const slug = normalizeSlug(data.name);
    const code = data.code?.toUpperCase() ?? await buildSupplierCode(data.name, prisma);

    try {
        const row = await prisma.supplier.create({
            data: { ...data, code, slug, is_fragrance: true, updated_by: actorEmail },
        });
        void enqueueSupplierFragranceSheetSync({ action: "upsert", supplierId: row.id, slug: row.slug });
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
    data: Partial<RequestFragranceDTO>,
    actorEmail: string,
): Promise<ResponseFragranceDTO> => {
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
            // Guard polarity: !existing.is_fragrance → 404 (opposite of main supplier service)
            if (!existing || existing.deleted_at !== null || !existing.is_fragrance)
                throw new NotFoundError("Supplier tidak ditemukan");
            // Recommendation approval BR3, A14, PD1: a Fragrance supplier always gives FFO, so a `source` change moves no WO.
            // The same steps still run, and they take no lock when no group column changes.
            const move = await beginSupplierWrite(tx, [
                { id: existing.id, source: restData.source ?? existing.source, isFragrance: true, deleted: false },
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
        void enqueueSupplierFragranceSheetSync({ action: "upsert", supplierId: row.id, slug: row.slug });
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
        if (!row || !row.is_fragrance) throw new NotFoundError("Supplier tidak ditemukan");
        if (row.deleted_at !== null) throw new BadRequestError("Supplier sudah ada di trash");
        // Recommendation approval BR3, A14, PD1: the planning group reads only live suppliers, so a delete moves WOs out of FFO.
        const move = await beginSupplierWrite(tx, [{ id: row.id, source: row.source, isFragrance: true, deleted: true }]);

        const result = await tx.supplier.updateMany({
            where: { slug, deleted_at: null, is_fragrance: true },
            data:  { deleted_at: new Date(), updated_by: actorEmail },
        });
        if (result.count === 0) throw new BadRequestError("Supplier sudah ada di trash");
        await finishSupplierWrite(tx, move, actorEmail);
        return row;
    });
    void enqueueSupplierFragranceSheetSync({ action: "delete", supplierId: existing.id, slug });
    return { deleted: true };
};

export const restore = async (
    slug: string,
    actorEmail: string,
): Promise<{ restored: boolean }> => {
    const existing = await prisma.$transaction(async (tx) => {
        await takeDomainLock(tx, SUPPLIER_CATEGORY);
        const row = await tx.supplier.findUnique({ where: { slug } });
        if (!row || !row.is_fragrance) throw new NotFoundError("Supplier tidak ditemukan");
        if (row.deleted_at === null) throw new BadRequestError("Supplier tidak ada di trash");
        // Recommendation approval BR3, A14, PD1: a restore gives the Fragrance supplier back, so its items move into FFO.
        const move = await beginSupplierWrite(tx, [{ id: row.id, source: row.source, isFragrance: true, deleted: false }]);

        const result = await tx.supplier.updateMany({
            where: { slug, deleted_at: { not: null }, is_fragrance: true },
            data:  { deleted_at: null, updated_by: actorEmail },
        });
        if (result.count === 0) throw new BadRequestError("Supplier tidak ada di trash");
        await finishSupplierWrite(tx, move, actorEmail);
        return row;
    });
    void enqueueSupplierFragranceSheetSync({ action: "upsert", supplierId: existing.id, slug });
    return { restored: true };
};

export const cleanTrash = async (
    _actorEmail: string,
): Promise<{ deleted: number }> => {
    const result = await prisma.$transaction(async (tx) => {
        await takeDomainLock(tx, SUPPLIER_CATEGORY);
        return tx.supplier.deleteMany({
            where: { deleted_at: { not: null }, is_fragrance: true },
        });
    });
    return { deleted: result.count };
};

type SupplierExportRow = Record<string, string | number>;

// Shared by exportCsv (CSV download) and exportRows (JSON, for the FE print
// column-picker) — same where/count-guard/sort/fetch, only the output format
// differs downstream. Mirrors supplier.service.ts's resolveSupplierExportRows,
// scoped to is_fragrance: true.
const reportOrderSql = (query: QueryFragranceDTO): Prisma.Sql => {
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

const resolveFragranceExportRows = async (
    query: QueryFragranceDTO,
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

export const exportCsv = async (query: QueryFragranceDTO): Promise<Buffer> => {
    const { allowedKeys, rows } = await resolveFragranceExportRows(query);

    const wb    = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Fragrance Suppliers");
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
export const exportRows = async (query: QueryFragranceDTO): Promise<ResponseSupplierExportRowsDTO> => {
    const { allowedKeys, rows } = await resolveFragranceExportRows(query);
    return {
        columns: allowedKeys.map((key) => ({ key, label: SUPPLIER_EXPORT_ALL_HEADERS[key] })),
        rows: rows.map((row) =>
            Object.fromEntries(allowedKeys.map((key) => [key, row[key] as string | number])) as Record<string, string | number>,
        ),
    };
};

export const reportRows = async (request: RequestFragranceReportDTO): Promise<ResponseFragranceReportDTO> => prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    const query = { ...request.query, ...(request.columns ? { visibleColumns: request.columns.join(",") } : {}) };
    const { allowedKeys, rows } = await resolveFragranceExportRows(query, request.scope === "SELECTED" ? request.selected_ids : undefined, tx);
    if (allowedKeys.length === 0) throw new BadRequestError("Tidak ada kolom laporan yang diizinkan.");
    return { title: "Fragrance Suppliers", columns: allowedKeys.map((key) => ({ key, label: SUPPLIER_EXPORT_ALL_HEADERS[key as keyof typeof SUPPLIER_EXPORT_ALL_HEADERS] })), rows: rows.map((row) => Object.fromEntries(allowedKeys.map((key) => [key, row[key] ?? null]))), total: rows.length };
}, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 10_000, timeout: 120_000 });

export const reportCsv = async (request: RequestFragranceReportDTO): Promise<Buffer> => {
    const report = await reportRows(request);
    const escape = (value: string | number | boolean | null): string => {
        const text = value === null ? "" : String(value);
        const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
        return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
    };
    const lines = [report.columns.map((column) => escape(column.label)).join(","), ...report.rows.map((row) => report.columns.map((column) => escape(row[column.key] ?? null)).join(","))];
    return Buffer.from(`\uFEFF${lines.join("\r\n")}\r\n`, "utf8");
};
