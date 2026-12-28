import { Prisma, type ForecastRole, type GENDER } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ConflictError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
import { PRODUCTION_RECIPE_GRAPH, takeDomainLock } from "../../../../lib/locks.js";
import { isPrismaUniqueError, isPrismaUniqueErrorOn } from "../../../../lib/prisma-errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { normalizeForecastGroupName } from "../../../../lib/planning/settings.bootstrap.engine.js";
import {
    componentRefusals,
    conversionIdsOf,
    findBatchRecipeLoop,
    normalizeLineUnits,
    readConversionTrees,
    recipeLoopError,
    replaceRecipes,
    unitOptionsByComponent,
    type LockedItem,
    type RecipeLineInput,
    type RecipeWriteRow,
    type UnitRefusal,
} from "../../../../lib/recipe-write.js";
import { MAX_PRODEV_MEMBERS } from "@erp/shared/prodev/prodev.fields";
import { createFgItems, type FgItemCreateRow } from "../../item/item-create.shared.js";
import {
    guardItemsTrashTransition, lockSetChanged, lockUnitsOfItemsWorkOrders,
} from "../../forecast/internal/sign-off/recommendation-group-move.shared.js";
import { abbreviationOf } from "../internal/prodev.code.utils.js";
import { hasAdoptableMembers, loadSalesHistoryMonths } from "../internal/prodev.fg.shared.js";
import {
    lockGroup, lockItemsAndConversions, lockOpenProjection, projectionNotFound, staleProjection, type LockedProjection,
} from "../internal/prodev.lock.shared.js";
import { periodKey, periodsBefore } from "../internal/prodev.period.utils.js";
import { RECIPE_LINE_INCLUDE, recipeLineResponses } from "../internal/prodev.recipe-line.shared.js";
import type {
    QueryProdevProjectionDTO,
    RequestProdevProjectionDTO,
    RequestProdevProjectionMemberDTO,
    RequestUpdateProdevProjectionDTO,
    ResponseProdevProjectionListDTO,
    ResponseProdevBomDTO,
    ResponseProdevProjectionDTO,
    ResponseProdevProjectionDeleteDTO,
    ResponseProdevProjectionMemberDTO,
    ResponseProdevSalesDTO,
} from "./projection.schema.js";

type Db = Prisma.TransactionClient;

const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 };
// The reads of one request run in one REPEATABLE READ snapshot, as the production recipe reads (flow.md → Reads).
const READ_OPTIONS = { ...TX_OPTIONS, isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead };

// Prodev reads item members only (S9a BR1): an old member row has `fg_id` and no `item_id` and never shows, counts, or locks.
const ITEM_MEMBER = { item_id: { not: null } } satisfies Prisma.ProdevProjectionMemberWhereInput;
const SKU_TAKEN_MESSAGE = "SKU sudah dipakai item lain";

// ── Read model ───────────────────────────────────────────────────────────────

const PROJECTION_INCLUDE = {
    forecast_group: { select: { name: true } },
    reference_group: { select: { name: true } },
    _count: { select: { members: { where: ITEM_MEMBER } } },
} satisfies Prisma.ProdevProjectionInclude;

type ProjectionRow = Prisma.ProdevProjectionGetPayload<{ include: typeof PROJECTION_INCLUDE }>;
type ProjectionCounts = { work_order_count: number; draft_work_order_count: number; has_forecast: boolean };

/** Work Order and forecast counts for a set of Projections. Two queries, whatever the set size. */
const loadCounts = async (db: Db, ids: string[]): Promise<Map<string, ProjectionCounts>> => {
    const orders = await db.rMWorkOrder.groupBy({
        by: ["prodev_projection_id", "status"],
        // BR1: an old Work Order (`rm_id`, no `item_id`) is never counted.
        where: { prodev_projection_id: { in: ids }, item_id: { not: null } },
        _count: { _all: true },
    });
    const forecasts = await db.prodevForecast.groupBy({
        by: ["projection_id"],
        where: { projection_id: { in: ids }, item_id: { not: null } },
        _count: { _all: true },
    });
    const withForecast = new Set(forecasts.map((row) => row.projection_id));
    const counts = new Map<string, ProjectionCounts>(
        ids.map((id) => [id, { work_order_count: 0, draft_work_order_count: 0, has_forecast: withForecast.has(id) }]),
    );
    for (const row of orders) {
        const entry = row.prodev_projection_id ? counts.get(row.prodev_projection_id) : undefined;
        if (!entry) continue;
        entry.work_order_count += row._count._all;
        if (row.status === "DRAFT") entry.draft_work_order_count += row._count._all;
    }
    return counts;
};

const toResponse = (
    row: ProjectionRow,
    counts: ProjectionCounts | undefined,
    members?: ResponseProdevProjectionMemberDTO[],
): ResponseProdevProjectionDTO => ({
    id: row.id,
    group_id: row.forecast_group_id,
    group_name: row.forecast_group.name,
    reference_group_id: row.reference_group_id,
    reference_group_name: row.reference_group.name,
    launch_month: row.launch_month,
    launch_year: row.launch_year,
    horizon: row.horizon,
    status: row.status,
    group_adopted: row.group_adopted,
    version: row.version,
    member_count: row._count.members,
    work_order_count: counts?.work_order_count ?? 0,
    draft_work_order_count: counts?.draft_work_order_count ?? 0,
    has_forecast: counts?.has_forecast ?? false,
    finished_at: row.finished_at,
    finished_by: row.finished_by,
    created_by: row.created_by,
    updated_by: row.updated_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
    ...(members ? { members } : {}),
});

