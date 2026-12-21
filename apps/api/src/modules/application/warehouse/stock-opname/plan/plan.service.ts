import { Prisma, type MovementEntityType } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { isPrismaUniqueErrorOn } from "../../../../../lib/prisma-errors.js";
import { nextStockDocumentNumber } from "../../../../../lib/stock-document-number.js";
import { stockRequestHash } from "../../../../../lib/stock-lock.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../../types/index.js";
import { ITEM_STOCK_GROUP_JOINS, itemStockGroupOrder } from "../../stock/stock-read.shared.js";
import { warehouseScopeWhere, type WarehouseScope } from "../../warehouse.shared.js";
import {
    ACTIVE_STATUSES, accountName, domainInvalid, idempotencyConflict, isOpnameWarehouseRole, isResultHidden, itemResultJoinSql, jakartaToday, loadDetail,
    loadListAccuracies, lockOpname, opnameInclude, opnameListNextSteps, opnameMyTasksWhere, opnameNextStepSnapshot, opnameNextSteps, opnameNotFound,
    picEligibleWhere, picInvalid, scopedOpnameWhere, statusConflict, toDay, toItemLineResponse, toItemResponse, toListItem, toMonth, warehouseInvalid,
    warehouseNotFound, type ItemLineRow, type OpnameActor, type OpnameClient,
} from "../stock-opname.shared.js";
import type {
    QueryStockOpnameDTO, QueryStockOpnameItemDTO, QueryStockOpnamePicOptionDTO, RequestCreateStockOpnameDTO,
    RequestUpdateStockOpnameDTO, ResponseStockOpnameDTO, ResponseStockOpnameItemDTO, ResponseStockOpnameListItemDTO,
    ResponseStockOpnamePicOptionDTO,
} from "./plan.schema.js";

export type CreateStockOpnameResult = { opname: ResponseStockOpnameDTO; replayed: boolean };

const PIC_OPTIONS_MAX = 50;

// BR2: the PIC (PJ) is an ACTIVE Account with the write key that reads the Warehouse.
async function assertPicEligible(client: OpnameClient, accountId: string, warehouseSlug: string): Promise<void> {
    const eligible = await client.account.count({ where: { AND: [{ id: accountId }, picEligibleWhere(warehouseSlug)] } });
    if (eligible === 0) throw picInvalid();
}

// The same key and payload answers the first plan; the same key with another payload or actor is a conflict (S11).
// The Warehouse scope applies before the answer: an actor that lost it gets 404, not the plan (S05).
async function findReplay(client: OpnameClient, key: string, requestHash: string, scope: WarehouseScope): Promise<ResponseStockOpnameDTO | null> {
    const row = await client.stockOpname.findUnique({ where: { create_idempotency_key: key }, select: { id: true, create_request_hash: true } });
    if (!row) return null;
    if (row.create_request_hash !== requestHash) throw idempotencyConflict();
    const visible = await client.stockOpname.count({ where: { id: row.id, warehouse: warehouseScopeWhere(scope) } });
    if (visible === 0) throw opnameNotFound();
    return loadDetail(client, row.id);
}

