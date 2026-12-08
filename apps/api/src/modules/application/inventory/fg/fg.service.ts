import type { RequestFGReportDTO, ResponseFGReportDTO } from "./fg.schema.js";
import { assertReportSize, assertSelectedMembership } from "../../../../lib/table-report.js";
import type { RequestFGGroupingChangeDTO } from "@erp/shared/inventory/fg/grouping/grouping.schema";
import { assignForecastGroup, prepareForecastGroupChange, applyForecastGroupChange, groupingChangesMembership } from "../shared/fg-group.shared.js";
import { assertNotOpenProdevMember, findOpenProdevMemberFgIds, prodevOpenFgError } from "../shared/prodev-member.shared.js";
import { Prisma } from "@prisma/client";
import type { FGStatus, GENDER, FinishGood, PrismaClient } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { chunk } from "../../../../lib/utils/chunk.js";
import {
    getOrCreateSize,
    getOrCreateCategory,
    getOrCreateUnit,
} from "../../../../lib/get-or-create.js";
import {
    isPrismaUniqueError,
    isPrismaUniqueErrorOn,
    isPrismaNotFoundError,
    isPrismaLockConflictError,
} from "../../../../lib/prisma-errors.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../lib/errors.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import { FG_BULK_STATUS_BLOCKED, FG_PAIRED_RM_IN_USE, FG_PAIRED_RM_IN_USE_MAX_CODES } from "./fg.schema.js";
import { releaseRawMaterialPair, trashRawMaterial, restoreRawMaterial, enqueueRawMaterialTrashSync, type RemovedAnchorGroupItem } from "../shared/rm-trash.shared.js";
import type {
    RequestFGDTO,
    ResponseFGDTO,
    QueryFGDTO,
    ResponseFGExportRowsDTO,
    ResponseFGCleanDTO,
    FGPairedRmInUseDetailsDTO,
    FGBulkStatusBlockedDetailsDTO,
    RequestFGBulkStatusDTO,
    ResponseFGBulkStatusDTO,
} from "./fg.schema.js";
import { enqueueFGSheetSync } from "../../../../queues/fg-sheet.queue.js";
import { assertPairConsistent, lockPairForFg, throwPairWriteError } from "../shared/pair-invariant.shared.js";
import { pairRmInTx, throwPairRmError, type PairRmAccess, type PairRmOutcome } from "../shared/pair-rm.shared.js";
import { enqueueRMSheetSync } from "../rm/sheet/sheet.queue.js";
import { generateUniqueFGSlug } from "../../../../lib/fg-slug.js";

const FG_SORT_KEYS = new Set(["updated_at", "created_at", "name", "code", "slug", "status", "gender"]);
import { workbookToCsvBuffer } from "../../../../lib/csv.js";
import ExcelJS from "exceljs";
import {
    EXPORT_ALL_HEADERS,
    EXPORT_COLUMN_KEYS,
} from "./import/import.schema.js";

export const FG_INCLUDE = {
    size: true,
    category: true,
    unit: true,
    forecast_param: { include: { forecast_group: true } },
    paired_rm: { select: { slug: true, barcode: true, name: true, deleted_at: true } },
} satisfies Prisma.FinishGoodInclude;

export type FGWithRelations = Prisma.FinishGoodGetPayload<{
    include: typeof FG_INCLUDE;
}>;

export const mapFGResponse = (fg: FGWithRelations): ResponseFGDTO => ({
    code: fg.code,
    slug: fg.slug,
    name: fg.name,
    forecast_group: fg.forecast_param?.forecast_group
        ? {
              id: fg.forecast_param.forecast_group.id,
              name: fg.forecast_param.forecast_group.name,
              role: fg.forecast_param.forecast_role,
          }
        : null,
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
    paired_rm: fg.paired_rm
        ? {
              slug: fg.paired_rm.slug,
              barcode: fg.paired_rm.barcode,
              name: fg.paired_rm.name,
              is_deleted: fg.paired_rm.deleted_at !== null,
          }
        : null,
    count_fg_stock_in_rm_planning: fg.count_fg_stock_in_rm_planning,
});

