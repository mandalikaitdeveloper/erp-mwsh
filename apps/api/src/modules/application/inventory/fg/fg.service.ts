import type {
    FinishGood,
    FinishGoodSize,
    FinishGoodCategory,
    Unit,
    FinishGoodForecastParam,
    FGStatus,
    Prisma,
    GENDER,
} from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import {
    getOrCreateSize,
    getOrCreateCategory,
    getOrCreateUnit,
} from "../../../../lib/get-or-create.js";
import {
    isPrismaUniqueError,
    isPrismaUniqueErrorOn,
    isPrismaNotFoundError,
} from "../../../../lib/prisma-errors.js";
import { BadRequestError, NotFoundError } from "../../../../lib/errors.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import type {
    RequestFGDTO,
    ResponseFGDTO,
    QueryFGDTO,
    ResponseFGExportRowsDTO,
} from "./fg.schema.js";
import { enqueueFGSheetSync } from "./sheet/sheet.queue.js";
import { generateUniqueFGSlug } from "./fg.utils.js";

const FG_SORT_KEYS = new Set(["updated_at", "created_at", "name", "code", "slug", "status", "gender"]);
import { workbookToCsvBuffer } from "../../../../lib/csv.js";
import ExcelJS from "exceljs";
import {
    EXPORT_ALL_HEADERS,
    EXPORT_COLUMN_KEYS,
} from "./import/import.schema.js";

type FGWithRelations = FinishGood & {
    size: FinishGoodSize | null;
    category: FinishGoodCategory | null;
    unit: Unit | null;
    forecast_param: FinishGoodForecastParam | null;
};

const mapFGResponse = (fg: FGWithRelations): ResponseFGDTO => ({
    code: fg.code,
    slug: fg.slug,
    name: fg.name,
    forecast_group: null,
    gender: fg.gender,
    status: fg.status,
    size: fg.size?.size ?? null,
    category: fg.category?.name ?? null,
    unit: fg.unit?.name ?? null,
    description: fg.description ?? null,
    is_others: fg.is_others,
    updated_by: fg.updated_by ?? null,
    created_at: fg.created_at,
    updated_at: fg.updated_at,
    deleted_at: fg.deleted_at,
    forecast_param: fg.forecast_param
        ? {
              z_value: fg.forecast_param.z_value?.toNumber() ?? 1.65,
              lead_time: fg.forecast_param.lead_time ?? 30,
              distribution_percentage:
                  fg.forecast_param.distribution_percentage.toNumber(),
              safety_percentage: fg.forecast_param.safety_percentage.toNumber(),
          }
        : null,
});

const buildFGWhere = (query: QueryFGDTO): Prisma.FinishGoodWhereInput => ({
    deleted_at: query.trash ? { not: null } : null,
    ...(query.status && { status: query.status as FGStatus }),
    ...(query.gender && { gender: query.gender as GENDER }),
    ...(typeof query.is_others === "boolean" && { is_others: query.is_others }),
    ...(query.category_id && { category_id: query.category_id }),
    ...(query.size_id && { size_id: query.size_id }),
    ...(query.unit_id && { unit_id: query.unit_id }),
    ...(query.search && {
        OR: [
            { name: { contains: String(query.search), mode: "insensitive" } },
            { code: { contains: String(query.search), mode: "insensitive" } },
        ],
    }),
});

export const list = async (
    query: QueryFGDTO,
): Promise<PaginatedResponse<ResponseFGDTO, QueryFGDTO>> => {
    const { skip, take } = GetPagination(
        Number(query.page ?? 1),
        Number(query.take ?? 20),
    );
    const where = buildFGWhere(query);

    const [items, total] = await Promise.all([
        prisma.finishGood.findMany({
            where,
            include: {
                size: true,
                category: true,
                unit: true,
                forecast_param: true,
            },
            orderBy: {
                [FG_SORT_KEYS.has(query.sortBy ?? "") ? query.sortBy! : "updated_at"]:
                    query.sortOrder === "asc" ? "asc" : "desc",
            },
            skip,
            take,
        }),
        prisma.finishGood.count({ where }),
    ]);

    return {
        items: (items as FGWithRelations[]).map(mapFGResponse),
        total,
        page: Number(query.page ?? 1),
        take,
        query,
    };
};

