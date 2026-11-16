import type { RequestFGReportDTO, ResponseFGReportDTO } from "./fg.schema.js";
import { assertReportSize, assertSelectedMembership } from "../../../../lib/table-report.js";
import type { RequestFGGroupingChangeDTO } from "@erp/shared/inventory/fg/grouping/grouping.schema";
import { assignForecastGroup, prepareForecastGroupChange, applyForecastGroupChange, groupingChangesMembership } from "../shared/fg-group.shared.js";
import { assertNotOpenProdevMember, findOpenProdevMemberFgIds, prodevOpenFgError } from "../shared/prodev-member.shared.js";
import { Prisma } from "@prisma/client";
import type { GENDER, ItemStatus, PrismaClient } from "@prisma/client";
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
    isPrismaForeignKeyError,
    isPrismaLockConflictError,
} from "../../../../lib/prisma-errors.js";
import { BadRequestError, ConflictError } from "../../../../lib/errors.js";
import { logger } from "../../../../lib/logger.js";
import { lockItems, type LockedItem } from "../../../../lib/item-lock.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import { FG_BULK_STATUS_BLOCKED } from "./fg.schema.js";
import type {
    RequestFGDTO,
    ResponseFGDTO,
    QueryFGDTO,
    ResponseFGExportRowsDTO,
    ResponseFGCleanDTO,
    FGBulkStatusBlockedDetailsDTO,
    RequestFGBulkStatusDTO,
    ResponseFGBulkStatusDTO,
} from "./fg.schema.js";
import { generateUniqueFGSlug } from "../../../../lib/fg-slug.js";
import {
    assertFragranceSharedWrite,
    assertRoleKeys,
    hasRoleKeys,
    itemNotFound,
    itemRoles,
    itemSkuLocked,
    itemSkuTaken,
    type ItemActor,
    type ItemRoleFlags,
} from "../shared/item-access.shared.js";
import { resolveItemId, resolveItemIds } from "../shared/item-resolve.shared.js";
import { enqueueItemSheetSync, NO_ROLE } from "../shared/item-sheet.shared.js";
import { writeCatalogTombstones } from "../shared/item-tombstone.shared.js";
import { removeAnchorGroupItem, type RemovedAnchorGroupItem } from "../shared/rm-trash.shared.js";
import { workbookToCsvBuffer } from "../../../../lib/csv.js";
import ExcelJS from "exceljs";
import {
    EXPORT_ALL_HEADERS,
    EXPORT_COLUMN_KEYS,
} from "./import/import.schema.js";

/*
 * FG menu on the item master (docs/modules/inventory/item-master, plan T3): the FG menu reads and writes
 * items with an active FG role (`finish_good_details.removed_at IS NULL`). Writers resolve the slug
 * (canonical first, then the FG legacy slug, IM21), lock the item (IM4, lib/item-lock.ts), then read the
 * roles and check the keys of every active role (IM5), the fragrance guard (IM19), and Prodev (IM12).
 * No writer touches the frozen old tables (IM16).
 */

const FG_SORT_KEYS = new Set(["updated_at", "created_at", "name", "sku"]);
const NOT_FOUND = "Finish Good tidak ditemukan";

export const FG_INCLUDE = {
    category: true,
    unit: true,
    fg_detail: { include: { size: true, forecast_param: { include: { forecast_group: true } } } },
    rm_detail: { select: { removed_at: true } },
} satisfies Prisma.ItemInclude;

export type FGWithRelations = Prisma.ItemGetPayload<{
    include: typeof FG_INCLUDE;
}>;

const roleFlagsOf = (item: FGWithRelations): ItemRoleFlags => ({
    fg_role: item.fg_detail !== null && item.fg_detail.removed_at === null,
    rm_role: item.rm_detail !== null && item.rm_detail.removed_at === null,
});