const buildFGWhere = (query: QueryFGDTO): Prisma.FinishGoodWhereInput => ({
    deleted_at: query.trash ? { not: null } : null,
    ...(query.status && { status: query.status as FGStatus }),
    ...(!query.status && query.exclude_status && { status: { not: query.exclude_status as FGStatus } }),
    ...(query.gender && { gender: query.gender as GENDER }),
    ...(typeof query.is_others === "boolean" && { is_others: query.is_others }),
    ...(query.category_id && { category_id: query.category_id }),
    ...(query.size_id && { size_id: query.size_id }),
    ...(query.category_slug !== undefined && { category: { slug: query.category_slug } }),
    ...(query.size !== undefined && { size: { size: query.size } }),
    ...(query.unit_id && { unit_id: query.unit_id }),
    ...(query.search && {
        OR: [
            { name: { contains: String(query.search), mode: "insensitive" } },
            { code: { contains: String(query.search), mode: "insensitive" } },
        ],
    }),
});

type FGPageIdRow = { id: string };

const fgInnerSortSql = (query: QueryFGDTO): Prisma.Sql => {
    switch (query.sortBy) {
        case "code":
            return Prisma.sql`"fg"."code"`;
        case "name":
            return Prisma.sql`"fg"."name"`;
        case "created_at":
            return Prisma.sql`"fg"."created_at"`;
        case "updated_at":
        default:
            return Prisma.sql`"fg"."updated_at"`;
    }
};

const fgGroupedOrderSql = (query: QueryFGDTO): Prisma.Sql => {
    const direction = query.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    return Prisma.sql`
        ("fg_group"."id" IS NULL) ASC,
        "fg_group"."name_key" ASC NULLS LAST,
        "fg_group"."id" ASC NULLS LAST,
        CASE
            WHEN "fg_group"."id" IS NULL THEN 4
            WHEN "fp"."forecast_role" = 'MAIN_BOTTLE' THEN 0
            WHEN "fp"."forecast_role" = 'VIAL' THEN 1
            WHEN "fp"."forecast_role" = 'ATOMIZER' THEN 2
            WHEN "fp"."forecast_role" = 'SINGLE' THEN 3
            ELSE 4
        END ASC,
        ${fgInnerSortSql(query)} ${direction},
        "fg"."slug" ASC
    `;
};

const fgFilterSql = (query: QueryFGDTO): Prisma.Sql => {
    const filters: Prisma.Sql[] = [
        query.trash
            ? Prisma.sql`"fg"."deleted_at" IS NOT NULL`
            : Prisma.sql`"fg"."deleted_at" IS NULL`,
    ];
    if (query.status)
        filters.push(
            Prisma.sql`"fg"."status" = CAST(${query.status} AS "FGStatus")`,
        );
    else if (query.exclude_status)
        filters.push(
            Prisma.sql`"fg"."status" <> CAST(${query.exclude_status} AS "FGStatus")`,
        );
    if (query.gender)
        filters.push(
            Prisma.sql`"fg"."gender" = CAST(${query.gender} AS "GENDER")`,
        );
    if (typeof query.is_others === "boolean")
        filters.push(Prisma.sql`"fg"."is_others" = ${query.is_others}`);
    if (query.category_id)
        filters.push(Prisma.sql`"fg"."category_id" = ${query.category_id}`);
    if (query.size_id)
        filters.push(Prisma.sql`"fg"."size_id" = ${query.size_id}`);
    if (query.category_slug !== undefined)
        filters.push(Prisma.sql`"fg"."category_id" IN (
            SELECT "id" FROM "finish_good_categories" WHERE "slug" = ${query.category_slug}
        )`);
    if (query.size !== undefined)
        filters.push(Prisma.sql`"fg"."size_id" IN (
            SELECT "id" FROM "finish_good_sizes" WHERE "size" = ${query.size}
        )`);
    if (query.unit_id)
        filters.push(Prisma.sql`"fg"."unit_id" = ${query.unit_id}`);
    if (query.search)
        filters.push(Prisma.sql`(
            "fg"."name" ILIKE ${`%${query.search}%`}
            OR "fg"."code" ILIKE ${`%${query.search}%`}
        )`);
    return Prisma.join(filters, " AND ");
};