export const create = async (data: RequestCreateStockOpnameDTO, actor: OpnameActor, scope: WarehouseScope): Promise<CreateStockOpnameResult> => {
    // The hash covers the actor: the same key from another actor is another request.
    const requestHash = stockRequestHash({
        actor_id: actor.id, warehouse_slug: data.warehouse_slug, scheduled_on: data.scheduled_on, pic_account_id: data.pic_account_id,
    });
    const replay = await findReplay(prisma, data.idempotency_key, requestHash, scope);
    if (replay) return { opname: replay, replayed: true };

    try {
        const id = await prisma.$transaction(async (tx) => {
            const warehouse = await tx.warehouse.findFirst({
                where: { AND: [{ slug: data.warehouse_slug }, warehouseScopeWhere(scope)] },
                select: { id: true, slug: true, stock_role: true, deleted_at: true, opname_tolerance_pct: true },
            });
            if (!warehouse) throw warehouseNotFound();
            if (warehouse.deleted_at || !isOpnameWarehouseRole(warehouse.stock_role)) throw warehouseInvalid();
            await assertPicEligible(tx, data.pic_account_id, warehouse.slug);
            // Inside the transaction: a refused or replayed create gives its number back (no gap).
            const documentNumber = await nextStockDocumentNumber("SO", tx);
            const created = await tx.stockOpname.create({
                data: {
                    slug: documentNumber.toLowerCase(),
                    document_number: documentNumber,
                    warehouse_id: warehouse.id,
                    // Every new opname is an ITEM opname (BR49). It has no month key (ADR 0023), so it stores no stock_period.
                    stock_domain: "ITEM",
                    stock_period: null,
                    scheduled_on: toDay(data.scheduled_on),
                    // BR4: the plan keeps the tolerance of this moment.
                    tolerance_pct: warehouse.opname_tolerance_pct,
                    pic_account_id: data.pic_account_id,
                    created_by_id: actor.id,
                    create_idempotency_key: data.idempotency_key,
                    create_request_hash: requestHash,
                },
                select: { id: true },
            });
            return created.id;
        });
        return { opname: await loadDetail(prisma, id), replayed: false };
    } catch (err) {
        // A parallel identical request committed first and won the unique key: answer its plan.
        if (isPrismaUniqueErrorOn(err, "create_idempotency_key")) {
            const concurrent = await findReplay(prisma, data.idempotency_key, requestHash, scope);
            if (concurrent) return { opname: concurrent, replayed: true };
        }
        throw err;
    }
};

export const update = async (slug: string, data: RequestUpdateStockOpnameDTO, _actor: OpnameActor, scope: WarehouseScope): Promise<ResponseStockOpnameDTO> => {
    const id = await prisma.$transaction(async (tx) => {
        const opname = await lockOpname(tx, slug, scope);
        // A LEGACY plan is no longer edited (api.md rule 3, A30). The domain comes before the status, so the answer does not depend on it.
        if (opname.stock_domain !== "ITEM") throw domainInvalid("Rencana Stock Opname stok lama tidak dapat diubah");
        if (opname.status !== "PLANNED") throw statusConflict("Rencana hanya dapat diubah sebelum Mulai hitung");
        // An ITEM plan has no period, so no BR3 check applies to the new date.
        if (data.pic_account_id !== undefined) await assertPicEligible(tx, data.pic_account_id, opname.warehouse.slug);
        await tx.stockOpname.update({
            where: { id: opname.id },
            data: {
                ...(data.scheduled_on !== undefined && { scheduled_on: toDay(data.scheduled_on) }),
                ...(data.pic_account_id !== undefined && { pic_account_id: data.pic_account_id }),
            },
        });
        return opname.id;
    });
    return loadDetail(prisma, id);
};

const LIST_SORT = {
    document_number: "document_number", scheduled_on: "scheduled_on", stock_period: "stock_period", status: "status", updated_at: "updated_at",
} as const;

/** The list page, and the total of `view=my_tasks` over the same filters (C6). */
export type OpnameListResult = PaginatedResponse<ResponseStockOpnameListItemDTO, QueryStockOpnameDTO> & { view_counts: { my_tasks: number } };

export const list = async (query: QueryStockOpnameDTO, scope: WarehouseScope, actor: OpnameActor): Promise<OpnameListResult> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const { today } = jakartaToday();
    const base: Prisma.StockOpnameWhereInput = {
        AND: [
            { warehouse: warehouseScopeWhere(scope) },
            ...(query.warehouse ? [{ warehouse: { slug: query.warehouse } }] : []),
            ...(query.status ? [{ status: query.status }] : []),
            ...(query.stock_period ? [{ stock_period: toMonth(query.stock_period) }] : []),
            ...(query.search ? [{ document_number: { contains: query.search, mode: "insensitive" as const } }] : []),
        ],
    };
    // `view` combines with the other filters. The my_tasks count leaves `view` out, so it equals the tab total (C6).
    const myTasks = opnameMyTasksWhere(actor, scope, today);
    const viewFilter: Prisma.StockOpnameWhereInput | undefined =
        query.view === "my_tasks" ? myTasks
            : query.view === "active" ? { status: { in: [...ACTIVE_STATUSES] } }
                : undefined;
    const where: Prisma.StockOpnameWhereInput = viewFilter ? { AND: [base, viewFilter] } : base;
    const [rows, total, myTasksTotal] = await Promise.all([
        prisma.stockOpname.findMany({
            where, skip, take, include: opnameInclude,
            orderBy: [{ [LIST_SORT[query.sortBy]]: query.sortOrder }, { id: "asc" }],
        }),
        prisma.stockOpname.count({ where }),
        prisma.stockOpname.count({ where: { AND: [base, myTasks] } }),
    ]);
    const accuracies = await loadListAccuracies(prisma, rows);
    return {
        // C6: a row carries only the steps the actor can take now.
        items: rows.map((row) => ({
            ...toListItem(row, accuracies.get(row.id) ?? null),
            next_steps: opnameListNextSteps(opnameNextStepSnapshot(row), actor, scope, today),
        })),
        total, page: query.page, take, query,
        view_counts: { my_tasks: myTasksTotal },
    };
};