/** The Projections that have an item member: an old Projection is unknown to Prodev (BR1, AC28). */
const itemProjectionWhere = (id?: string): Prisma.ProdevProjectionWhereInput => ({
    ...(id === undefined ? {} : { id }),
    members: { some: ITEM_MEMBER },
});

/** Narrows the nullable item relations of an item member row; the `ITEM_MEMBER` filter makes both present. */
const withItems = <T extends { item: object | null; reference_item: object | null }>(
    rows: T[],
): Array<T & { item: NonNullable<T["item"]>; reference_item: NonNullable<T["reference_item"]> }> =>
    rows.flatMap((row) =>
        row.item === null || row.reference_item === null ? [] : [{ ...row, item: row.item, reference_item: row.reference_item }]);

const readDetail = async (db: Db, id: string): Promise<ResponseProdevProjectionDTO> => {
    const row = await db.prodevProjection.findFirst({ where: itemProjectionWhere(id), include: PROJECTION_INCLUDE });
    if (!row) throw projectionNotFound();
    const counts = await loadCounts(db, [id]);
    const rows = await db.prodevProjectionMember.findMany({
        where: { projection_id: id, ...ITEM_MEMBER },
        orderBy: [{ item: { sku: "asc" } }, { id: "asc" }],
        select: {
            fg_created: true,
            item: { select: { id: true, sku: true, name: true, gender: true, forecast_params: { select: { forecast_role: true }, take: 1 } } },
            reference_item: { select: { id: true, sku: true, name: true } },
        },
    });
    const members = withItems(rows);
    const response = toResponse(row, counts.get(id), members.map((member) => ({
        item_id: member.item.id,
        sku: member.item.sku,
        name: member.item.name,
        role: member.item.forecast_params[0]?.forecast_role ?? null,
        reference_item_id: member.reference_item.id,
        reference_sku: member.reference_item.sku,
        reference_name: member.reference_item.name,
        fg_created: member.fg_created,
    })));
    // Defaults for the edit modal: new items of an edit start from these (BR4, old BR24).
    return {
        ...response,
        default_abbreviation: members[0] ? abbreviationOf(members[0].item.sku) : null,
        gender: majorityGender(members.flatMap((member) => (member.item.gender === null ? [] : [member.item.gender]))),
    };
};

/** Lists Projections with their counts. A fixed number of queries per page (6 measured), none per row. */
export const list = async (query: QueryProdevProjectionDTO): Promise<ResponseProdevProjectionListDTO> => {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const where: Prisma.ProdevProjectionWhereInput = {
        ...itemProjectionWhere(),
        ...(query.status ? { status: query.status } : {}),
        ...(query.search ? { forecast_group: { name: { contains: query.search, mode: "insensitive" } } } : {}),
    };
    const order = query.sortOrder ?? "desc";
    const orderBy: Prisma.ProdevProjectionOrderByWithRelationInput[] = query.sortBy === "launch"
        ? [{ launch_year: order }, { launch_month: order }, { id: order }]
        : [{ created_at: order }, { id: order }];
    const [rows, total] = await Promise.all([
        prisma.prodevProjection.findMany({ where, skip, take, orderBy, include: PROJECTION_INCLUDE }),
        prisma.prodevProjection.count({ where }),
    ]);
    const counts = await loadCounts(prisma, rows.map((row) => row.id));
    return { items: rows.map((row) => toResponse(row, counts.get(row.id))), total, page, take, query };
};

/** Returns one Projection with its members. Throws NotFoundError for an unknown id and for an old Projection. */
export const detail = (id: string): Promise<ResponseProdevProjectionDTO> => readDetail(prisma, id);

/** Returns the copied sales of every member item. Throws NotFoundError for an unknown id and for an old Projection. */
export const salesCopies = async (id: string): Promise<ResponseProdevSalesDTO> => {
    const row = await prisma.prodevProjection.findFirst({
        where: itemProjectionWhere(id),
        select: {
            members: {
                where: ITEM_MEMBER,
                orderBy: [{ item: { sku: "asc" } }, { id: "asc" }],
                select: {
                    item: { select: { id: true, sku: true, name: true } },
                    item_sales_copies: { orderBy: [{ year: "asc" }, { month: "asc" }], select: { year: true, month: true, qty: true } },
                },
            },
        },
    });
    if (!row) throw projectionNotFound();
    return {
        members: row.members.flatMap((member) => (member.item === null ? [] : [{
            item_id: member.item.id, sku: member.item.sku, name: member.item.name, months: member.item_sales_copies,
        }])),
    };
};