// IM19: the FG view exposes no RM-only field (no supplier, price, or minimum stock).
export const mapFGResponse = (item: FGWithRelations): ResponseFGDTO => {
    const param = item.fg_detail?.forecast_param ?? null;
    return {
        sku: item.sku,
        slug: item.slug,
        name: item.name,
        forecast_group: param?.forecast_group
            ? { id: param.forecast_group.id, name: param.forecast_group.name, role: param.forecast_role }
            : null,
        gender: item.fg_detail?.gender ?? "UNISEX",
        status: item.status,
        size: item.fg_detail?.size?.size ?? null,
        category: item.category?.name ?? null,
        unit: item.unit?.name ?? null,
        description: item.fg_detail?.description ?? null,
        is_others: item.is_others,
        updated_by: item.updated_by ?? null,
        created_at: item.created_at,
        updated_at: item.updated_at,
        deleted_at: item.deleted_at,
        forecast_param: param
            ? {
                  z_value: param.z_value?.toNumber() ?? 1.65,
                  lead_time: param.lead_time ?? 30,
                  distribution_percentage: param.distribution_percentage.toNumber(),
                  safety_percentage: param.safety_percentage.toNumber(),
              }
            : null,
        roles: itemRoles(roleFlagsOf(item)),
    };
};

/** A live FG item: in the FG menu and not in Trash. */
const isLiveFG = (item: LockedItem | undefined): item is LockedItem =>
    item !== undefined && item.deleted_at === null && item.fg_role;

const buildFGWhere = (query: QueryFGDTO): Prisma.ItemWhereInput => ({
    deleted_at: query.trash ? { not: null } : null,
    fg_detail: {
        is: {
            removed_at: null,
            ...(query.gender && { gender: query.gender as GENDER }),
            ...(query.size_id && { size_id: query.size_id }),
            ...(query.size !== undefined && { size: { is: { size: query.size } } }),
        },
    },
    ...(query.status && { status: query.status as ItemStatus }),
    ...(!query.status && query.exclude_status && { status: { not: query.exclude_status as ItemStatus } }),
    ...(typeof query.is_others === "boolean" && { is_others: query.is_others }),
    ...(query.category_id && { category_id: query.category_id }),
    ...(query.category_slug !== undefined && { category: { is: { slug: query.category_slug } } }),
    ...(query.unit_id && { unit_id: query.unit_id }),
    ...(query.search && {
        OR: [
            { name: { contains: String(query.search), mode: "insensitive" } },
            { sku: { contains: String(query.search), mode: "insensitive" } },
        ],
    }),
});