export const list = async (
    query: QueryFGDTO,
    db: Pick<PrismaClient, "$queryRaw" | "finishGood"> = prisma,
): Promise<PaginatedResponse<ResponseFGDTO, QueryFGDTO>> => {
    const { skip, take } = GetPagination(
        Number(query.page ?? 1),
        Number(query.take ?? 20),
    );
    const where = buildFGWhere(query);

    const [pageIds, total] = await Promise.all([
        db.$queryRaw<FGPageIdRow[]>`
            SELECT "fg"."id"
            FROM "finish_goods" AS "fg"
            LEFT JOIN "finish_good_forecast_params" AS "fp" ON "fp"."fg_id" = "fg"."id" AND "fp"."item_id" IS NULL
            LEFT JOIN "forecast_groups" AS "fg_group" ON "fg_group"."id" = "fp"."forecast_group_id"
            WHERE ${fgFilterSql(query)}
            ORDER BY ${fgGroupedOrderSql(query)}
            LIMIT ${take} OFFSET ${skip}
        `,
        db.finishGood.count({ where }),
    ]);
    const items = await db.finishGood.findMany({
        where: { id: { in: pageIds.map((row) => row.id) } },
        include: FG_INCLUDE,
    });
    const itemById = new Map(items.map((item) => [item.id, item]));
    const orderedItems = pageIds.flatMap((row) => {
        const item = itemById.get(row.id);
        return item ? [item] : [];
    });

    return {
        items: orderedItems.map(mapFGResponse),
        total,
        page: Number(query.page ?? 1),
        take,
        query,
    };
};

export const detail = async (slug: string): Promise<ResponseFGDTO> => {
    const fg = await prisma.finishGood.findFirst({
        where: { slug, deleted_at: null },
        include: FG_INCLUDE,
    });
    if (!fg) throw new NotFoundError("Finish Good tidak ditemukan");
    return mapFGResponse(fg as FGWithRelations);
};

export type FGCreateOutcome = { fg: ResponseFGDTO; pair: PairRmOutcome | null };

export const create = async (data: RequestFGDTO, actorEmail: string): Promise<ResponseFGDTO> =>
    (await createWithOutcome(data, actorEmail, { canReadRm: false })).fg;