/** Returns the recipe of every member item, with units (BR7). Throws NotFoundError for an unknown id and for an old Projection. */
export const memberBoms = async (id: string): Promise<ResponseProdevBomDTO> =>
    prisma.$transaction(async (tx) => {
        const row = await tx.prodevProjection.findFirst({
            where: itemProjectionWhere(id),
            select: {
                members: {
                    where: ITEM_MEMBER,
                    orderBy: [{ item: { sku: "asc" } }, { id: "asc" }],
                    select: { item: { select: { id: true, sku: true, name: true } } },
                },
            },
        });
        if (!row) throw projectionNotFound();
        const items = row.members.flatMap((member) => (member.item === null ? [] : [member.item]));
        const lines = await tx.productionRecipeLine.findMany({
            where: { recipe_item_id: { in: items.map((item) => item.id) } },
            orderBy: { id: "asc" },
            include: RECIPE_LINE_INCLUDE,
        });
        const trees = await readConversionTrees(tx, conversionIdsOf(lines.map((line) => line.component)));
        const optionsByItem = unitOptionsByComponent(lines.map((line) => line.component), trees);
        return {
            members: items.map((item) => ({
                item_id: item.id,
                sku: item.sku,
                name: item.name,
                items: recipeLineResponses(item.id, lines.filter((line) => line.recipe_item_id === item.id), optionsByItem),
            })),
        };
    }, READ_OPTIONS);

// ── Member preparation (BR2–BR7, BR17, BR20) ─────────────────────────────────

type SaveBody = Pick<RequestProdevProjectionDTO, "group" | "reference_group_id" | "members">;
type RequestMember = RequestProdevProjectionMemberDTO;
type NewMember = Extract<RequestMember, { sku: string }>;
type AdoptedMember = Extract<RequestMember, { item_id: string }>;

const isNewMember = (member: RequestMember): member is NewMember => "sku" in member;
const isAdoptedMember = (member: RequestMember): member is AdoptedMember => "item_id" in member;

/** A member that Prodev writes. A new item is created before this shape is built, so `itemId` is always set. */
type PreparedMember = { itemId: string; referenceItemId: string; lines: RecipeLineInput[]; created: boolean };
type SaveResult = { detail: ResponseProdevProjectionDTO; createdSkus: string[]; trashedSkus: string[] };
type TrashedItem = { id: string; sku: string };

/** What an edit changed besides the Projection: the items that Prodev created and moved to Trash. For the activity log (S02). */
export type ProjectionChange = { projection: ResponseProdevProjectionDTO; createdSkus: string[]; trashedSkus: string[] };

const assertDistinctMembers = (members: RequestMember[]): void => {
    const keys = members.map((member) => (isNewMember(member) ? `sku:${member.sku}` : `item:${member.item_id}`));
    if (new Set(keys).size !== keys.length) throw new BadRequestError("Item yang sama tidak boleh muncul di dua baris");
};

const REFERENCE_SELECT = {
    id: true, sku: true, is_others: true, description: true, size_id: true, category_id: true, unit_id: true, unit_conversion_id: true,
    forecast_params: {
        take: 1,
        select: {
            forecast_group_id: true, forecast_role: true, z_value: true, lead_time: true,
            reference_distribution_percentage: true, distribution_percentage: true, safety_percentage: true,
        },
    },
} satisfies Prisma.ItemSelect;

type ReferenceItem = Prisma.ItemGetPayload<{ select: typeof REFERENCE_SELECT }>;

const invalidReference = (label: string) => new BadRequestError(`FG referensi ${label} tidak valid`);

/**
 * Reads the reference items of the rows in one query. Each must be an ACTIVE FG item, not in Trash, in the reference
 * group (BR2). The status comes from the locked rows, never from an earlier read (L354).
 */
const resolveReferences = async (tx: Db, body: SaveBody, locked: Map<string, LockedItem>): Promise<Map<string, ReferenceItem>> => {
    const ids = [...new Set(body.members.map((member) => member.reference_item_id))];
    for (const id of ids) {
        const item = locked.get(id);
        if (!item || item.type !== "FG" || item.deleted_at !== null || item.status !== "ACTIVE") throw invalidReference(item?.sku ?? id);
    }
    const found = await tx.item.findMany({ where: { id: { in: ids } }, select: REFERENCE_SELECT });
    const byId = new Map(found.map((item) => [item.id, item]));
    for (const id of ids) {
        const item = byId.get(id);
        if (!item || item.forecast_params[0]?.forecast_group_id !== body.reference_group_id) throw invalidReference(item?.sku ?? id);
    }
    return byId;
};

/** The role of a new item is the role of its reference row; an Others or role-less reference offers none (BR3). */
const newItemRole = (reference: ReferenceItem): ForecastRole => {
    const role = reference.forecast_params[0]?.forecast_role ?? null;
    if (reference.is_others || role === null) throw new BadRequestError(`FG referensi ${reference.sku} tidak bisa dipakai untuk item baru`);
    return role;
};

/** The gender that most items have; UNISEX on a tie (old BR24). */
const majorityGender = (genders: GENDER[]): GENDER => {
    const counts = new Map<GENDER, number>();
    for (const gender of genders) counts.set(gender, (counts.get(gender) ?? 0) + 1);
    const [top, runnerUp] = [...counts].sort((left, right) => right[1] - left[1]);
    return !top || (runnerUp && runnerUp[1] === top[1]) ? "UNISEX" : top[0];
};

type GroupTarget = { id: string; name: string; gender: GENDER };