export const detail = async (slug: string): Promise<ResponseFGDTO> => {
    const fg = await prisma.finishGood.findFirst({
        where: { slug, deleted_at: null },
        include: {
            size: true,
            category: true,
            unit: true,
            forecast_param: true,
        },
    });
    if (!fg) throw new NotFoundError("Finish Good tidak ditemukan");
    return mapFGResponse(fg as FGWithRelations);
};

export const create = async (
    data: RequestFGDTO,
    actorEmail: string,
): Promise<ResponseFGDTO> => {
    try {
    const result = await prisma.$transaction(async (tx) => {
            const sizeRec = await getOrCreateSize(tx, Number(data.size));
            const categoryRec = await getOrCreateCategory(tx, String(data.category));
            const unitRec = await getOrCreateUnit(tx, data.unit ?? "PCS");
            const slug = await generateUniqueFGSlug(tx, data.name);

            const fg = await tx.finishGood.create({
                data: {
                    code: data.code,
                    slug,
                    name: data.name,
                    gender: (data.gender ?? "UNISEX") as GENDER,
                    status: (data.status ?? "ACTIVE") as FGStatus,
                    size_id: sizeRec.id,
                    category_id: categoryRec.id,
                    unit_id: unitRec.id,
                    description: data.description ?? null,
                    is_others: data.is_others ?? false,
                    updated_by: actorEmail,
                },
            });

            await tx.finishGoodForecastParam.create({
                data: {
                    fg_id: fg.id,
                    z_value: data.z_value != null ? Number(data.z_value) : null,
                    lead_time: data.lead_time != null ? Number(data.lead_time) : null,
                    distribution_percentage: data.distribution_percentage != null
                        ? Number(data.distribution_percentage)
                        : 0,
                    safety_percentage: data.safety_percentage != null
                        ? Number(data.safety_percentage)
                        : 0,
                },
            });

            const full = await tx.finishGood.findUniqueOrThrow({
                where: { id: fg.id },
                include: {
                    size: true,
                    category: true,
                    unit: true,
                    forecast_param: true,
                },
            });

            return {
                response: mapFGResponse(full as FGWithRelations),
                id: full.id,
            };
        });
        void enqueueFGSheetSync({ action: "upsert", fgId: result.id });
        return result.response;
    } catch (err) {
        if (isPrismaUniqueErrorOn(err, "code"))
            throw new BadRequestError("Kode FG sudah digunakan");
        if (isPrismaUniqueErrorOn(err, "slug"))
            throw new BadRequestError("Slug FG sudah digunakan");
        if (isPrismaUniqueError(err))
            throw new BadRequestError("Data FG sudah digunakan");
        throw err;
    }
};