/** Creates an FG, and with `paired_rm` also its pair in the same transaction (README PC1, PC2). */
export const createWithOutcome = async (
    data: RequestFGDTO,
    actorEmail: string,
    access: PairRmAccess,
): Promise<FGCreateOutcome> => {
    try {
    const result = await prisma.$transaction(async (tx) => {
            const sizeRec = await getOrCreateSize(tx, Number(data.size));
            // Never feed blank/null through normalizeSlug: String(null) → "null"
            // and String("") → "" would create literal junk master rows. An
            // absent category stays null; an absent unit falls back to PCS.
            const categoryRec = data.category?.trim()
                ? await getOrCreateCategory(tx, data.category)
                : null;
            const unitName = data.unit?.trim() || "PCS";
            const unitRec = await getOrCreateUnit(tx, unitName);
            const slug = await generateUniqueFGSlug(tx, data.name);

            const fg = await tx.finishGood.create({
                data: {
                    code: data.code,
                    slug,
                    name: data.name,
                    gender: (data.gender ?? "UNISEX") as GENDER,
                    status: (data.status ?? "ACTIVE") as FGStatus,
                    size_id: sizeRec.id,
                    category_id: categoryRec?.id ?? null,
                    unit_id: unitRec.id,
                    description: data.description ?? null,
                    is_others: data.is_others ?? false,
                    count_fg_stock_in_rm_planning: data.count_fg_stock_in_rm_planning ?? false,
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

            if (data.forecast_group) await assignForecastGroup(tx, fg.id, data.forecast_group, actorEmail);

            // README PC1, PC2: the new FG row first, then the RM row (P13); P1 holds for a new FG.
            let pair: PairRmOutcome | null = null;
            if (data.paired_rm) {
                await lockPairForFg(tx, fg.id);
                pair = await pairRmInTx(tx, {
                    id: fg.id, code: fg.code, name: fg.name, unit_id: unitRec.id, unit_name: unitName,
                }, data.paired_rm, actorEmail, access);
            }

            const full = await tx.finishGood.findUniqueOrThrow({
                where: { id: fg.id },
                include: FG_INCLUDE,
            });

            return {
                response: mapFGResponse(full as FGWithRelations),
                id: full.id,
                pair,
            };
        // The RM row lock of a pair can wait for a recipe save or a PO approve (FG paired RM security F1).
        }, { maxWait: 5_000, timeout: 15_000 });
        void enqueueFGSheetSync({ action: "upsert", fgId: result.id });
        if (result.pair) void enqueueRMSheetSync({ action: "upsert", rawMaterialId: result.pair.rm_id });
        return { fg: result.response, pair: result.pair };
    } catch (err) {
        if (isPrismaUniqueErrorOn(err, "code"))
            throw new BadRequestError("Kode FG sudah digunakan");
        if (isPrismaUniqueErrorOn(err, "slug"))
            throw new BadRequestError("Slug FG sudah digunakan");
        if (isPrismaUniqueErrorOn(err, "paired_fg_id") || isPrismaUniqueErrorOn(err, "barcode")) return throwPairRmError(err);
        if (isPrismaUniqueError(err))
            throw new BadRequestError("Data FG sudah digunakan");
        return throwPairWriteError(err);
    }
};

type LockedFG = { id: string; status: FGStatus; is_others: boolean; count_fg_stock_in_rm_planning: boolean };

/** Locks one FG row by slug (BR19). The caller then reads the Prodev membership (plan N2: group lock first, FG row second). */
const lockFGRow = async (tx: Prisma.TransactionClient, slug: string, liveOnly = false): Promise<LockedFG | undefined> => {
    const [row] = await tx.$queryRaw<LockedFG[]>(Prisma.sql`
        SELECT id, status, is_others, count_fg_stock_in_rm_planning FROM "finish_goods"
        WHERE slug = ${slug} ${liveOnly ? Prisma.sql`AND deleted_at IS NULL` : Prisma.empty}
        FOR UPDATE
    `);
    return row;
};

type FGUpdateInput = Partial<RequestFGDTO> & { forecast_group_change?: RequestFGGroupingChangeDTO };

/** Old and new paired FG stock setting for the activity log (FG README F3); null when the edit keeps the value. */
export type FGSettingChange = { from: boolean; to: boolean } | null;

export const update = async (slug: string, data: FGUpdateInput, actorEmail: string): Promise<ResponseFGDTO> =>
    (await updateWithSettingChange(slug, data, actorEmail)).fg;

export const updateWithSettingChange = async (
    slug: string,
    data: FGUpdateInput,
    actorEmail: string,
): Promise<{ fg: ResponseFGDTO; countFgStockInRmPlanningChange: FGSettingChange }> => {
    // Code and slug are stable identifiers used by URLs, imports, and sheet sync.
    const {
        size,
        category,
        unit,
        code: _ignored,
        forecast_group: _creationOnlyGroup,
        // Create only (README PC3); the update route omits it, so it never reaches here.
        paired_rm: _createOnlyPair,
        forecast_group_change,
        z_value,
        lead_time,
        distribution_percentage,
        safety_percentage,
        ...fgFields
    } = data;

        const result = await prisma.$transaction(async (tx) => {
        const groupingChange = forecast_group_change !== undefined
            ? await prepareForecastGroupChange(tx, slug, forecast_group_change, actorEmail)
            : undefined;
        // Lock order (plan N2): the group rows above, then the FG row. Both sides of BR19 lock this row.
        const locked = await lockFGRow(tx, slug);
        if (!locked) throw new NotFoundError("Finish Good tidak ditemukan");
        const groupingParam = forecast_group_change !== undefined
            ? await tx.finishGoodForecastParam.findUnique({
                where: { fg_id: locked.id },
                select: { forecast_group_id: true, forecast_role: true },
            })
            : null;
        const changesProdevMember =
            (fgFields.status !== undefined && fgFields.status !== locked.status)
            || (fgFields.is_others !== undefined && fgFields.is_others !== locked.is_others)
            || (forecast_group_change !== undefined && groupingChangesMembership(groupingParam, forecast_group_change));
        if (changesProdevMember) await assertNotOpenProdevMember(tx, locked.id);
        const sizeId =
            size !== undefined
                ? (await getOrCreateSize(tx, Number(size))).id
                : undefined;
        // undefined = field omitted (leave unchanged); blank/null = explicit
        // clear (set the FK to NULL). Never String(null)/String("") into
        // getOrCreate, which would create "null"/"" master rows.
        const categoryId =
            category === undefined
                ? undefined
                : category?.trim()
                    ? (await getOrCreateCategory(tx, category)).id
                    : null;
        const unitId =
            unit === undefined
                ? undefined
                : unit?.trim()
                    ? (await getOrCreateUnit(tx, unit)).id
                    : null;
        // FG README P12, P13: a unit change of a paired FG locks the paired RM after the FG and keeps one unit.
        if (unitId !== undefined) {
            const pair = await lockPairForFg(tx, locked.id);
            if (pair) assertPairConsistent({ fg_unit_id: unitId, rm_unit_id: pair.rm_unit_id, rm_is_others: pair.rm_is_others });
        }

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

        if (groupingChange) await applyForecastGroupChange(tx, groupingChange, actorEmail);

        const full = await tx.finishGood.findUniqueOrThrow({
            where: { id: fg.id },
            include: FG_INCLUDE,
        });

        const settingChange: FGSettingChange =
            full.count_fg_stock_in_rm_planning !== locked.count_fg_stock_in_rm_planning
                ? { from: locked.count_fg_stock_in_rm_planning, to: full.count_fg_stock_in_rm_planning }
                : null;

        return {
            response: mapFGResponse(full as FGWithRelations),
            id: full.id,
            settingChange,
        };
    // The pair locks can wait for a recipe save, Prodev, or a PO approve (FG paired RM security F1).
    }, { maxWait: 5_000, timeout: 15_000 }).catch(throwPairWriteError);
    void enqueueFGSheetSync({ action: "upsert", fgId: result.id });
    return { fg: result.response, countFgStockInRmPlanningChange: result.settingChange };
};

// Both bulk writers take the same row locks as Prodev before checking membership (BR19).
const lockLiveFGsBySlug = (tx: Prisma.TransactionClient, slugs: string[]) =>
    tx.$queryRaw<Array<Pick<FinishGood, "id" | "slug" | "code" | "status" | "is_others">>>(Prisma.sql`
        SELECT id, slug, code, status, is_others FROM "finish_goods"
        WHERE slug IN (${Prisma.join(slugs)}) AND deleted_at IS NULL
        ORDER BY id FOR UPDATE
    `);

export const setForecastEligibility = async (
    slugs: string[],
    isOthers: boolean,
    actorEmail: string,
): Promise<{ affected: number }> => {
    if (slugs.length === 0) return { affected: 0 };
    const { activeIds, count } = await prisma.$transaction(async (tx) => {
        const active = await lockLiveFGsBySlug(tx, slugs);
        const changing = active.filter((fg) => fg.is_others !== isOthers).map((fg) => fg.id);
        if ((await findOpenProdevMemberFgIds(tx, changing)).size > 0) throw prodevOpenFgError();
        const result = await tx.finishGood.updateMany({
            where: { id: { in: active.map((fg) => fg.id) } },
            data: { is_others: isOthers, updated_by: actorEmail },
        });
        return { activeIds: active.map((fg) => fg.id), count: result.count };
    });
    for (const id of activeIds) {
        void enqueueFGSheetSync({ action: "upsert", fgId: id });
    }
    return { affected: count };
};

export const changeBulkStatus = async (
    { slugs, status }: RequestFGBulkStatusDTO,
    actorEmail: string,
): Promise<ResponseFGBulkStatusDTO & { firstChangedSlug: string | null }> => {
    const selectedSlugs = [...new Set(slugs)];

    return prisma.$transaction(async (tx) => {
        const locked = await lockLiveFGsBySlug(tx, selectedSlugs);
        const lockedBySlug = new Map(locked.map((fg) => [fg.slug, fg]));
        const changing = locked.filter((fg) => fg.status !== status);
        const changingIds = changing.map((fg) => fg.id);
        const protectedIds = await findOpenProdevMemberFgIds(tx, changingIds);

        const blocked: FGBulkStatusBlockedDetailsDTO["blocked"] = [];
        for (const slug of selectedSlugs) {
            const fg = lockedBySlug.get(slug);
            if (!fg) {
                blocked.push({ slug, code: null, reason: "UNAVAILABLE" });
            } else if (protectedIds.has(fg.id)) {
                blocked.push({ slug, code: fg.code, reason: "PRODEV_OPEN_MEMBER" });
            }
        }
        if (blocked.length > 0) {
            throw new ConflictError("Status produk terpilih tidak dapat diubah", FG_BULK_STATUS_BLOCKED, { blocked });
        }

        const firstChanged = changing[0];
        if (!firstChanged) return { changed_count: 0, firstChangedSlug: null };

        const { count } = await tx.finishGood.updateMany({
            where: { id: { in: changingIds } },
            data: { status, updated_by: actorEmail },
        });
        return { changed_count: count, firstChangedSlug: firstChanged.slug };
    }, { maxWait: 5_000, timeout: 15_000 });
};

export const changeStatus = async (
    slug: string,
    status: FGStatus,
    actorEmail: string,
): Promise<ResponseFGDTO> => {
    return prisma.$transaction(async (tx) => {
        const locked = await lockFGRow(tx, slug);
        if (!locked) throw new NotFoundError("Finish Good tidak ditemukan");
        if (locked.status !== status) await assertNotOpenProdevMember(tx, locked.id);
        const fg = await tx.finishGood.update({
            where: { id: locked.id },
            data: { status, updated_by: actorEmail },
            include: FG_INCLUDE,
        });
        return mapFGResponse(fg as FGWithRelations);
    });
};

type PairedRmRow = { id: string; slug: string; barcode: string | null; name: string; deleted_at: Date | null };

/** Locks the RM paired to an FG. Lock order FG → RM, the same as recipe save, recipe import, and Prodev (plan N3). */
const lockPairedRm = async (tx: Prisma.TransactionClient, fgId: string, trashedOnly = false): Promise<PairedRmRow | undefined> => {
    const [row] = await tx.$queryRaw<PairedRmRow[]>(Prisma.sql`
        SELECT id, slug, barcode, name, deleted_at FROM "raw_materials"
        WHERE paired_fg_id = ${fgId} ${trashedOnly ? Prisma.sql`AND deleted_at IS NOT NULL` : Prisma.empty}
        FOR UPDATE
    `);
    return row;
};

/** D2: a paired RM that the recipe of another live FG uses stays live, so the FG delete is refused. */
const assertPairedRmNotInUse = async (tx: Prisma.TransactionClient, fgId: string, rm: PairedRmRow): Promise<void> => {
    const users = await tx.$queryRaw<Array<{ code: string; total: number }>>`
        SELECT fg.code, COUNT(*) OVER ()::int AS total
        FROM "fg_recipe_items" ri
        JOIN "finish_goods" fg ON fg.id = ri.fg_id
        WHERE ri.rm_id = ${rm.id} AND ri.fg_id <> ${fgId} AND fg.deleted_at IS NULL
        GROUP BY fg.code
        ORDER BY fg.code COLLATE "C"
        LIMIT ${FG_PAIRED_RM_IN_USE_MAX_CODES}
    `;
    const total = users[0]?.total ?? 0;
    if (total === 0) return;
    const codes = users.map((user) => user.code);
    const more = total > codes.length ? ` (dan ${total - codes.length} lainnya)` : "";
    const details: FGPairedRmInUseDetailsDTO = { rm_slug: rm.slug, fg_codes: codes, total };
    throw new ConflictError(
        `RM pasangan "${rm.name}" dipakai di resep FG lain: ${codes.join(", ")}${more}. Hapus RM dari resep itu dulu.`,
        FG_PAIRED_RM_IN_USE,
        details,
    );
};

/** A deadlock with PO submit or approve (RM → FG lock order) aborts the transaction; nothing was written (plan N3). */
const mapLockConflict = (err: unknown): unknown =>
    isPrismaLockConflictError(err) ? new ConflictError("Data sedang diproses. Coba lagi.") : err;

export type FGSoftDeleteResult = {
    fg_code: string;
    slug: string;
    paired_rm: { id: string; slug: string; barcode: string | null; name: string } | null;
    /** README TD2, TD4: the RM whose pair this delete released; it keeps its `deleted_at`. */
    released_rm: { id: string; slug: string; barcode: string | null; name: string } | null;
    removed_anchor_group_item: RemovedAnchorGroupItem | null;
};

/** README TD1: `trashPairedRm` false keeps the paired RM and releases the pair. The default keeps T1–T3. */
export const softDelete = async (
    slug: string,
    actorEmail: string,
    options: { trashPairedRm?: boolean } = {},
): Promise<FGSoftDeleteResult> => {
    const trashPairedRm = options.trashPairedRm ?? true;
    const result = await prisma.$transaction(async (tx) => {
        const locked = await lockFGRow(tx, slug, true);
        if (!locked) throw new NotFoundError("Finish Good tidak ditemukan atau sudah dihapus");
        await assertNotOpenProdevMember(tx, locked.id);
        // The lock re-checks the RM row, so a parallel RM delete or restore is never read stale (L045).
        const rm = await lockPairedRm(tx, locked.id);
        const liveRm = trashPairedRm && rm && rm.deleted_at === null ? rm : undefined;
        const releasedRm = !trashPairedRm && rm ? rm : undefined;
        if (liveRm) await assertPairedRmNotInUse(tx, locked.id, liveRm);
        const fg = await tx.finishGood.update({
            where: { id: locked.id },
            data: { deleted_at: new Date(), updated_by: actorEmail },
            select: { id: true, code: true, slug: true },
        });
        const removedItem = liveRm
            ? await trashRawMaterial(tx, liveRm.id, actorEmail)
            : releasedRm ? await releaseRawMaterialPair(tx, releasedRm.id, actorEmail) : null;
        return { fg, liveRm, releasedRm, removedItem };
    }, { maxWait: 5_000, timeout: 15_000 }).catch((err: unknown) => { throw mapLockConflict(err); });
    void enqueueFGSheetSync({ action: "delete", fgId: result.fg.id });
    if (result.liveRm) enqueueRawMaterialTrashSync("delete", result.liveRm);
    // A released live RM stays in the sheet; refresh its row. A released RM in trash has no sheet row.
    if (result.releasedRm && result.releasedRm.deleted_at === null) enqueueRawMaterialTrashSync("upsert", result.releasedRm);
    const label = (rm: PairedRmRow) => ({ id: rm.id, slug: rm.slug, barcode: rm.barcode, name: rm.name });
    return {
        fg_code: result.fg.code,
        slug: result.fg.slug,
        paired_rm: result.liveRm ? label(result.liveRm) : null,
        released_rm: result.releasedRm ? label(result.releasedRm) : null,
        removed_anchor_group_item: result.removedItem,
    };
};

export type FGRestoreResult = {
    fg: ResponseFGDTO;
    restored_rm: { id: string; barcode: string | null } | null;
};

export const restore = async (
    slug: string,
    actorEmail: string,
): Promise<FGRestoreResult> => {
    const result = await prisma.$transaction(async (tx) => {
        const [locked] = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM "finish_goods" WHERE slug = ${slug} AND deleted_at IS NOT NULL FOR UPDATE
        `;
        if (!locked) throw new NotFoundError("Finish Good tidak ditemukan atau tidak ada di trash");
        await tx.finishGood.update({
            where: { id: locked.id },
            data: { deleted_at: null, updated_by: actorEmail },
        });
        // D4: the paired RM comes back with its FG, whoever trashed it.
        const rm = await lockPairedRm(tx, locked.id, true);
        if (rm) await restoreRawMaterial(tx, rm.id, actorEmail);
        const fg = await tx.finishGood.findUniqueOrThrow({ where: { id: locked.id }, include: FG_INCLUDE });
        return { fg, rm };
    }, { maxWait: 5_000, timeout: 15_000 }).catch((err: unknown) => { throw mapLockConflict(err); });
    void enqueueFGSheetSync({ action: "upsert", fgId: result.fg.id });
    if (result.rm) enqueueRawMaterialTrashSync("upsert", result.rm);
    return {
        fg: mapFGResponse(result.fg),
        restored_rm: result.rm ? { id: result.rm.id, barcode: result.rm.barcode } : null,
    };
};

/**
 * Permanently delete trashed FG. An FG that owns a FINALIZED forecast is kept
 * in trash: its forecast rows are the frozen record of a finalized period and
 * the schema cascades deletes, so purging the FG would destroy finalized data.
 * Forecast rows are locked first so a concurrent finalize cannot slip in.
 */
export const clean = async (): Promise<ResponseFGCleanDTO> => {
    const { purgedIds, skipped } = await prisma.$transaction(async (tx) => {
        const trashed = await tx.finishGood.findMany({
            where: { deleted_at: { not: null } },
            select: { id: true },
            orderBy: { id: "asc" },
        });
        if (trashed.length === 0) return { purgedIds: [], skipped: 0 };
        const trashedIds = trashed.map((fg) => fg.id);
        await tx.$queryRaw<Array<{ id: number }>>`
            SELECT id FROM "forecasts"
            WHERE fg_id IN (${Prisma.join(trashedIds)}) AND item_id IS NULL
            ORDER BY fg_id, year, month
            FOR UPDATE
        `;
        // BR17 (K5): lock the trashed FG rows before reading their history. Every FG writer holds the FG row
        // lock while it writes a movement, so clean never misses a parallel movement.
        await tx.$queryRaw`
            SELECT id FROM finish_goods WHERE id IN (${Prisma.join(trashedIds)}) ORDER BY id FOR UPDATE
        `;
        const protectedRows = await tx.forecast.findMany({
            where: { fg_id: { in: trashedIds }, item_id: null, status: "FINALIZED" },
            select: { fg_id: true },
            distinct: ["fg_id"],
        });
        const movedRows = await tx.stockMovement.findMany({
            where: { entity_type: "FG", entity_id: { in: trashedIds } },
            select: { entity_id: true },
            distinct: ["entity_id"],
        });
        const protectedIds = new Set([...protectedRows.flatMap((row) => (row.fg_id === null ? [] : [row.fg_id])), ...movedRows.map((row) => row.entity_id)]);
        const deletable = trashedIds.filter((id) => !protectedIds.has(id));
        const purged = deletable.length > 0
            ? await tx.$queryRaw<Array<{ id: string }>>`
                DELETE FROM "finish_goods"
                WHERE id IN (${Prisma.join(deletable)}) AND deleted_at IS NOT NULL
                RETURNING id
            `
            : [];
        return { purgedIds: purged.map((fg) => fg.id), skipped: protectedIds.size };
    });
    for (const fgId of purgedIds) {
        void enqueueFGSheetSync({ action: "delete", fgId });
    }
    return { count: purgedIds.length, skipped_count: skipped };
};

export const EXPORT_MAX_ROWS = 50_000;
const FORECAST_KEYS = new Set(["distribution", "safety", "zValue", "leadTime"]);

type FGExportRow = Record<string, string | number>;

const resolveFGExportRows = async (
    query: QueryFGDTO,
    options: { includeForecast: boolean },
    selectedIds?: readonly string[],
    db: Prisma.TransactionClient = prisma,
    groupedReport = false,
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
    const batches = selectedIds
        ? chunk(selectedIds, 1000)
        : [undefined];
    const scopedWhere = (ids: readonly string[] | undefined): Prisma.FinishGoodWhereInput =>
        ids ? { AND: [where, { slug: { in: [...ids] } }] } : where;
    const totals = await Promise.all(batches.map((ids) => db.finishGood.count({ where: scopedWhere(ids) })));
    const total = totals.reduce((sum, count) => sum + count, 0);
    assertReportSize(total);
    if (selectedIds && total !== selectedIds.length) assertSelectedMembership(selectedIds, []);

    const readItems = async (): Promise<FGWithRelations[]> => {
        if (!groupedReport) {
            const sortKey = FG_SORT_KEYS.has(query.sortBy ?? "") ? query.sortBy! : "updated_at";
            const direction = query.sortOrder === "asc" ? "asc" : "desc";
            return db.finishGood.findMany({ where, include: FG_INCLUDE, orderBy: [{ [sortKey]: direction }, { slug: "asc" }] });
        }
        const orderedSlugs = await db.$queryRaw<Array<{ slug: string }>>(Prisma.sql`
            SELECT "fg"."slug" FROM "finish_goods" AS "fg"
            LEFT JOIN "finish_good_forecast_params" AS "fp" ON "fp"."fg_id" = "fg"."id" AND "fp"."item_id" IS NULL
            LEFT JOIN "forecast_groups" AS "fg_group" ON "fg_group"."id" = "fp"."forecast_group_id"
            WHERE ${fgFilterSql(query)}
            ${selectedIds ? Prisma.sql`AND "fg"."slug" = ANY(${[...selectedIds]}::text[])` : Prisma.empty}
            ORDER BY ${fgGroupedOrderSql(query)}
        `);
        const ids = orderedSlugs.map((row) => row.slug);
        const fetchBatches = chunk(ids, 1000);
        const fetched = (await Promise.all(fetchBatches.map((slugs) => db.finishGood.findMany({ where: { AND: [where, { slug: { in: slugs } }] }, include: FG_INCLUDE })))).flat();
        if (selectedIds) assertSelectedMembership(selectedIds, fetched.map((row) => row.slug));
        const bySlug = new Map(fetched.map((row) => [row.slug, row]));
        return orderedSlugs.map(({ slug }) => {
            const row = bySlug.get(slug);
            if (!row) throw new BadRequestError("Data laporan berubah. Refresh dan coba lagi.");
            return row;
        });
    };
    const items = await readItems();

    const rows = items.map((fg): FGExportRow => ({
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

export const reportRows = async (request: RequestFGReportDTO, options: { includeForecast: boolean }): Promise<ResponseFGReportDTO> => prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    const query = { ...request.query, ...(request.columns ? { visibleColumns: request.columns.join(",") } : {}) };
    const { allowedKeys, rows } = await resolveFGExportRows(query, options, request.scope === "SELECTED" ? request.selected_ids : undefined, tx, true);
    if (allowedKeys.length === 0) throw new BadRequestError("Tidak ada kolom laporan yang diizinkan.");
    return { title: "Finish Goods", columns: allowedKeys.map((key) => ({ key, label: EXPORT_ALL_HEADERS[key as keyof typeof EXPORT_ALL_HEADERS] })), rows: rows.map((row) => Object.fromEntries(allowedKeys.map((key) => [key, row[key] ?? null]))), total: rows.length };
}, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 10_000, timeout: 120_000 });

export const reportCsv = async (request: RequestFGReportDTO, options: { includeForecast: boolean }): Promise<Buffer> => {
    const report = await reportRows(request, options);
    const escape = (value: string | number | boolean | null): string => {
        const text = value === null ? "" : String(value);
        const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
        return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
    };
    const lines = [report.columns.map((column) => escape(column.label)).join(","), ...report.rows.map((row) => report.columns.map((column) => escape(row[column.key] ?? null)).join(","))];
    return Buffer.from(`\uFEFF${lines.join("\r\n")}\r\n`, "utf8");
};