/** The SKU rule (BR4): a taken SKU, a trashed one included, is a 400 with the row path of each taken row. */
const assertSkusFree = async (tx: Db, members: RequestMember[]): Promise<void> => {
    const skus = members.filter(isNewMember).map((member) => member.sku);
    if (skus.length === 0) return;
    const rows = await tx.item.findMany({ where: { sku: { in: skus } }, select: { sku: true } });
    const taken = new Set(rows.map((row) => row.sku));
    const details = members.flatMap((member, index) =>
        isNewMember(member) && taken.has(member.sku) ? [{ path: ["members", index, "sku"], message: SKU_TAKEN_MESSAGE }] : []);
    if (details.length > 0) throw new ValidationError(SKU_TAKEN_MESSAGE, details, 400);
};

type NewItemRow = { member: NewMember; reference: ReferenceItem; role: ForecastRole };

/** Writes the new FG items and their forecast params through the batched helper: 2 statements whatever the row count (BR3, D09). */
const createItems = async (tx: Db, rows: NewItemRow[], group: GroupTarget, actorEmail: string): Promise<Map<string, string>> => {
    const data = rows.map(({ member, reference, role }): FgItemCreateRow => {
        const params = reference.forecast_params[0];
        return {
            item: {
                sku: member.sku,
                name: group.name,
                category_id: reference.category_id,
                unit_id: reference.unit_id,
                unit_conversion_id: reference.unit_conversion_id,
                description: reference.description,
                plan_purchase: false,
                size_id: reference.size_id,
                gender: group.gender,
                status: "NEW_LAUNCHING",
                is_others: false,
            },
            forecast: {
                forecast_group_id: group.id,
                forecast_role: role,
                z_value: params?.z_value,
                lead_time: params?.lead_time,
                safety_percentage: params?.safety_percentage,
                reference_distribution_percentage: params?.reference_distribution_percentage,
                distribution_percentage: params?.distribution_percentage,
            },
        };
    });
    const created = await createFgItems(tx, data, actorEmail);
    return new Map(created.map((item) => [item.sku, item.id]));
};

/** The 400 of a component that the item recipe refuses, with the member and the line index (BR7). */
const refuseComponents = (members: PreparedMember[], locked: Map<string, LockedItem>): void => {
    const lines = members.flatMap((member, memberIndex) =>
        componentRefusals(member.itemId, member.lines, locked).map((refusal) => ({ member: memberIndex, ...refusal })));
    if (lines.length > 0) {
        throw new ValidationError("Satu atau lebih bahan baku tidak ditemukan atau tidak valid", { lines }, 400, "INVALID_RECIPE_COMPONENT");
    }
};

/** Normalizes the line units of every member (BR37, BR38) and names each refused line by member and index. */
const normalizeMemberUnits = (
    members: PreparedMember[],
    locked: Map<string, LockedItem>,
    trees: Awaited<ReturnType<typeof readConversionTrees>>,
): PreparedMember[] => {
    const refusals: Array<UnitRefusal & { member: number }> = [];
    const normalized = members.map((member, memberIndex) => {
        try {
            return { ...member, lines: normalizeLineUnits(member.lines, locked, trees) };
        } catch (error) {
            if (!(error instanceof ValidationError) || error.code !== "INVALID_RECIPE_UNIT") throw error;
            const detail = error.details as { lines: UnitRefusal[] };
            refusals.push(...detail.lines.map((line) => ({ member: memberIndex, index: line.index })));
            return member;
        }
    });
    if (refusals.length > 0) throw new ValidationError("Satuan tidak ada di konversi bahan", { lines: refusals }, 400, "INVALID_RECIPE_UNIT");
    return normalized;
};

const recipeLinesOf = (member: RequestMember): RecipeLineInput[] =>
    member.bom.map((line) => ({
        component_item_id: line.component_item_id,
        quantity: line.quantity,
        unit_id: line.unit_id ?? null,
        use_size_calc: line.use_size_calc ?? false,
    }));

/**
 * Locks the touched items and conversions (BR20), refuses a bad component, normalizes units, runs the one loop check over
 * every member, then writes all member recipes in 4 statements (BR7, D09). The caller holds the graph lock and has created
 * the new items, so every member has its id. `locked` holds the rows of every existing touched item.
 */
const writeMemberRecipes = async (
    tx: Db,
    members: PreparedMember[],
    locked: Map<string, LockedItem>,
    actorEmail: string,
): Promise<void> => {
    const conversionIds = conversionIdsOf(members.flatMap((member) => member.lines.map((line) => locked.get(line.component_item_id))));
    const trees = await readConversionTrees(tx, conversionIds);
    const normalized = normalizeMemberUnits(members, locked, trees);
    const writes: RecipeWriteRow[] = normalized.map((member) => ({ itemId: member.itemId, items: member.lines }));
    const loop = await findBatchRecipeLoop(tx, writes);
    if (loop) throw await recipeLoopError(tx, loop);
    await replaceRecipes(tx, writes, actorEmail);
};

// ── Member writes ────────────────────────────────────────────────────────────

