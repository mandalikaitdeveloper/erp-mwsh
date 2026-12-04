import { Prisma, type MovementEntityType } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { isPrismaUniqueErrorOn } from "../../../../../lib/prisma-errors.js";
import { nextStockDocumentNumber } from "../../../../../lib/stock-document-number.js";
import { stockRequestHash } from "../../../../../lib/stock-ledger.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../../types/index.js";
import { ITEM_STOCK_GROUP_JOINS, itemStockGroupOrder } from "../../item-stock/stock/stock-read.shared.js";
import { warehouseScopeWhere, type WarehouseScope } from "../../warehouse.shared.js";
import {
    ACTIVE_STATUSES, accountName, domainInvalid, identityKey, idempotencyConflict, isResultHidden, itemResult, jakartaToday, legacyLines, loadDetail,
    loadItemIdentities, loadListAccuracies, lockOpname, opnameInclude, opnameListNextSteps, opnameMyTasksWhere, opnameNextStepSnapshot, opnameNextSteps, opnameNotFound,
    pjEligibleWhere, pjInvalid, scopedOpnameWhere, statusConflict, toDay, toItemLineResponse, toItemResponse, toListItem, toMonth, warehouseInvalid,
    warehouseNotFound, type ItemLineRow, type OpnameActor, type OpnameClient,
} from "../stock-opname.shared.js";
import type {
    QueryStockOpnameDTO, QueryStockOpnameItemDTO, QueryStockOpnamePjOptionDTO, RequestCreateStockOpnameDTO,
    RequestUpdateStockOpnameDTO, ResponseStockOpnameDTO, ResponseStockOpnameItemDTO, ResponseStockOpnameListItemDTO,
    ResponseStockOpnamePjOptionDTO,
} from "./plan.schema.js";

export type CreateStockOpnameResult = { opname: ResponseStockOpnameDTO; replayed: boolean };

const PJ_OPTIONS_MAX = 50;