export const update = async (
    slug: string,
    data: Partial<RequestFGDTO>,
    actorEmail: string,
): Promise<ResponseFGDTO> => {
    // Code and slug are stable identifiers used by URLs, imports, and sheet sync.
    const {
        size,
        category,
        unit,
        code: _ignored,
        z_value,
        lead_time,
        distribution_percentage,
        safety_percentage,
        ...fgFields
    } = data;

        const result = await prisma.$transaction(async (tx) => {
        const sizeId =
            size !== undefined
                ? (await getOrCreateSize(tx, Number(size))).id
                : undefined;
        const categoryId =
            category !== undefined
                ? (await getOrCreateCategory(tx, String(category))).id
                : undefined;
        const unitId =
            unit !== undefined
                ? (await getOrCreateUnit(tx, String(unit))).id
                : undefined;

        let fg: FinishGood;
        try {
            fg = await tx.finishGood.update({
                where: { slug },
                data: {
                    ...fgFields,
                    size_id: sizeId,
                    category_id: categoryId,
                    unit_id: unitId,
                    updated_by: actorEmail,
                },
            });
        } catch (err) {
            if (isPrismaNotFoundError(err))
                throw new NotFoundError("Finish Good tidak ditemukan");
            throw err;
        }

        const hasForecastUpdate = [
            z_value,
            lead_time,
            distribution_percentage,
            safety_percentage,
        ].some((v) => v !== undefined);

        if (hasForecastUpdate) {
            const parsedZValue = z_value === undefined ? undefined : z_value === null ? null : Number(z_value);
            const parsedLeadTime = lead_time === undefined ? undefined : lead_time === null ? null : Number(lead_time);
            const parsedDist = distribution_percentage === undefined
                ? undefined
                : distribution_percentage === null ? 0 : Number(distribution_percentage);
            const parsedSafety = safety_percentage === undefined
                ? undefined
                : safety_percentage === null ? 0 : Number(safety_percentage);

            await tx.finishGoodForecastParam.upsert({
                where: { fg_id: fg.id },
                update: {
                    z_value: parsedZValue,
                    lead_time: parsedLeadTime,
                    distribution_percentage: parsedDist,
                    safety_percentage: parsedSafety,
                },
                create: {
                    fg_id: fg.id,
                    z_value: parsedZValue ?? null,
                    lead_time: parsedLeadTime ?? null,
                    distribution_percentage: parsedDist ?? 0,
                    safety_percentage: parsedSafety ?? 0,
                },
            });
        }

        const full = await tx.finishGood.findUniqueOrThrow({
            where: { id: fg.id },
            include: {
                size: true,
                category: true,
                unit: true,
                forecast_param: true,
            },
        });

        return {
            response: mapFGResponse(full as FGWithRelations),
            id: full.id,
        };
    });
    void enqueueFGSheetSync({ action: "upsert", fgId: result.id });
    return result.response;
};

export const setForecastEligibility = async (
    slugs: string[],
    isOthers: boolean,
    actorEmail: string,
): Promise<{ affected: number }> => {
    const active = await prisma.finishGood.findMany({
        where: { slug: { in: slugs }, deleted_at: null },
        select: { id: true },
    });
    const result = await prisma.finishGood.updateMany({
        where: { id: { in: active.map((fg) => fg.id) } },
        data: { is_others: isOthers, updated_by: actorEmail },
    });
    for (const fg of active) {
        void enqueueFGSheetSync({ action: "upsert", fgId: fg.id });
    }
    return { affected: result.count };
};

export const changeStatus = async (
    slug: string,
    status: FGStatus,
    actorEmail: string,
): Promise<ResponseFGDTO> => {
    try {
        const fg = await prisma.finishGood.update({
            where: { slug },
            data: { status, updated_by: actorEmail },
            include: {
                size: true,
                category: true,
                unit: true,
                forecast_param: true,
            },
        });
        return mapFGResponse(fg as FGWithRelations);
    } catch (err) {
        if (isPrismaNotFoundError(err))
            throw new NotFoundError("Finish Good tidak ditemukan");
        throw err;
    }
};

export const softDelete = async (
    slug: string,
    actorEmail: string,
): Promise<void> => {
    try {
        const fg = await prisma.finishGood.update({
            where: { slug, deleted_at: null },
            data: { deleted_at: new Date(), updated_by: actorEmail },
        });
        void enqueueFGSheetSync({ action: "delete", fgId: fg.id });
    } catch (err) {
        if (isPrismaNotFoundError(err))
            throw new NotFoundError("Finish Good tidak ditemukan atau sudah dihapus");
        throw err;
    }
};

export const restore = async (
    slug: string,
    actorEmail: string,
): Promise<ResponseFGDTO> => {
    try {
        const fg = await prisma.finishGood.update({
            where: { slug, deleted_at: { not: null } },
            data: { deleted_at: null, updated_by: actorEmail },
            include: {
                size: true,
                category: true,
                unit: true,
                forecast_param: true,
            },
        });
        void enqueueFGSheetSync({ action: "upsert", fgId: fg.id });
        return mapFGResponse(fg as FGWithRelations);
    } catch (err) {
        if (isPrismaNotFoundError(err))
            throw new NotFoundError("Finish Good tidak ditemukan atau tidak ada di trash");
        throw err;
    }
};