/** Copies the reference sales of the months before the launch month, zero months included (BR6). */
const copySales = async (
    tx: Db,
    projectionId: string,
    members: Array<Pick<PreparedMember, "itemId" | "referenceItemId">>,
    launch: { year: number; month: number },
): Promise<void> => {
    if (members.length === 0) return;
    const periods = periodsBefore(launch, await loadSalesHistoryMonths(tx));
    const referenceIds = [...new Set(members.map((member) => member.referenceItemId))];
    const sums = await tx.itemIssuance.groupBy({
        by: ["item_id", "year", "month"],
        _sum: { qty: true },
        where: { item_id: { in: referenceIds }, OR: periods.map((period) => ({ year: period.year, month: period.month })) },
    });
    const qtyByKey = new Map(sums.map((row) => [`${row.item_id}|${periodKey(row)}`, Number(row._sum.qty ?? 0)]));
    await tx.prodevSalesCopy.deleteMany({ where: { item_id: { in: members.map((member) => member.itemId) } } });
    await tx.prodevSalesCopy.createMany({
        data: members.flatMap((member) => periods.map((period) => ({
            projection_id: projectionId,
            item_id: member.itemId,
            year: period.year,
            month: period.month,
            qty: qtyByKey.get(`${member.referenceItemId}|${periodKey(period)}`) ?? 0,
        }))),
    });
};

/** The rows of the member table of one Projection: both item keys carry their type FG (CHECKs, ADR 0029). */
const memberRows = (projectionId: string, members: Array<{ itemId: string; referenceItemId: string; created: boolean }>) =>
    members.map((member) => ({
        projection_id: projectionId,
        item_id: member.itemId,
        item_type: "FG" as const,
        reference_item_id: member.referenceItemId,
        reference_item_type: "FG" as const,
        fg_created: member.created,
    }));

/**
 * Moves the items that Prodev created to the item Trash and clears their group and role (BR17, ID6). The recipe stays; the
 * item page can restore. A trashed item has no member row any more, so the permanent delete is allowed later.
 */
const trashCreatedItems = async (tx: Db, items: TrashedItem[], actorEmail: string): Promise<void> => {
    if (items.length === 0) return;
    const ids = items.map((item) => item.id);
    await tx.item.updateMany({ where: { id: { in: ids } }, data: { deleted_at: new Date(), version: { increment: 1 }, updated_by: actorEmail } });
    await tx.finishGoodForecastParam.updateMany({ where: { item_id: { in: ids } }, data: { forecast_group_id: null, forecast_role: null } });
};

// ── Save errors (BR3, BR4) ───────────────────────────────────────────────────

const mapConflict = (error: unknown): never => {
    if (isPrismaUniqueErrorOn(error, "name_key")) throw new ConflictError("Nama grup sudah dipakai");
    if (isPrismaUniqueError(error)) throw new ConflictError("Item sudah dipakai Proyeksi lain");
    throw error;
};

/** A SKU that a parallel save took after the read of `assertSkusFree`: names the rows as the read does, else asks to retry (D13). */
const skuTakenError = async (members: RequestMember[]): Promise<Error> => {
    const skus = members.filter(isNewMember).map((member) => member.sku);
    const rows = await prisma.item.findMany({ where: { sku: { in: skus } }, select: { sku: true } });
    const taken = new Set(rows.map((row) => row.sku));
    const details = members.flatMap((member, index) =>
        isNewMember(member) && taken.has(member.sku) ? [{ path: ["members", index, "sku"], message: SKU_TAKEN_MESSAGE }] : []);
    return details.length > 0 ? new ValidationError(SKU_TAKEN_MESSAGE, details, 400) : new BadRequestError("SKU bentrok dengan proses lain. Coba lagi.");
};

const runSave = async <T>(save: () => Promise<T>, members: RequestMember[]): Promise<T> => {
    try {
        return await save();
    } catch (error) {
        if (isPrismaUniqueErrorOn(error, "sku")) throw await skuTakenError(members);
        return mapConflict(error);
    }
};

// ── Writes ───────────────────────────────────────────────────────────────────

/** The group mode and the adopted group never change on edit (old BR25). */
const assertSameGroup = (locked: LockedProjection, group: RequestProdevProjectionDTO["group"]): void => {
    const sameMode = locked.group_adopted ? group.mode === "ADOPT" : group.mode === "NEW";
    if (!sameMode || (group.mode === "ADOPT" && group.group_id !== locked.forecast_group_id)) {
        throw new BadRequestError("Mode grup Proyeksi tidak bisa diubah");
    }
};

const createGroup = async (tx: Db, group: RequestProdevProjectionDTO["group"], actorEmail: string): Promise<GroupTarget> => {
    // The caller creates a group only for the mode NEW; an adopted group is loaded instead.
    if (group.mode !== "NEW") throw new BadRequestError("Mode grup tidak valid");
    const created = await tx.forecastGroup.create({
        data: { name: group.name, name_key: normalizeForecastGroupName(group.name), created_by: actorEmail, updated_by: actorEmail },
    });
    return { id: created.id, name: created.name, gender: group.gender };
};

type AdoptedGroup = { id: string; name: string; itemIds: string[] };

/**
 * Locks the group (BR20) and reads the ids of its member items. The group and its members are checked again after the item
 * locks, in `assertAdoptable`: a writer that changed a status committed first.
 */
const lockAdoptedGroup = async (tx: Db, groupId: string): Promise<{ itemIds: string[]; paramCount: number }> => {
    if (!(await lockGroup(tx, groupId))) throw new NotFoundError("Grup yang dipakai tidak ditemukan");
    const params = await tx.finishGoodForecastParam.findMany({
        where: { forecast_group_id: groupId },
        select: { item_id: true },
        take: MAX_PRODEV_MEMBERS + 1,
    });
    return { itemIds: params.flatMap((param) => (param.item_id === null ? [] : [param.item_id])), paramCount: params.length };
};