export const detail = async (slug: string, scope: WarehouseScope, actor: OpnameActor): Promise<ResponseStockOpnameDTO> => {
    const row = await prisma.stockOpname.findFirst({ where: scopedOpnameWhere(slug, scope), include: opnameInclude });
    if (!row) throw opnameNotFound();
    // C7: every open step of the opname for this actor.
    return { ...(await loadDetail(prisma, row.id)), next_steps: opnameNextSteps(opnameNextStepSnapshot(row), actor, scope, jakartaToday().today) };
};

type ItemPageRow = {
    id: string; entity_type: MovementEntityType; entity_id: string; system_qty: Prisma.Decimal; counted_qty: Prisma.Decimal | null;
    counted_at: Date | null; code: string; name: string; total: number;
};

// Sort columns come from this map, never from the request (D05).
const ITEM_SORT_SQL = { code: Prisma.raw("code"), name: Prisma.raw("name") } as const;

const likeEscape = (value: string): string => value.replace(/[\\%_]/g, (char) => `\\${char}`);

// The list needs the computed result for `outside_only` and the percent sort, unless the result is hidden (BR10): then both are ignored.
const needsResult = (query: QueryStockOpnameItemDTO, hidden: boolean): boolean =>
    !hidden && (query.outside_only === true || query.sortBy === "difference_pct");

// Percent order: an undefined percent (system 0, or no count) counts as the largest, so it comes last on asc and first on desc.
const percentOrder = (order: "asc" | "desc"): Prisma.Sql => (order === "desc" ? Prisma.sql`result.pct DESC NULLS FIRST` : Prisma.sql`result.pct ASC NULLS LAST`);

// Code and name live in finish_goods and raw_materials, so one statement joins both by entity_type, filters, sorts,
// pages, and counts (window). A page beyond the end has no row to carry the total: it reads the count once (D09).
// `outside_only` and the percent sort run in the same statement through `itemResultJoinSql`, before LIMIT and OFFSET (S22).
async function listItemsPage(opnameId: string, query: QueryStockOpnameItemDTO, tolerancePct: Prisma.Decimal, hidden: boolean) {
    const { skip, take } = GetPagination(query.page, query.take);
    const needle = query.search ? `%${likeEscape(query.search)}%` : null;
    const ranked = needsResult(query, hidden);
    const sort = ITEM_SORT_SQL[query.sortBy === "name" ? "name" : "code"];
    const direction = query.sortOrder === "desc" ? Prisma.sql`DESC` : Prisma.sql`ASC`;
    // The unique id ends the order, so a page boundary never repeats or skips an item.
    const order = ranked && query.sortBy === "difference_pct"
        ? Prisma.sql`${percentOrder(query.sortOrder)}, identity.code ASC, item.entity_type ASC, item.id ASC`
        : Prisma.sql`${sort} ${direction}, identity.code ASC, item.entity_type ASC, item.id ASC`;
    const filtered = Prisma.sql`
        FROM stock_opname_items AS item
        LEFT JOIN finish_goods AS fg ON item.entity_type = 'FG'::"MovementEntityType" AND fg.id = item.entity_id
        LEFT JOIN raw_materials AS rm ON item.entity_type = 'RM'::"MovementEntityType" AND rm.id = item.entity_id
        CROSS JOIN LATERAL (SELECT COALESCE(fg.code, rm.barcode, '') AS code, COALESCE(fg.name, rm.name, '') AS name) AS identity
        ${ranked ? itemResultJoinSql(Prisma.sql`item.system_qty`, Prisma.sql`item.counted_qty`, tolerancePct) : Prisma.empty}
        WHERE item.stock_opname_id = ${opnameId}::uuid
          ${needle === null ? Prisma.empty : Prisma.sql`AND (identity.code ILIKE ${needle} OR identity.name ILIKE ${needle})`}
          ${query.uncounted_only ? Prisma.sql`AND item.counted_qty IS NULL` : Prisma.empty}
          ${ranked && query.outside_only ? Prisma.sql`AND result.outside` : Prisma.empty}
    `;
    const rows = await prisma.$queryRaw<ItemPageRow[]>`
        SELECT item.id, item.entity_type, item.entity_id, item.system_qty, item.counted_qty, item.counted_at,
               identity.code, identity.name, (COUNT(*) OVER ())::int AS total
        ${filtered}
        ORDER BY ${order}
        LIMIT ${take} OFFSET ${skip}
    `;
    let total = rows[0]?.total ?? 0;
    if (rows.length === 0 && skip > 0) {
        const [counted] = await prisma.$queryRaw<Array<{ total: number }>>`SELECT COUNT(*)::int AS total ${filtered}`;
        total = counted?.total ?? 0;
    }
    return {
        items: rows.map((row) => toItemResponse(row, { code: row.code, name: row.name }, tolerancePct, hidden)),
        total, page: query.page, take, query,
    };
}