const fgInnerSortSql = (query: QueryFGDTO): Prisma.Sql => {
    switch (query.sortBy) {
        case "sku":
            return Prisma.sql`"i"."sku"`;
        case "name":
            return Prisma.sql`"i"."name"`;
        case "created_at":
            return Prisma.sql`"i"."created_at"`;
        case "updated_at":
        default:
            return Prisma.sql`"i"."updated_at"`;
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
        "i"."slug" ASC
    `;
};

const fgFilterSql = (query: QueryFGDTO): Prisma.Sql => {
    const filters: Prisma.Sql[] = [
        query.trash
            ? Prisma.sql`"i"."deleted_at" IS NOT NULL`
            : Prisma.sql`"i"."deleted_at" IS NULL`,
    ];
    if (query.status)
        filters.push(Prisma.sql`"i"."status" = CAST(${query.status} AS "ItemStatus")`);
    else if (query.exclude_status)
        filters.push(Prisma.sql`"i"."status" <> CAST(${query.exclude_status} AS "ItemStatus")`);
    if (query.gender)
        filters.push(Prisma.sql`"d"."gender" = CAST(${query.gender} AS "GENDER")`);
    if (typeof query.is_others === "boolean")
        filters.push(Prisma.sql`"i"."is_others" = ${query.is_others}`);
    if (query.category_id)
        filters.push(Prisma.sql`"i"."category_id" = ${query.category_id}`);
    if (query.size_id)
        filters.push(Prisma.sql`"d"."size_id" = ${query.size_id}`);
    if (query.category_slug !== undefined)
        filters.push(Prisma.sql`"i"."category_id" IN (
            SELECT "id" FROM "item_categories" WHERE "slug" = ${query.category_slug}
        )`);
    if (query.size !== undefined)
        filters.push(Prisma.sql`"d"."size_id" IN (
            SELECT "id" FROM "finish_good_sizes" WHERE "size" = ${query.size}
        )`);
    if (query.unit_id)
        filters.push(Prisma.sql`"i"."unit_id" = ${query.unit_id}`);
    if (query.search)
        filters.push(Prisma.sql`(
            "i"."name" ILIKE ${`%${query.search}%`}
            OR "i"."sku" ILIKE ${`%${query.search}%`}
        )`);
    return Prisma.join(filters, " AND ");
};

// The FG view: items joined to their active FG role row, with the grouping columns of the list order.
const FG_FROM_SQL = Prisma.sql`
    FROM "items" AS "i"
    JOIN "finish_good_details" AS "d" ON "d"."item_id" = "i"."id" AND "d"."removed_at" IS NULL
    LEFT JOIN "finish_good_forecast_params" AS "fp" ON "fp"."fg_id" = "i"."id"
    LEFT JOIN "forecast_groups" AS "fg_group" ON "fg_group"."id" = "fp"."forecast_group_id"
`;

/** Reads the page rows in one batch (D09) and keeps the order of `ids`. */
const readOrdered = async (db: Pick<PrismaClient, "item">, ids: string[]): Promise<FGWithRelations[]> => {
    if (ids.length === 0) return [];
    const rows = await db.item.findMany({ where: { id: { in: ids } }, include: FG_INCLUDE });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return ids.flatMap((id) => {
        const row = byId.get(id);
        return row ? [row] : [];
    });
};

export const list = async (
    query: QueryFGDTO,
    db: Pick<PrismaClient, "$queryRaw" | "item"> = prisma,
): Promise<PaginatedResponse<ResponseFGDTO, QueryFGDTO>> => {
    const { skip, take } = GetPagination(
        Number(query.page ?? 1),
        Number(query.take ?? 20),
    );

    const [pageIds, [countRow]] = await Promise.all([
        db.$queryRaw<Array<{ id: string }>>`
            SELECT "i"."id" ${FG_FROM_SQL}
            WHERE ${fgFilterSql(query)}
            ORDER BY ${fgGroupedOrderSql(query)}
            LIMIT ${take} OFFSET ${skip}
        `,
        db.$queryRaw<Array<{ total: number }>>`
            SELECT COUNT(*)::int AS "total" ${FG_FROM_SQL}
            WHERE ${fgFilterSql(query)}
        `,
    ]);
    const items = await readOrdered(db, pageIds.map((row) => row.id));

    return {
        items: items.map(mapFGResponse),
        total: countRow?.total ?? 0,
        page: Number(query.page ?? 1),
        take,
        query,
    };
};

export const detail = async (slug: string): Promise<ResponseFGDTO> => {
    const id = await resolveItemId(prisma, slug, "FG");
    const item = id
        ? await prisma.item.findFirst({
              where: { id, deleted_at: null, fg_detail: { is: { removed_at: null } } },
              include: FG_INCLUDE,
          })
        : null;
    if (!item) throw itemNotFound(NOT_FOUND);
    return mapFGResponse(item);
};

const isSkuConflict = (err: unknown): boolean => isPrismaUniqueErrorOn(err, "sku");

/** Creates an item with the FG role (create form). The SKU is reserved in the registry in the same transaction (IM1). */
export const create = async (data: RequestFGDTO, actor: ItemActor): Promise<ResponseFGDTO> => {
    const id = crypto.randomUUID();
    try {
        const result = await prisma.$transaction(async (tx) => {
            // IM1, AB2: the registry PK serializes two creates of one SKU; the second waits and gets P2002.
            await tx.itemSkuRegistry.create({ data: { sku: data.sku, item_id: id } });
            const sizeRec = await getOrCreateSize(tx, Number(data.size));
            // Never feed blank/null through normalizeSlug: an absent category stays null; an absent unit falls back to PCS.
            const categoryRec = data.category?.trim()
                ? await getOrCreateCategory(tx, data.category)
                : null;
            const unitRec = await getOrCreateUnit(tx, data.unit?.trim() || "PCS");
            const slug = await generateUniqueFGSlug(tx, data.name);

            await tx.item.create({
                data: {
                    id,
                    sku: data.sku,
                    slug,
                    name: data.name,
                    status: data.status ?? "ACTIVE",
                    category_id: categoryRec?.id ?? null,
                    unit_id: unitRec.id,
                    is_others: data.is_others ?? false,
                    updated_by: actor.email,
                },
            });
            await tx.finishGoodDetail.create({
                data: {
                    item_id: id,
                    gender: data.gender ?? "UNISEX",
                    size_id: sizeRec.id,
                    description: data.description ?? null,
                },
            });
            await tx.finishGoodForecastParam.create({
                data: {
                    fg_id: id,
                    z_value: data.z_value != null ? Number(data.z_value) : null,
                    lead_time: data.lead_time != null ? Number(data.lead_time) : null,
                    distribution_percentage: data.distribution_percentage != null ? Number(data.distribution_percentage) : 0,
                    safety_percentage: data.safety_percentage != null ? Number(data.safety_percentage) : 0,
                },
            });

            if (data.forecast_group) await assignForecastGroup(tx, id, data.forecast_group, actor.email);

            return tx.item.findUniqueOrThrow({ where: { id }, include: FG_INCLUDE });
        }, { maxWait: 5_000, timeout: 15_000 });
        enqueueItemSheetSync(result, NO_ROLE, roleFlagsOf(result));
        return mapFGResponse(result);
    } catch (err) {
        if (isSkuConflict(err)) throw itemSkuTaken();
        if (isPrismaUniqueErrorOn(err, "slug")) throw new BadRequestError("Slug FG sudah digunakan");
        if (isPrismaUniqueError(err)) throw new BadRequestError("Data FG sudah digunakan");
        throw err;
    }
};

/** A deadlock or a lock timeout aborts the transaction; nothing was written. */
const mapLockConflict = (err: unknown): unknown =>
    isPrismaLockConflictError(err) ? new ConflictError("Data sedang diproses. Coba lagi.") : err;

/** Resolves the slug in the FG menu and locks the item (IM4). Returns the locked item or throws 404. */
const lockFGBySlug = async (
    tx: Prisma.TransactionClient,
    slug: string,
    want: "live" | "trashed",
    message = NOT_FOUND,
): Promise<LockedItem> => {
    const id = await resolveItemId(tx, slug, "FG");
    const item = id ? (await lockItems(tx, [id])).get(id) : undefined;
    const ok = item !== undefined && item.fg_role && (want === "live" ? item.deleted_at === null : item.deleted_at !== null);
    if (!ok) throw itemNotFound(message);
    return item;
};

type FGUpdateInput = Partial<RequestFGDTO> & { forecast_group_change?: RequestFGGroupingChangeDTO };

export const update = async (slug: string, data: FGUpdateInput, actor: ItemActor): Promise<ResponseFGDTO> => {
    const {
        sku,
        size,
        category,
        unit,
        name,
        status,
        is_others,
        gender,
        description,
        // Create only; the update route omits it, so it never reaches here.
        forecast_group: _creationOnlyGroup,
        forecast_group_change,
        z_value,
        lead_time,
        distribution_percentage,
        safety_percentage,
    } = data;

    const result = await prisma.$transaction(async (tx) => {
        const resolvedId = await resolveItemId(tx, slug, "FG");
        if (!resolvedId) throw itemNotFound(NOT_FOUND);
        // Lock order: the group rows (domain locks, level 1), then the item row (level 3, IM4).
        const groupingChange = forecast_group_change !== undefined
            ? await prepareForecastGroupChange(tx, resolvedId, forecast_group_change, actor.email)
            : undefined;
        const locked = (await lockItems(tx, [resolvedId])).get(resolvedId);
        if (!isLiveFG(locked)) throw itemNotFound(NOT_FOUND);
        const current = await tx.item.findUniqueOrThrow({
            where: { id: locked.id },
            select: { sku: true, name: true, category_id: true, unit_id: true },
        });
        // IM1a: an item with an FG role row keeps its SKU; resending the same SKU is no change.
        if (sku !== undefined && sku !== current.sku) throw itemSkuLocked();

        const sizeId = size !== undefined ? (await getOrCreateSize(tx, Number(size))).id : undefined;
        // undefined = field omitted (unchanged); blank/null = explicit clear (FK to NULL).
        const categoryId = category === undefined
            ? undefined
            : category?.trim() ? (await getOrCreateCategory(tx, category)).id : null;
        const unitId = unit === undefined
            ? undefined
            : unit?.trim() ? (await getOrCreateUnit(tx, unit)).id : null;

        // api.md "Permission matrix": a shared field or the status needs the write key of every active role (IM5),
        // and fragrance access when the item has a fragrance supplier link (IM19). FG role fields need fg:write only.
        const sharedChange =
            (name !== undefined && name !== current.name)
            || (categoryId !== undefined && categoryId !== current.category_id)
            || (unitId !== undefined && unitId !== current.unit_id)
            || (is_others !== undefined && is_others !== locked.is_others);
        const statusChange = status !== undefined && status !== locked.status;
        if (sharedChange || statusChange) {
            assertRoleKeys(locked, actor, "write");
            await assertFragranceSharedWrite(tx, [locked.id], actor);
        }

        const groupingParam = forecast_group_change !== undefined
            ? await tx.finishGoodForecastParam.findUnique({
                where: { fg_id: locked.id },
                select: { forecast_group_id: true, forecast_role: true },
            })
            : null;
        const changesProdevMember =
            statusChange
            || (is_others !== undefined && is_others !== locked.is_others)
            || (forecast_group_change !== undefined && groupingChangesMembership(groupingParam, forecast_group_change));
        if (changesProdevMember) await assertNotOpenProdevMember(tx, locked.id);

        await tx.item.update({
            where: { id: locked.id },
            data: {
                name,
                status,
                is_others,
                category_id: categoryId,
                unit_id: unitId,
                updated_by: actor.email,
            },
        });
        if (gender !== undefined || description !== undefined || sizeId !== undefined) {
            await tx.finishGoodDetail.update({
                where: { item_id: locked.id },
                data: { gender, description, size_id: sizeId },
            });
        }

        const hasForecastUpdate = [z_value, lead_time, distribution_percentage, safety_percentage].some((v) => v !== undefined);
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
                where: { fg_id: locked.id },
                update: {
                    z_value: parsedZValue,
                    lead_time: parsedLeadTime,
                    distribution_percentage: parsedDist,
                    safety_percentage: parsedSafety,
                },
                create: {
                    fg_id: locked.id,
                    z_value: parsedZValue ?? null,
                    lead_time: parsedLeadTime ?? null,
                    distribution_percentage: parsedDist ?? 0,
                    safety_percentage: parsedSafety ?? 0,
                },
            });
        }

        if (groupingChange) await applyForecastGroupChange(tx, groupingChange, actor.email);

        return { full: await tx.item.findUniqueOrThrow({ where: { id: locked.id }, include: FG_INCLUDE }), before: locked };
    }, { maxWait: 5_000, timeout: 15_000 }).catch((err: unknown) => { throw mapLockConflict(err); });
    enqueueItemSheetSync(result.full, result.before, roleFlagsOf(result.full));
    return mapFGResponse(result.full);
};

type LockedFGSet = { bySlug: Map<string, LockedItem>; slugs: Map<string, { slug: string; sku: string }> };

/** Resolves and locks the items of a bulk action in one statement (IM4, D14). Missing or non-live slugs stay absent. */
const lockLiveFGsBySlug = async (tx: Prisma.TransactionClient, slugs: string[]): Promise<LockedFGSet> => {
    const ids = await resolveItemIds(tx, slugs, "FG");
    const locked = await lockItems(tx, [...ids.values()]);
    const bySlug = new Map<string, LockedItem>();
    for (const slug of slugs) {
        const id = ids.get(slug);
        const item = id ? locked.get(id) : undefined;
        if (isLiveFG(item)) bySlug.set(slug, item);
    }
    const labels = await tx.item.findMany({
        where: { id: { in: [...new Set([...bySlug.values()].map((item) => item.id))] } },
        select: { id: true, slug: true, sku: true },
    });
    return { bySlug, slugs: new Map(labels.map((row) => [row.id, { slug: row.slug, sku: row.sku }])) };
};

const uniqueItems = (items: Iterable<LockedItem>): LockedItem[] => [...new Map([...items].map((item) => [item.id, item])).values()];

export const setForecastEligibility = async (
    slugs: string[],
    isOthers: boolean,
    actor: ItemActor,
): Promise<{ affected: number }> => {
    if (slugs.length === 0) return { affected: 0 };
    const { changing, count, labels } = await prisma.$transaction(async (tx) => {
        const { bySlug, slugs: labelsById } = await lockLiveFGsBySlug(tx, slugs);
        const live = uniqueItems(bySlug.values());
        const changing = live.filter((item) => item.is_others !== isOthers);
        if (changing.length === 0) return { changing, count: 0, labels: labelsById };
        // is_others is a shared field: keys of every active role (IM5), fragrance (IM19), Prodev (IM12).
        for (const item of changing) assertRoleKeys(item, actor, "write");
        await assertFragranceSharedWrite(tx, changing.map((item) => item.id), actor);
        if ((await findOpenProdevMemberFgIds(tx, changing.map((item) => item.id))).size > 0) throw prodevOpenFgError();
        const result = await tx.item.updateMany({
            where: { id: { in: changing.map((item) => item.id) } },
            data: { is_others: isOthers, updated_by: actor.email },
        });
        return { changing, count: result.count, labels: labelsById };
    }, { maxWait: 5_000, timeout: 15_000 }).catch((err: unknown) => { throw mapLockConflict(err); });
    for (const item of changing) enqueueItemSheetSync({ id: item.id, slug: labels.get(item.id)?.slug ?? "" }, item, item);
    return { affected: count };
};

export const changeBulkStatus = async (
    { slugs, status }: RequestFGBulkStatusDTO,
    actor: ItemActor,
): Promise<ResponseFGBulkStatusDTO & { firstChangedSlug: string | null }> => {
    const selectedSlugs = [...new Set(slugs)];

    const result = await prisma.$transaction(async (tx) => {
        const { bySlug, slugs: labels } = await lockLiveFGsBySlug(tx, selectedSlugs);
        const changing = uniqueItems([...bySlug.values()].filter((item) => item.status !== status));
        const protectedIds = await findOpenProdevMemberFgIds(tx, changing.map((item) => item.id));

        const blocked: FGBulkStatusBlockedDetailsDTO["blocked"] = [];
        for (const slug of selectedSlugs) {
            const item = bySlug.get(slug);
            if (!item) blocked.push({ slug, sku: null, reason: "UNAVAILABLE" });
            else if (protectedIds.has(item.id)) blocked.push({ slug, sku: labels.get(item.id)?.sku ?? "", reason: "PRODEV_OPEN_MEMBER" });
        }
        if (blocked.length > 0) {
            throw new ConflictError("Status produk terpilih tidak dapat diubah", FG_BULK_STATUS_BLOCKED, { blocked });
        }

        const firstChanged = changing[0];
        if (!firstChanged) return { changed_count: 0, firstChangedSlug: null, changed: [], labels };
        // IM5: the status of a dual-role item needs inventory:rm:write too; IM19 fragrance guard.
        for (const item of changing) assertRoleKeys(item, actor, "write");
        await assertFragranceSharedWrite(tx, changing.map((item) => item.id), actor);

        const { count } = await tx.item.updateMany({
            where: { id: { in: changing.map((item) => item.id) } },
            data: { status, updated_by: actor.email },
        });
        return { changed_count: count, firstChangedSlug: labels.get(firstChanged.id)?.slug ?? null, changed: changing, labels };
    }, { maxWait: 5_000, timeout: 15_000 }).catch((err: unknown) => { throw mapLockConflict(err); });
    for (const item of result.changed) enqueueItemSheetSync({ id: item.id, slug: result.labels.get(item.id)?.slug ?? "" }, item, item);
    return { changed_count: result.changed_count, firstChangedSlug: result.firstChangedSlug };
};

export const changeStatus = async (
    slug: string,
    status: ItemStatus,
    actor: ItemActor,
): Promise<ResponseFGDTO> => {
    const result = await prisma.$transaction(async (tx) => {
        const locked = await lockFGBySlug(tx, slug, "live");
        if (locked.status !== status) {
            assertRoleKeys(locked, actor, "write");
            await assertFragranceSharedWrite(tx, [locked.id], actor);
            await assertNotOpenProdevMember(tx, locked.id);
        }
        const full = await tx.item.update({
            where: { id: locked.id },
            data: { status, updated_by: actor.email },
            include: FG_INCLUDE,
        });
        return { full, before: locked };
    }, { maxWait: 5_000, timeout: 15_000 }).catch((err: unknown) => { throw mapLockConflict(err); });
    enqueueItemSheetSync(result.full, result.before, roleFlagsOf(result.full));
    return mapFGResponse(result.full);
};

export type FGSoftDeleteResult = {
    sku: string;
    slug: string;
    removed_anchor_group_item: RemovedAnchorGroupItem | null;
};

/** Trash moves the item out of every menu (IM5): it needs the delete key of every active role. */
export const softDelete = async (slug: string, actor: ItemActor): Promise<FGSoftDeleteResult> => {
    const result = await prisma.$transaction(async (tx) => {
        const locked = await lockFGBySlug(tx, slug, "live", "Finish Good tidak ditemukan atau sudah dihapus");
        assertRoleKeys(locked, actor, "delete");
        await assertNotOpenProdevMember(tx, locked.id);
        const item = await tx.item.update({
            where: { id: locked.id },
            data: { deleted_at: new Date(), updated_by: actor.email },
            select: { id: true, sku: true, slug: true },
        });
        // Anchor group BR18: an item with the RM role leaves its group when it goes to Trash, as an RM delete does.
        const removed = locked.rm_role ? await removeAnchorGroupItem(tx, locked.id) : null;
        return { item, before: locked, removed };
    }, { maxWait: 5_000, timeout: 15_000 }).catch((err: unknown) => { throw mapLockConflict(err); });
    enqueueItemSheetSync(result.item, result.before, NO_ROLE);
    return { sku: result.item.sku, slug: result.item.slug, removed_anchor_group_item: result.removed };
};

/** Restore needs the delete key of every active role, as Trash (IM5; the route key is inventory:fg:delete). */
export const restore = async (slug: string, actor: ItemActor): Promise<ResponseFGDTO> => {
    const result = await prisma.$transaction(async (tx) => {
        const locked = await lockFGBySlug(tx, slug, "trashed", "Finish Good tidak ditemukan atau tidak ada di trash");
        assertRoleKeys(locked, actor, "delete");
        const full = await tx.item.update({
            where: { id: locked.id },
            data: { deleted_at: null, updated_by: actor.email },
            include: FG_INCLUDE,
        });
        return full;
    }, { maxWait: 5_000, timeout: 15_000 }).catch((err: unknown) => { throw mapLockConflict(err); });
    enqueueItemSheetSync(result, NO_ROLE, roleFlagsOf(result));
    return mapFGResponse(result);
};

/**
 * Clean Trash (data.md "Delete strategy"): deletes each trashed FG item that has no Restrict reference
 * (movements, balances, forecasts, recipes, PO lines, supplier prices, Prodev, QC). Per item, under a
 * savepoint: the catalog tombstone (IM22), the role rows (their configuration children cascade), then the
 * item (legacy refs cascade). The SKU stays in `item_sku_registry` (IM1). A referenced item, or an item
 * whose other role key the actor lacks (IM5), stays in Trash and counts in `skipped_count`.
 */
export const clean = async (actor: ItemActor): Promise<ResponseFGCleanDTO> => {
    const trashed = await prisma.$queryRaw<Array<{ id: string; slug: string }>>`
        SELECT "i"."id", "i"."slug" FROM "items" AS "i"
        JOIN "finish_good_details" AS "d" ON "d"."item_id" = "i"."id" AND "d"."removed_at" IS NULL
        WHERE "i"."deleted_at" IS NOT NULL
        ORDER BY "i"."id"
    `;
    const purged: Array<{ id: string; slug: string; before: LockedItem }> = [];
    let skipped = 0;
    // One bounded transaction per item (data.md "Delete strategy"): a failure rolls back that item only.
    for (const { id, slug } of trashed) {
        try {
            const outcome = await prisma.$transaction(async (tx) => {
                // Forecast rows first, so a parallel finalize cannot slip in; then the item (IM4). Every stock writer
                // holds the item lock while it writes a movement, so clean never misses a parallel movement (BR17).
                await tx.$queryRaw`SELECT id FROM "forecasts" WHERE fg_id = ${id} ORDER BY year, month FOR UPDATE`;
                const item = (await lockItems(tx, [id])).get(id);
                // Restored or role removed while clean waited for the lock: not in this Trash any more.
                if (!item || item.deleted_at === null || !item.fg_role) return { kind: "gone" } as const;
                if (!hasRoleKeys(item, actor, "delete")) return { kind: "skipped" } as const;
                await writeCatalogTombstones(tx, [id]);
                await tx.finishGoodDetail.deleteMany({ where: { item_id: id } });
                await tx.rawMaterialDetail.deleteMany({ where: { item_id: id } });
                await tx.item.delete({ where: { id } });
                return { kind: "purged", before: item } as const;
            }, { maxWait: 10_000, timeout: 15_000 });
            if (outcome.kind === "purged") purged.push({ id, slug, before: outcome.before });
            else if (outcome.kind === "skipped") skipped += 1;
        } catch (err) {
            // A Restrict reference keeps the item in Trash; any other failure is logged and skipped, never rethrown,
            // so the items already purged stay purged.
            if (!isPrismaForeignKeyError(err)) logger.error("fg clean: item skipped after a failure", { item_id: id, error: err instanceof Error ? err.message : String(err) });
            skipped += 1;
        }
    }
    for (const item of purged) enqueueItemSheetSync(item, item.before, NO_ROLE);
    return { count: purged.length, skipped_count: skipped };
};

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
        ? Array.from({ length: Math.ceil(selectedIds.length / 1000) }, (_, i) => selectedIds.slice(i * 1000, (i + 1) * 1000))
        : [undefined];
    const scopedWhere = (slugs: readonly string[] | undefined): Prisma.ItemWhereInput =>
        slugs ? { AND: [where, { slug: { in: [...slugs] } }] } : where;
    const totals = await Promise.all(batches.map((slugs) => db.item.count({ where: scopedWhere(slugs) })));
    const total = totals.reduce((sum, count) => sum + count, 0);
    assertReportSize(total);
    if (selectedIds && total !== selectedIds.length) assertSelectedMembership(selectedIds, []);

    const readItems = async (): Promise<FGWithRelations[]> => {
        if (!groupedReport) {
            const sortKey = FG_SORT_KEYS.has(query.sortBy ?? "") ? query.sortBy! : "updated_at";
            const direction = query.sortOrder === "asc" ? "asc" : "desc";
            return db.item.findMany({ where, include: FG_INCLUDE, orderBy: [{ [sortKey]: direction }, { slug: "asc" }] });
        }
        const ordered = await db.$queryRaw<Array<{ id: string; slug: string }>>(Prisma.sql`
            SELECT "i"."id", "i"."slug" ${FG_FROM_SQL}
            WHERE ${fgFilterSql(query)}
            ${selectedIds ? Prisma.sql`AND "i"."slug" = ANY(${[...selectedIds]}::text[])` : Prisma.empty}
            ORDER BY ${fgGroupedOrderSql(query)}
        `);
        const ids = ordered.map((row) => row.id);
        const fetchBatches = Array.from({ length: Math.ceil(ids.length / 1000) }, (_, i) => ids.slice(i * 1000, (i + 1) * 1000));
        // L132: one array parameter per batch of 1,000 ids.
        const fetched = (await Promise.all(fetchBatches.map((batch) => db.item.findMany({ where: { id: { in: batch } }, include: FG_INCLUDE })))).flat();
        if (selectedIds) assertSelectedMembership(selectedIds, fetched.map((row) => row.slug));
        const byId = new Map(fetched.map((row) => [row.id, row]));
        return ordered.map(({ id }) => {
            const row = byId.get(id);
            if (!row) throw new BadRequestError("Data laporan berubah. Refresh dan coba lagi.");
            return row;
        });
    };
    const items = await readItems();

    const rows = items.map((item): FGExportRow => {
        const param = item.fg_detail?.forecast_param ?? null;
        return {
            slug: item.slug,
            sku: item.sku,
            name: item.name,
            category: item.category?.name ?? "",
            gender: item.fg_detail?.gender ?? "",
            size: item.fg_detail?.size?.size ?? "",
            uom: item.unit?.name ?? "",
            distribution: param?.distribution_percentage?.toNumber() ?? 0,
            safety: param?.safety_percentage?.toNumber() ?? 0,
            others: item.is_others ? "TRUE" : "FALSE",
            zValue: param?.z_value?.toNumber() ?? "",
            leadTime: param?.lead_time ?? "",
            status: item.status,
            updatedBy: item.updated_by ?? "",
        };
    });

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
    const bom = Buffer.from("﻿", "utf8");
    return Buffer.concat([bom, csvBuf]);
};

// JSON counterpart of exportCsv for the FE's print-preview column picker — same filter/column resolution.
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
        // Trim rows to allowedKeys: a caller without the forecast key never receives forecast fields.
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
    return Buffer.from(`﻿${lines.join("\r\n")}\r\n`, "utf8");
};