/** BR5 on the locked rows: no Projection uses the group; 1 to 20 members, each live, non-Others, and NEW_LAUNCHING. */
const assertAdoptable = async (
    tx: Db,
    groupId: string,
    group: { itemIds: string[]; paramCount: number },
    locked: Map<string, LockedItem>,
    gender: GENDER,
): Promise<AdoptedGroup & { gender: GENDER }> => {
    const row = await tx.forecastGroup.findUniqueOrThrow({ where: { id: groupId }, select: { name: true, prodev_projection: { select: { id: true } } } });
    if (row.prodev_projection) throw new ConflictError("Grup sudah dipakai Proyeksi lain");
    const members = group.itemIds.flatMap((id) => (locked.has(id) ? [locked.get(id)!] : []));
    // A parameter row without an item is an old FG: the group is not adoptable (BR5).
    if (group.paramCount !== group.itemIds.length || members.length !== group.itemIds.length || !hasAdoptableMembers(members)) {
        throw new BadRequestError(`Grup hanya boleh berisi 1 sampai ${MAX_PRODEV_MEMBERS} FG New Launching`);
    }
    return { id: groupId, name: row.name, itemIds: group.itemIds, gender };
};

/** The ids of every existing item that one save touches: members, group items, references, and components (BR20). */
const touchedItemIds = (body: SaveBody, extra: string[]): string[] => [
    ...extra,
    ...body.members.filter(isAdoptedMember).map((member) => member.item_id),
    ...body.members.map((member) => member.reference_item_id),
    ...body.members.flatMap((member) => member.bom.map((line) => line.component_item_id)),
];

const memberLabel = (locked: Map<string, LockedItem>, id: string): string => locked.get(id)?.sku ?? id;

/**
 * Creates a Projection in the given transaction. Lock order (BR20): graph lock, group, every touched item and its
 * conversions in one pass, then the writes.
 */
const createInTransaction = async (tx: Db, data: RequestProdevProjectionDTO, actorEmail: string): Promise<SaveResult> => {
    const { group: groupMode } = data;
    await takeDomainLock(tx, PRODUCTION_RECIPE_GRAPH);
    const adoptedRead = groupMode.mode === "ADOPT" ? await lockAdoptedGroup(tx, groupMode.group_id) : null;
    const locked = await lockItemsAndConversions(tx, touchedItemIds(data, adoptedRead?.itemIds ?? []));
    const adopted = groupMode.mode === "ADOPT" && adoptedRead
        ? await assertAdoptable(tx, groupMode.group_id, adoptedRead, locked, groupMode.gender)
        : null;

    const requestedIds = data.members.filter(isAdoptedMember).map((member) => member.item_id);
    if (!adopted && requestedIds.length > 0) throw new BadRequestError("Grup baru hanya boleh berisi item baru dari SKU");
    for (const id of requestedIds) {
        if (!adopted?.itemIds.includes(id)) throw new BadRequestError(`Item ${memberLabel(locked, id)} bukan anggota grup yang dipakai`);
    }
    for (const id of adopted?.itemIds ?? []) {
        if (!requestedIds.includes(id)) throw new BadRequestError(`Item ${memberLabel(locked, id)} adalah anggota grup dan wajib ikut Proyeksi`);
    }

    const references = await resolveReferences(tx, data, locked);
    const newRows = data.members.filter(isNewMember).map((member) => {
        const reference = references.get(member.reference_item_id)!;
        return { member, reference, role: newItemRole(reference) };
    });
    await assertSkusFree(tx, data.members);

    const group: GroupTarget = adopted ?? await createGroup(tx, groupMode, actorEmail);
    const idBySku = await createItems(tx, newRows, group, actorEmail);
    const members = data.members.map((member): PreparedMember => ({
        itemId: isNewMember(member) ? idBySku.get(member.sku)! : member.item_id,
        referenceItemId: member.reference_item_id,
        lines: recipeLinesOf(member),
        created: isNewMember(member),
    }));
    refuseComponents(members, locked);

    const projection = await tx.prodevProjection.create({
        data: {
            forecast_group_id: group.id,
            reference_group_id: data.reference_group_id,
            launch_month: data.launch_month,
            launch_year: data.launch_year,
            horizon: data.horizon,
            group_adopted: adopted !== null,
            created_by: actorEmail,
        },
    });
    await tx.prodevProjectionMember.createMany({ data: memberRows(projection.id, members) });
    await writeMemberRecipes(tx, members, locked, actorEmail);
    await copySales(tx, projection.id, members, { year: data.launch_year, month: data.launch_month });
    return {
        detail: await readDetail(tx, projection.id),
        createdSkus: newRows.map((row) => row.member.sku),
        trashedSkus: [],
    };
};

/** Creates a Projection with its group (new or adopted), members, new FG items, member recipes, and copied sales in one transaction. Throws BadRequestError, ConflictError, or ValidationError. */
export const create = async (data: RequestProdevProjectionDTO, actorEmail: string): Promise<ResponseProdevProjectionDTO> => {
    assertDistinctMembers(data.members);
    const saved = await runSave(() => prisma.$transaction((tx) => createInTransaction(tx, data, actorEmail), TX_OPTIONS), data.members);
    return saved.detail;
};

type CurrentMember = { item_id: string; reference_item_id: string; fg_created: boolean };