// BR2: the PJ is an ACTIVE Account with the write key that reads the Warehouse.
async function assertPjEligible(client: OpnameClient, accountId: string, warehouseSlug: string): Promise<void> {
    const eligible = await client.account.count({ where: { AND: [{ id: accountId }, pjEligibleWhere(warehouseSlug)] } });
    if (eligible === 0) throw pjInvalid();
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
        actor_id: actor.id, warehouse_slug: data.warehouse_slug, scheduled_on: data.scheduled_on, pj_account_id: data.pj_account_id,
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
            if (warehouse.deleted_at || warehouse.stock_role !== "STANDARD") throw warehouseInvalid();
            await assertPjEligible(tx, data.pj_account_id, warehouse.slug);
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
                    pj_account_id: data.pj_account_id,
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
        if (data.pj_account_id !== undefined) await assertPjEligible(tx, data.pj_account_id, opname.warehouse.slug);
        await tx.stockOpname.update({
            where: { id: opname.id },
            data: {
                ...(data.scheduled_on !== undefined && { scheduled_on: toDay(data.scheduled_on) }),
                ...(data.pj_account_id !== undefined && { pj_account_id: data.pj_account_id }),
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

// Code and name live in finish_goods and raw_materials, so one statement joins both by entity_type, filters, sorts,
// pages, and counts (window). A page beyond the end has no row to carry the total: it reads the count once (D09).
async function listItemsPage(opnameId: string, query: QueryStockOpnameItemDTO, tolerancePct: Prisma.Decimal, hidden: boolean) {
    const { skip, take } = GetPagination(query.page, query.take);
    const needle = query.search ? `%${likeEscape(query.search)}%` : null;
    const sort = ITEM_SORT_SQL[query.sortBy === "name" ? "name" : "code"];
    const direction = query.sortOrder === "desc" ? Prisma.sql`DESC` : Prisma.sql`ASC`;
    const filtered = Prisma.sql`
        FROM stock_opname_items AS item
        LEFT JOIN finish_goods AS fg ON item.entity_type = 'FG'::"MovementEntityType" AND fg.id = item.entity_id
        LEFT JOIN raw_materials AS rm ON item.entity_type = 'RM'::"MovementEntityType" AND rm.id = item.entity_id
        CROSS JOIN LATERAL (SELECT COALESCE(fg.code, rm.barcode, '') AS code, COALESCE(fg.name, rm.name, '') AS name) AS identity
        WHERE item.stock_opname_id = ${opnameId}::uuid
          ${needle === null ? Prisma.empty : Prisma.sql`AND (identity.code ILIKE ${needle} OR identity.name ILIKE ${needle})`}
          ${query.uncounted_only ? Prisma.sql`AND item.counted_qty IS NULL` : Prisma.empty}
    `;
    const rows = await prisma.$queryRaw<ItemPageRow[]>`
        SELECT item.id, item.entity_type, item.entity_id, item.system_qty, item.counted_qty, item.counted_at,
               identity.code, identity.name, (COUNT(*) OVER ())::int AS total
        ${filtered}
        ORDER BY ${sort} ${direction}, identity.code ASC, item.entity_type ASC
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

// difference_pct and outside_only need the computed result, which SQL does not hold. They read the items of one
// opname (one Warehouse, a few hundred rows) and the names once per type, then filter, sort, and page in memory.
async function listItemsInMemory(opnameId: string, query: QueryStockOpnameItemDTO, tolerancePct: Prisma.Decimal) {
    const rows = legacyLines(await prisma.stockOpnameItem.findMany({
        where: { stock_opname_id: opnameId },
        select: { id: true, entity_type: true, entity_id: true, system_qty: true, counted_qty: true, counted_at: true },
    }));
    const identities = await loadItemIdentities(prisma, rows);
    const needle = query.search?.toLowerCase();
    const selected = rows
        .map((row) => ({ row, response: toItemResponse(row, identities.get(identityKey(row)), tolerancePct, false) }))
        .filter(({ row, response }) =>
            (!needle || response.code.toLowerCase().includes(needle) || response.name.toLowerCase().includes(needle))
            && (!query.uncounted_only || row.counted_qty === null)
            && (!query.outside_only || (row.counted_qty !== null && !itemResult(row.system_qty, row.counted_qty, tolerancePct).within_tolerance)));
    const direction = query.sortOrder === "desc" ? -1 : 1;
    // An undefined percent (system 0) counts as the largest.
    const pct = (value: number | null) => value ?? Number.POSITIVE_INFINITY;
    const byKey = (left: (typeof selected)[number], right: (typeof selected)[number]): number => {
        if (query.sortBy === "name") return left.response.name.localeCompare(right.response.name);
        if (query.sortBy === "code") return left.response.code.localeCompare(right.response.code);
        return pct(left.response.difference_pct) - pct(right.response.difference_pct);
    };
    // The unique id ends the order, so a page boundary never repeats or skips an item.
    selected.sort((left, right) =>
        byKey(left, right) * direction
        || left.response.code.localeCompare(right.response.code)
        || left.response.entity_type.localeCompare(right.response.entity_type)
        || left.row.id.localeCompare(right.row.id));
    const { skip, take } = GetPagination(query.page, query.take);
    return { items: selected.slice(skip, skip + take).map(({ response }) => response), total: selected.length, page: query.page, take, query };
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
const itemLineFrom = (opnameId: string, query: QueryStockOpnameItemDTO) => {
    const needle = query.search ? `%${likeEscape(query.search)}%` : null;
    return Prisma.sql`
        FROM stock_opname_items AS line
        JOIN items AS i ON i.id = line.item_id
        ${ITEM_STOCK_GROUP_JOINS}
        WHERE line.stock_opname_id = ${opnameId}::uuid
          ${needle === null ? Prisma.empty : Prisma.sql`AND (i.sku ILIKE ${needle} OR i.name ILIKE ${needle})`}
          ${query.uncounted_only ? Prisma.sql`AND line.counted_qty IS NULL` : Prisma.empty}
    `;
};

// Sorts, pages, and counts (window) in one statement. A page beyond the end has no row to carry the total: it reads the count once (D09).
async function listItemLinesPage(opnameId: string, query: QueryStockOpnameItemDTO, tolerancePct: Prisma.Decimal, hidden: boolean) {
    const { skip, take } = GetPagination(query.page, query.take);
    const from = itemLineFrom(opnameId, query);
    const rows = await prisma.$queryRaw<ItemLinePageRow[]>`
        SELECT ${ITEM_LINE_COLUMNS}, (COUNT(*) OVER ())::int AS total
        ${from}
        ORDER BY ${ITEM_LINE_ORDER[itemLineSort(query.sortBy)](query.sortOrder)}
        LIMIT ${take} OFFSET ${skip}
    `;
    let total = rows[0]?.total ?? 0;
    if (rows.length === 0 && skip > 0) {
        const [counted] = await prisma.$queryRaw<Array<{ total: number }>>`SELECT COUNT(*)::int AS total ${from}`;
        total = counted?.total ?? 0;
    }
    return { items: rows.map((row) => toItemLineResponse(row, tolerancePct, hidden)), total, page: query.page, take, query };
}

// outside_only and the percent sort need the computed result, which SQL does not hold. They read the lines of one opname (one
// Warehouse) in the group order, filter and page in memory, and sort by percent with a stable sort: ties keep the group order.
async function listItemLinesInMemory(opnameId: string, query: QueryStockOpnameItemDTO, tolerancePct: Prisma.Decimal) {
    const baseOrder = query.sortBy === "difference_pct" ? ITEM_LINE_ORDER.group("asc") : ITEM_LINE_ORDER[itemLineSort(query.sortBy)](query.sortOrder);
    const rows = await prisma.$queryRaw<ItemLineRow[]>`
        SELECT ${ITEM_LINE_COLUMNS}
        ${itemLineFrom(opnameId, query)}
        ORDER BY ${baseOrder}
    `;
    const selected = rows
        .map((row) => toItemLineResponse(row, tolerancePct, false))
        .filter((line) => !query.outside_only || (line.counted_qty !== null && line.within_tolerance === false));
    if (query.sortBy === "difference_pct") {
        const direction = query.sortOrder === "desc" ? -1 : 1;
        // An undefined percent (system 0) counts as the largest.
        const pct = (value: number | null) => value ?? Number.POSITIVE_INFINITY;
        selected.sort((left, right) => direction * (pct(left.difference_pct) - pct(right.difference_pct)));
    }
    const { skip, take } = GetPagination(query.page, query.take);
    return { items: selected.slice(skip, skip + take), total: selected.length, page: query.page, take, query };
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
        return !hidden && (itemQuery.outside_only || itemQuery.sortBy === "difference_pct")
            ? listItemLinesInMemory(opname.id, itemQuery, opname.tolerance_pct)
            : listItemLinesPage(opname.id, itemQuery, opname.tolerance_pct, hidden);
    }
    const legacyQuery: QueryStockOpnameItemDTO = { ...query, sortBy: legacySortBy(query.sortBy) };
    const needsResult = !hidden && (legacyQuery.outside_only || legacyQuery.sortBy === "difference_pct");
    return needsResult
        ? listItemsInMemory(opname.id, legacyQuery, opname.tolerance_pct)
        : listItemsPage(opname.id, legacyQuery, opname.tolerance_pct, hidden);
};

export const pjOptions = async (query: QueryStockOpnamePjOptionDTO, scope: WarehouseScope): Promise<ResponseStockOpnamePjOptionDTO[]> => {
    const warehouse = await prisma.warehouse.findFirst({
        where: { AND: [{ slug: query.warehouse }, { deleted_at: null }, warehouseScopeWhere(scope)] },
        select: { slug: true, stock_role: true },
    });
    if (!warehouse) throw warehouseNotFound();
    if (warehouse.stock_role !== "STANDARD") return [];
    const accounts = await prisma.account.findMany({
        where: {
            AND: [
                pjEligibleWhere(warehouse.slug),
                ...(query.search ? [{ OR: [
                    { email: { contains: query.search, mode: "insensitive" as const } },
                    { user: { first_name: { contains: query.search, mode: "insensitive" as const } } },
                    { user: { last_name: { contains: query.search, mode: "insensitive" as const } } },
                ] }] : []),
            ],
        },
        select: { id: true, email: true, user: { select: { first_name: true, last_name: true } } },
        orderBy: { email: "asc" },
        take: PJ_OPTIONS_MAX,
    });
    return accounts.map((account) => ({ id: account.id, name: accountName(account), email: account.email }));
};
