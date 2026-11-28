import { Prisma, type MovementEntityType } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { ValidationError } from "../../../../../lib/errors.js";
import { isPrismaUniqueErrorOn } from "../../../../../lib/prisma-errors.js";
import { nextStockDocumentNumber } from "../../../../../lib/stock-document-number.js";
import { stockRequestHash } from "../../../../../lib/stock-ledger.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../../types/index.js";
import { warehouseScopeWhere, type WarehouseScope } from "../../warehouse.shared.js";
import {
    ACTIVE_STATUSES, accountName, identityKey, idempotencyConflict, isResultHidden, itemResult, jakartaToday, loadDetail, loadItemIdentities,
    loadListAccuracies, lockOpname, monthText, opnameInclude, opnameMyTasksWhere, opnameNextStepSnapshot, opnameNextSteps, opnameNotFound,
    periodFits, pjEligibleWhere, pjInvalid, scopedOpnameWhere, statusConflict, toDay, toItemResponse, toListItem, toMonth, warehouseInvalid,
    warehouseNotFound, type OpnameActor, type OpnameClient,
} from "../stock-opname.shared.js";
import type {
    QueryStockOpnameDTO, QueryStockOpnameItemDTO, QueryStockOpnamePjOptionDTO, RequestCreateStockOpnameDTO,
    RequestUpdateStockOpnameDTO, ResponseStockOpnameDTO, ResponseStockOpnameItemDTO, ResponseStockOpnameListItemDTO,
    ResponseStockOpnamePjOptionDTO,
} from "./plan.schema.js";

export type CreateStockOpnameResult = { opname: ResponseStockOpnameDTO; replayed: boolean };

const PJ_OPTIONS_MAX = 50;

const periodInvalid = () => new ValidationError("Periode stok harus bulan jadwal atau bulan berikutnya", [{ path: ["stock_period"], message: "Periode stok harus bulan jadwal atau bulan berikutnya" }]);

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
        actor_id: actor.id, warehouse_slug: data.warehouse_slug, scheduled_on: data.scheduled_on,
        stock_period: data.stock_period, pj_account_id: data.pj_account_id,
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
            if (!periodFits(data.scheduled_on.slice(0, 7), data.stock_period)) throw periodInvalid();
            await assertPjEligible(tx, data.pj_account_id, warehouse.slug);
            // Inside the transaction: a refused or replayed create gives its number back (no gap).
            const documentNumber = await nextStockDocumentNumber("SO", tx);
            const created = await tx.stockOpname.create({
                data: {
                    slug: documentNumber.toLowerCase(),
                    document_number: documentNumber,
                    warehouse_id: warehouse.id,
                    scheduled_on: toDay(data.scheduled_on),
                    stock_period: toMonth(data.stock_period),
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
        if (opname.status !== "PLANNED") throw statusConflict("Rencana hanya dapat diubah sebelum Mulai hitung");
        const scheduledOn = data.scheduled_on ?? opname.scheduled_on.toISOString().slice(0, 10);
        const stockPeriod = data.stock_period ?? monthText(opname.stock_period);
        // The checks of create run against the merged values: a change of one field must still fit the other (BR3).
        if (!periodFits(scheduledOn.slice(0, 7), stockPeriod)) throw periodInvalid();
        if (data.pj_account_id !== undefined) await assertPjEligible(tx, data.pj_account_id, opname.warehouse.slug);
        await tx.stockOpname.update({
            where: { id: opname.id },
            data: {
                ...(data.scheduled_on !== undefined && { scheduled_on: toDay(data.scheduled_on) }),
                ...(data.stock_period !== undefined && { stock_period: toMonth(data.stock_period) }),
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
            next_steps: opnameNextSteps(opnameNextStepSnapshot(row), actor, scope, today).filter((step) => step.can_act),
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
    const rows = await prisma.stockOpnameItem.findMany({
        where: { stock_opname_id: opnameId },
        select: { id: true, entity_type: true, entity_id: true, system_qty: true, counted_qty: true, counted_at: true },
    });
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

export const listItems = async (
    slug: string,
    query: QueryStockOpnameItemDTO,
    scope: WarehouseScope,
): Promise<PaginatedResponse<ResponseStockOpnameItemDTO, QueryStockOpnameItemDTO>> => {
    const opname = await prisma.stockOpname.findFirst({
        where: scopedOpnameWhere(slug, scope),
        select: { id: true, status: true, count_round: true, finished_at: true, tolerance_pct: true },
    });
    if (!opname) throw opnameNotFound();
    const hidden = isResultHidden(opname);
    // outside_only and the percent sort are ignored while the result is hidden (BR10).
    const needsResult = !hidden && (query.outside_only || query.sortBy === "difference_pct");
    return needsResult
        ? listItemsInMemory(opname.id, query, opname.tolerance_pct)
        : listItemsPage(opname.id, query, opname.tolerance_pct, hidden);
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