const updateInTransaction = async (
    tx: Db,
    id: string,
    data: RequestUpdateProdevProjectionDTO,
    actorEmail: string,
): Promise<SaveResult> => {
    await takeDomainLock(tx, PRODUCTION_RECIPE_GRAPH);
    // C3-R1-F1 (BR3, BR15, BR16, D14): a member that leaves goes to Trash, so it takes the Trash guard of the item: the EXCLUSIVE
    // unit locks of every unit that holds a WO of it come before the Projection row and the item rows (lock 2). The set is read
    // here without a lock and compared again after the item locks.
    const keptFirst = new Set(data.members.filter(isAdoptedMember).map((member) => member.item_id));
    const leavingFirst = (await tx.prodevProjectionMember.findMany({
        where: { projection_id: id, fg_created: true, ...ITEM_MEMBER },
        select: { item_id: true },
    })).flatMap((member) => (member.item_id === null || keptFirst.has(member.item_id) ? [] : [member.item_id]));
    const trashFence = await lockUnitsOfItemsWorkOrders(tx, leavingFirst, "FG", false);
    const projection = await lockOpenProjection(tx, id);
    if (projection.version !== data.version) throw staleProjection();
    await lockGroup(tx, projection.forecast_group_id);
    const stored = await tx.prodevProjectionMember.findMany({
        where: { projection_id: id, ...ITEM_MEMBER },
        select: { item_id: true, reference_item_id: true, fg_created: true },
    });
    const current: CurrentMember[] = stored.flatMap((member) =>
        member.item_id === null || member.reference_item_id === null
            ? []
            : [{ item_id: member.item_id, reference_item_id: member.reference_item_id, fg_created: member.fg_created }]);
    assertSameGroup(projection, data.group);
    const locked = await lockItemsAndConversions(tx, touchedItemIds(data, current.map((member) => member.item_id)));

    // Read after the locks: a writer that changed an item committed first (L354).
    for (const member of current) {
        const item = locked.get(member.item_id);
        if (!item || item.deleted_at !== null || item.is_others || item.status !== "NEW_LAUNCHING") {
            throw new BadRequestError(`Item ${memberLabel(locked, member.item_id)} harus berstatus NEW_LAUNCHING`);
        }
    }
    const currentIds = new Set(current.map((member) => member.item_id));
    const keptIds = new Set(data.members.filter(isAdoptedMember).map((member) => member.item_id));
    for (const itemId of keptIds) {
        if (!currentIds.has(itemId)) throw new BadRequestError(`Item ${memberLabel(locked, itemId)} bukan anggota Proyeksi ini`);
    }
    // Only an item that Prodev created can leave (BR17): an adopted item stays with its group.
    for (const member of current) {
        if (!keptIds.has(member.item_id) && !member.fg_created) {
            throw new BadRequestError(`Item ${memberLabel(locked, member.item_id)} adalah anggota grup yang dipakai dan tidak bisa dikeluarkan`);
        }
    }
    // C3-R1-F1: the members that leave, read again under the item locks. A different set means units that were not locked.
    const leaving = current.filter((member) => !keptIds.has(member.item_id)).map((member) => member.item_id);
    if ([...leaving].sort().join("|") !== [...leavingFirst].sort().join("|")) throw lockSetChanged();
    await guardItemsTrashTransition(tx, trashFence);

    const references = await resolveReferences(tx, data, locked);
    const newRows = data.members.filter(isNewMember).map((member) => {
        const reference = references.get(member.reference_item_id)!;
        return { member, reference, role: newItemRole(reference) };
    });
    await assertSkusFree(tx, data.members);

    const storedGroup = await tx.forecastGroup.findUniqueOrThrow({ where: { id: projection.forecast_group_id }, select: { name: true } });
    // The body gender applies to the items this edit adds only; saved items keep theirs (old BR23, N10).
    const group: GroupTarget = {
        id: projection.forecast_group_id,
        name: data.group.mode === "NEW" ? data.group.name : storedGroup.name,
        gender: data.group.gender,
    };
    const idBySku = await createItems(tx, newRows, group, actorEmail);
    const members = data.members.map((member): PreparedMember => ({
        itemId: isNewMember(member) ? idBySku.get(member.sku)! : member.item_id,
        referenceItemId: member.reference_item_id,
        lines: recipeLinesOf(member),
        created: isNewMember(member),
    }));
    refuseComponents(members, locked);

    const currentById = new Map(current.map((member) => [member.item_id, member]));
    const requestedIds = new Set(members.map((member) => member.itemId));
    const removed = current.filter((member) => !requestedIds.has(member.item_id));
    const referenceChanged = members.filter((member) => {
        const before = currentById.get(member.itemId);
        return before !== undefined && before.reference_item_id !== member.referenceItemId;
    });
    const added = members.filter((member) => !currentById.has(member.itemId));
    const launchChanged = projection.launch_month !== data.launch_month || projection.launch_year !== data.launch_year;
    const horizonChanged = projection.horizon !== data.horizon;

    // Deleting a member row cascades to its copy and forecast rows.
    const dropped = [...removed.map((member) => member.item_id), ...referenceChanged.map((member) => member.itemId)];
    // Forecast row versions must not repeat after a delete (ABA, old BR22): the new Projection version passes the highest one.
    // The Projection lock is held, so no run or adjustment writes between this read and the delete.
    const deletesForecast = dropped.length > 0 || launchChanged || horizonChanged;
    const highestRowVersion = deletesForecast
        ? (await tx.prodevForecast.aggregate({ where: { projection_id: id }, _max: { version: true } }))._max.version ?? 0
        : 0;
    if (dropped.length > 0) await tx.prodevProjectionMember.deleteMany({ where: { item_id: { in: dropped } } });
    const trashed = removed.map((member): TrashedItem => ({ id: member.item_id, sku: memberLabel(locked, member.item_id) }));
    await trashCreatedItems(tx, trashed, actorEmail);
    const recreated = [...added, ...referenceChanged];
    if (recreated.length > 0) {
        await tx.prodevProjectionMember.createMany({
            data: memberRows(id, recreated.map((member) => ({
                itemId: member.itemId, referenceItemId: member.referenceItemId, created: currentById.get(member.itemId)?.fg_created ?? member.created,
            }))),
        });
    }
    if (launchChanged || horizonChanged) await tx.prodevForecast.deleteMany({ where: { projection_id: id } });

    await writeMemberRecipes(tx, members, locked, actorEmail);
    await copySales(tx, id, launchChanged ? members : recreated, { year: data.launch_year, month: data.launch_month });

    await tx.forecastGroup.update({
        where: { id: projection.forecast_group_id },
        data: {
            ...(data.group.mode === "NEW" ? { name: data.group.name, name_key: normalizeForecastGroupName(data.group.name) } : {}),
            version: { increment: 1 },
            updated_by: actorEmail,
        },
    });
    await tx.prodevProjection.update({
        where: { id },
        data: {
            reference_group_id: data.reference_group_id,
            launch_month: data.launch_month,
            launch_year: data.launch_year,
            horizon: data.horizon,
            version: Math.max(projection.version + 1, highestRowVersion + 1),
            updated_by: actorEmail,
        },
    });
    return { detail: await readDetail(tx, id), createdSkus: newRows.map((row) => row.member.sku), trashedSkus: trashed.map((item) => item.sku) };
};