// ─── ITEM lines (S7c2, BR64) ─────────────────────────────────────────────
type ItemLinePageRow = ItemLineRow & { total: number };
type ItemLineSort = "group" | "sku" | "name";

const itemDirection = (order: "asc" | "desc") => (order === "desc" ? Prisma.sql`DESC` : Prisma.sql`ASC`);

// Sort keys map to fixed ORDER BY fragments, never to request text (D05). `group` is the order of the item stock lists.
const ITEM_LINE_ORDER: Record<ItemLineSort, (order: "asc" | "desc") => Prisma.Sql> = {
    group: itemStockGroupOrder,
    sku: (order) => Prisma.sql`i.sku ${itemDirection(order)}, i.id ASC`,
    name: (order) => Prisma.sql`i.name ${itemDirection(order)}, i.sku ASC, i.id ASC`,
};

/** The SQL key of an ITEM list: `group` is the default (ARC decision 4); `code` is the LEGACY key and reads as `sku`; the percent sort reads the group order first. */
const itemLineSort = (sortBy: QueryStockOpnameItemDTO["sortBy"]): ItemLineSort =>
    sortBy === "sku" || sortBy === "name" ? sortBy : sortBy === "code" ? "sku" : "group";

const ITEM_LINE_COLUMNS = Prisma.sql`
    line.id, line.item_id, line.item_type, i.sku, i.name, line.system_qty, line.counted_qty, line.initial_counted_qty, line.counted_at`;

// One statement joins the lines, the items, and the group joins; the item identity is read here and never copied (data.md).
// With `ranked`, the join `result` (`itemResultJoinSql`) and `AND result.outside` apply the result rules before the page (S22).
const itemLineFrom = (opnameId: string, query: QueryStockOpnameItemDTO, ranked: boolean, tolerancePct: Prisma.Decimal) => {
    const needle = query.search ? `%${likeEscape(query.search)}%` : null;
    return Prisma.sql`
        FROM stock_opname_items AS line
        JOIN items AS i ON i.id = line.item_id
        ${ITEM_STOCK_GROUP_JOINS}
        ${ranked ? itemResultJoinSql(Prisma.sql`line.system_qty`, Prisma.sql`line.counted_qty`, tolerancePct) : Prisma.empty}
        WHERE line.stock_opname_id = ${opnameId}::uuid
          ${needle === null ? Prisma.empty : Prisma.sql`AND (i.sku ILIKE ${needle} OR i.name ILIKE ${needle})`}
          ${query.uncounted_only ? Prisma.sql`AND line.counted_qty IS NULL` : Prisma.empty}
          ${ranked && query.outside_only ? Prisma.sql`AND result.outside` : Prisma.empty}
    `;
};