export const clean = async (): Promise<{ count: number }> => {
    const trashed = await prisma.finishGood.findMany({
        where: { deleted_at: { not: null } },
        select: { id: true },
    });
    const { count } = await prisma.finishGood.deleteMany({
        where: { deleted_at: { not: null } },
    });
    for (const fg of trashed) {
        void enqueueFGSheetSync({ action: "delete", fgId: fg.id });
    }
    return { count };
};

export const EXPORT_MAX_ROWS = 50_000;
const FORECAST_KEYS = new Set(["distribution", "safety", "zValue", "leadTime"]);

type FGExportRow = Record<string, string | number>;

const resolveFGExportRows = async (
    query: QueryFGDTO,
    options: { includeForecast: boolean },
): Promise<{ allowedKeys: string[]; rows: FGExportRow[] }> => {
    const allKeys = [...EXPORT_COLUMN_KEYS];
    const requestedKeys = query.visibleColumns
        ? query.visibleColumns
              .split(",")
              .map((k) => k.trim())
              .filter((k) => allKeys.includes(k as keyof typeof EXPORT_ALL_HEADERS))
        : allKeys;
    const allowedKeys = options.includeForecast
        ? requestedKeys
        : requestedKeys.filter((k) => !FORECAST_KEYS.has(k));

    const where = buildFGWhere(query);
    const total = await prisma.finishGood.count({ where });
    if (total > EXPORT_MAX_ROWS)
        throw new BadRequestError(
            `Data terlalu besar (${total} baris). Gunakan filter. Maks ${EXPORT_MAX_ROWS} baris.`,
        );

    const sortKey = FG_SORT_KEYS.has(query.sortBy ?? "") ? query.sortBy! : "updated_at";
    const sortDir = query.sortOrder === "asc" ? "asc" : "desc";
    const items = await prisma.finishGood.findMany({
        where,
        include: {
            size: true,
            category: true,
            unit: true,
            forecast_param: true,
        },
        orderBy: { [sortKey]: sortDir },
    });

    const rows = (items as FGWithRelations[]).map((fg): FGExportRow => ({
        slug: fg.slug,
        code: fg.code,
        name: fg.name,
        category: fg.category?.name ?? "",
        gender: fg.gender,
        size: fg.size?.size ?? "",
        uom: fg.unit?.name ?? "",
        distribution: fg.forecast_param?.distribution_percentage?.toNumber() ?? 0,
        safety: fg.forecast_param?.safety_percentage?.toNumber() ?? 0,
        others: fg.is_others ? "TRUE" : "FALSE",
        zValue: fg.forecast_param?.z_value?.toNumber() ?? "",
        leadTime: fg.forecast_param?.lead_time ?? "",
        status: fg.status,
        updatedBy: fg.updated_by ?? "",
    }));

    return { allowedKeys, rows };
};

export const exportCsv = async (
    query: QueryFGDTO,
    options: { includeForecast: boolean },
): Promise<Buffer> => {
    const { allowedKeys, rows } = await resolveFGExportRows(query, options);

    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("Finish Goods");
    sheet.columns = allowedKeys.map((key) => ({
        header: EXPORT_ALL_HEADERS[key as keyof typeof EXPORT_ALL_HEADERS],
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
    query: QueryFGDTO,
    options: { includeForecast: boolean },
): Promise<ResponseFGExportRowsDTO> => {
    const { allowedKeys, rows } = await resolveFGExportRows(query, options);
    return {
        columns: allowedKeys.map((key) => ({
            key,
            label: EXPORT_ALL_HEADERS[key as keyof typeof EXPORT_ALL_HEADERS],
        })),
        // Unlike exportCsv (where ExcelJS's sheet.columns definition silently
        // drops keys not listed there), rows are returned as-is here — must trim
        // to allowedKeys ourselves or a caller without forecast perm would still
        // receive forecast fields in the row payload even though `columns` omits them.
        rows: rows.map((row) =>
            Object.fromEntries(
                allowedKeys.map((key) => [key, row[key]] as [string, string | number]),
            ),
        ),
    };
};