/**
 * Edits a Projection. A removed member is an item that Prodev created: it moves to Trash (BR17) and loses its copy and
 * forecast. A removed adopted item is a 400. A member with a new reference item copies again. A new launch month copies every
 * member again and clears the forecast. A new horizon clears the forecast too: a new run is needed.
 * The group mode and the adopted group never change.
 */
export const update = async (
    id: string,
    data: RequestUpdateProdevProjectionDTO,
    actorEmail: string,
): Promise<ProjectionChange> => {
    assertDistinctMembers(data.members);
    const saved = await runSave(() => prisma.$transaction((tx) => updateInTransaction(tx, id, data, actorEmail), TX_OPTIONS), data.members);
    return { projection: saved.detail, createdSkus: saved.createdSkus, trashedSkus: saved.trashedSkus };
};

/**
 * Deletes an OPEN Projection without Work Orders, with its copies, forecast, and corrections. Each item that Prodev
 * created moves to Trash (BR17). A new group is deleted; an adopted group stays with its items.
 */
export const destroy = async (
    id: string,
    actorEmail: string,
): Promise<ResponseProdevProjectionDeleteDTO & { trashedSkus: string[] }> =>
    prisma.$transaction(async (tx) => {
        // C3-R1-F1: the items that Prodev created go to Trash, so the delete takes the Trash guard of the item: the unit locks
        // come before the Projection row and the item rows. The set is read without a lock and compared again after them.
        const createdFirst = (await tx.prodevProjectionMember.findMany({
            where: { projection_id: id, fg_created: true, ...ITEM_MEMBER },
            select: { item_id: true },
        })).flatMap((member) => (member.item_id === null ? [] : [member.item_id]));
        const trashFence = await lockUnitsOfItemsWorkOrders(tx, createdFirst, "FG", false);
        const locked = await lockOpenProjection(tx, id);
        await lockGroup(tx, locked.forecast_group_id);
        const members = await tx.prodevProjectionMember.findMany({
            where: { projection_id: id, ...ITEM_MEMBER },
            select: { item_id: true, fg_created: true },
        });
        const memberIds = members.flatMap((member) => (member.item_id === null ? [] : [member.item_id]));
        const rows = await lockItemsAndConversions(tx, memberIds);
        if (await tx.rMWorkOrder.count({ where: { prodev_projection_id: id } }) > 0) {
            throw new ConflictError("Proyeksi punya Work Order Prodev dan tidak bisa dihapus");
        }
        const created = members.flatMap((member) =>
            member.fg_created && member.item_id !== null ? [{ id: member.item_id, sku: memberLabel(rows, member.item_id) }] : []);
        if (created.map((item) => item.id).sort().join("|") !== [...createdFirst].sort().join("|")) throw lockSetChanged();
        await guardItemsTrashTransition(tx, trashFence);
        if (!locked.group_adopted) {
            await tx.finishGoodForecastParam.updateMany({
                where: { forecast_group_id: locked.forecast_group_id },
                data: { forecast_group_id: null, forecast_role: null },
            });
        }
        await trashCreatedItems(tx, created, actorEmail);
        await tx.prodevProjection.delete({ where: { id } });
        if (!locked.group_adopted) await tx.forecastGroup.delete({ where: { id: locked.forecast_group_id } });
        return { message: "Proyeksi berhasil dihapus", trashedSkus: created.map((item) => item.sku) };
    }, TX_OPTIONS);