// Filters, sorts, pages, and counts (window) in one statement. A page beyond the end has no row to carry the total: it reads the count once (D09).
// The percent sort reads the group order after the percent, so ties keep the group order, whatever the direction.
async function listItemLinesPage(opnameId: string, query: QueryStockOpnameItemDTO, tolerancePct: Prisma.Decimal, hidden: boolean) {
    const { skip, take } = GetPagination(query.page, query.take);
    const ranked = needsResult(query, hidden);
    const from = itemLineFrom(opnameId, query, ranked, tolerancePct);
    const order = ranked && query.sortBy === "difference_pct"
        ? Prisma.sql`${percentOrder(query.sortOrder)}, ${ITEM_LINE_ORDER.group("asc")}`
        : ITEM_LINE_ORDER[itemLineSort(query.sortBy)](query.sortOrder);
    const rows = await prisma.$queryRaw<ItemLinePageRow[]>`
        SELECT ${ITEM_LINE_COLUMNS}, (COUNT(*) OVER ())::int AS total
        ${from}
        ORDER BY ${order}
        LIMIT ${take} OFFSET ${skip}
    `;
    let total = rows[0]?.total ?? 0;
    if (rows.length === 0 && skip > 0) {
        const [counted] = await prisma.$queryRaw<Array<{ total: number }>>`SELECT COUNT(*)::int AS total ${from}`;
        total = counted?.total ?? 0;
    }
    return { items: rows.map((row) => toItemLineResponse(row, tolerancePct, hidden)), total, page: query.page, take, query };
}

// A LEGACY list has no `group` or `sku` order: both read as `code`, and a request without `sortBy` sorts by code (ARC decision 4, A30).
const legacySortBy = (sortBy: QueryStockOpnameItemDTO["sortBy"]): "code" | "name" | "difference_pct" =>
    sortBy === "name" || sortBy === "difference_pct" ? sortBy : "code";

export const listItems = async (
    slug: string,
    query: QueryStockOpnameItemDTO,
    scope: WarehouseScope,
): Promise<PaginatedResponse<ResponseStockOpnameItemDTO, QueryStockOpnameItemDTO>> => {
    const opname = await prisma.stockOpname.findFirst({
        where: scopedOpnameWhere(slug, scope),
        select: { id: true, stock_domain: true, status: true, count_round: true, finished_at: true, tolerance_pct: true },
    });
    if (!opname) throw opnameNotFound();
    const hidden = isResultHidden(opname);
    if (opname.stock_domain === "ITEM") {
        const itemQuery: QueryStockOpnameItemDTO = { ...query, sortBy: query.sortBy ?? "group" };
        // outside_only and the percent sort are ignored while the result is hidden (BR10).
        return listItemLinesPage(opname.id, itemQuery, opname.tolerance_pct, hidden);
    }
    return listItemsPage(opname.id, { ...query, sortBy: legacySortBy(query.sortBy) }, opname.tolerance_pct, hidden);
};

export const picOptions = async (query: QueryStockOpnamePicOptionDTO, scope: WarehouseScope): Promise<ResponseStockOpnamePicOptionDTO[]> => {
    const warehouse = await prisma.warehouse.findFirst({
        where: { AND: [{ slug: query.warehouse }, { deleted_at: null }, warehouseScopeWhere(scope)] },
        select: { slug: true, stock_role: true },
    });
    if (!warehouse) throw warehouseNotFound();
    if (!isOpnameWarehouseRole(warehouse.stock_role)) return [];
    const accounts = await prisma.account.findMany({
        where: {
            AND: [
                picEligibleWhere(warehouse.slug),
                ...(query.search ? [{ OR: [
                    { email: { contains: query.search, mode: "insensitive" as const } },
                    { user: { first_name: { contains: query.search, mode: "insensitive" as const } } },
                    { user: { last_name: { contains: query.search, mode: "insensitive" as const } } },
                ] }] : []),
            ],
        },
        select: { id: true, email: true, user: { select: { first_name: true, last_name: true } } },
        orderBy: { email: "asc" },
        take: PIC_OPTIONS_MAX,
    });
    return accounts.map((account) => ({ id: account.id, name: accountName(account), email: account.email }));
};
