import { Prisma, type MovementEntityType, type StockTransferStatus } from "@prisma/client";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../../config/prisma.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { nextStockDocumentNumber } from "../../../../lib/stock-document-number.js";
import { changeItemStockReservations, lockItemStockItems, type ItemStockReservationEntry } from "../../../../lib/item-stock-ledger.js";
import type {
    RequestStockTransferReservationReductionDTO,
    ResponseStockTransferEventDetailDTO,
    QueryStockTransferPrintDTO,
    ResponseStockTransferPrintDataDTO,
    RequestStockTransferPrepareDTO,
    RequestStockTransferOutletReceiptDTO,
    RequestStockTransferReceiptDTO,
    RequestStockTransferResolutionDTO,
    QueryStockTransferDTO,
    QueryStockTransferItemOptionDTO,
    QueryStockTransferWarehouseOptionDTO,
    QueryStockTransferOutletItemOptionDTO,
    QueryStockTransferOutletWarehouseOptionDTO,
    RequestStockTransferActionDTO,
    RequestStockTransferDTO,
    ResponseStockTransferDTO,
    ResponseStockTransferItemOptionDTO,
    ResponseStockTransferListDTO,
    ResponseStockTransferDestinationOptionDTO,
    ResponseStockTransferOutletItemOptionDTO,
    ResponseStockTransferOutletWarehouseOptionDTO,
    StockTransferLineInputDTO,
} from "./transfer.schema.js";
import { BadRequestError, ValidationError } from "../../../../lib/errors.js";
import { ResponseStockTransferSchema } from "./transfer.schema.js";
import { NEXT_STEP_INCLUDE, myTasksWhere, nextStepEnds, transferNextSteps } from "./internal/transfer-next-steps.shared.js";
import {
    assertItemSubmittable, assertItemWarehouseUsable, assertNoRaiseOnShortKey, assertNotHeld, assertPreparedWithinReserved, conditionInvalid, conditionOf, domainInvalid,
    heldTransferIds, itemLineRows, itemOptionRows, keepReducedReservations, lineShortages, lockAndCheckItemEnds, lockAndCheckReturEnds, locationFields, outletItemOptionRows,
    postItemMoves, postItemOutletReceipt, postItemReturSend, postItemSend, releaseItemReservations, replaceItemLines, reservationEntries, resolveItemLines, sourceLocationOf,
    type ItemDestination, type ItemLocation,
} from "./internal/transfer-item.shared.js";
import {
    DETAIL_INCLUDE, END_INCLUDE, STATUS_GROUPS, assertVersion, assertWarehousesUsable, detailActorIds, dec, groupOfStatus,
    loadActorNames, lockIdempotencyKey, lockTransfer, lockWarehouses, mapDetail, mapHeader, quantityInvalid,
    reasonRequired, pendingExists, resolveActor, serverPeriod, stateInvalid, transferNotFound, transferIdempotency, transferInvalid,
    assertSupplyRoute, assertTransferSide, assertWarehouseKey, assertOutletKey, scopeOfActor, slugInScope, transferVisibleWhere, type TransferSide, type TransferStepAccess,
    findReplay, storeResponse, writeEvent, assertLineInputs, assertWarehouseUsable, bumpCounters, decideReceipt, decideResolution, insertReceipt,
    insertResolution, isClosed, lineOf, loadLines, markSent, postMoves, preparedTotal, preparerIds, readPolicySwitches,
    receiptCheckerIds, savePrepared, actorInvalid, systemWarehouseId, takeSharedPolicyLock, freeQty,
    type StockMove, type ItemSums, type LineRow, type LockedTransfer, type ResolvedActor, type TransferActor, type TransferClient,
    type TransferIdempotency, UNSENT_STATUSES, activeOpnamesAt, assertNotFrozen, frozenSidesOf, OUTLET_TRANSFER_KEY,
    assertOutletUsable, lockAndCheckSuppliedOutlet, lockOutlets, requireDestinationWarehouse, requireSourceOutlet, requireSourceWarehouse, requireWarehouseId, returStepRefused,
    transferScopeWhere, warehouseIdsOf, type WarehouseSourceTransfer,
} from "./internal/transfer.shared.js";

// Warehouse transfer (docs/modules/warehouse/transfer/). Every write is one transaction: locks, guard,
// effect, and the event row with the idempotency record (S11, D12, D14).

const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 } as const;

// ─── Reads ───────────────────────────────────────────────────────────────────
async function loadDetail(client: TransferClient | typeof prisma, where: Prisma.StockTransferWhereUniqueInput): Promise<ResponseStockTransferDTO> {
    const row = await client.stockTransfer.findUnique({ where, include: DETAIL_INCLUDE });
    if (!row) throw transferInvalid("Transfer stok tidak ditemukan");
    const names = await loadActorNames(client, detailActorIds(row));
    return mapDetail(row, names);
}

const isFrozen = (warehouseId: string | null, active: ReadonlyMap<string, unknown>): boolean => warehouseId !== null && active.has(warehouseId);

/**
 * Detail of a transfer by slug: lines, receipts, outcomes, and history. Two queries. A transfer outside the scope is a 404 (BR31). A holder of
 * only the outlet read key sees a transfer with an outlet end, and gets 404 for any other (BR85).
 */
export const detail = async (slug: string, actor: TransferActor): Promise<ResponseStockTransferDTO> => {
    const row = await prisma.stockTransfer.findFirst({ where: { AND: [{ slug }, transferVisibleWhere(actor)] }, include: DETAIL_INCLUDE });
    if (!row) throw transferNotFound();
    // An outlet end has no hold and no freeze (BR86): only a Warehouse source has a reservation to hold.
    const sourceWarehouseId = row.source_warehouse_id;
    const [names, shortages, active] = await Promise.all([
        loadActorNames(prisma, detailActorIds(row)),
        row.stock_domain === "ITEM" && sourceWarehouseId !== null ? lineShortages(prisma, { source_warehouse_id: sourceWarehouseId }, row.items) : Promise.resolve(new Map<string, number>()),
        activeOpnamesAt(prisma, warehouseIdsOf(row)),
    ]);
    const held = row.stock_domain === "ITEM" && (UNSENT_STATUSES as readonly StockTransferStatus[]).includes(row.status) && shortages.size > 0;
    const base = mapDetail(row, names);
    // Every open step of the document (C5), from the rows that the detail already loaded. A blocked step stays, with its reason.
    return {
        ...base,
        held,
        frozen_sides: frozenSidesOf(row, active),
        items: base.items?.map((line) => ({ ...line, shortage_qty: shortages.get(line.id) ?? 0 })),
        next_steps: transferNextSteps({ ...row, ...nextStepEnds(row), held, source_frozen: isFrozen(row.source_warehouse_id, active), destination_frozen: isFrozen(row.destination_warehouse_id, active) }, actor),
    };
};

// `has_outlet_end` (ARC fix 2): true keeps a transfer with an outlet source or destination, false keeps one with no outlet end.
// It is its own `AND` member, because the `outlet` filter below already owns the `OR` key of its member.
const outletEndWhere = (hasOutletEnd: boolean | undefined): Prisma.StockTransferWhereInput[] => {
    if (hasOutletEnd === undefined) return [];
    return [hasOutletEnd
        ? { OR: [{ source_outlet_id: { not: null } }, { destination_outlet_id: { not: null } }] }
        : { source_outlet_id: null, destination_outlet_id: null }];
};

// The scope condition is its own `AND` member, so no filter of the query can widen it (BR31, AB13).
const listWhere = (query: QueryStockTransferDTO, actor: TransferActor): Prisma.StockTransferWhereInput => ({
    AND: [
        transferVisibleWhere(actor),
        ...outletEndWhere(query.has_outlet_end),
        {
            ...(query.search && { document_number: { contains: query.search, mode: "insensitive" } }),
            ...(query.entity_type && { entity_type: query.entity_type }),
            ...(query.source_warehouse && { source_warehouse: { slug: query.source_warehouse } }),
            ...(query.destination_warehouse && { destination_warehouse: { slug: query.destination_warehouse } }),
            // S7f: the outlet at either end, and the direction of the outlet end: SHIPMENT goes to an outlet, RETURN comes from one.
            ...(query.outlet && { OR: [{ source_outlet: { slug: query.outlet } }, { destination_outlet: { slug: query.outlet } }] }),
            ...(query.direction === "SHIPMENT" && { destination_outlet_id: { not: null } }),
            ...(query.direction === "RETURN" && { source_outlet_id: { not: null } }),
        },
    ],
});

const emptyCounts = (): ResponseStockTransferListDTO["group_counts"] =>
    ({ draft: 0, preparing: 0, pending_approval: 0, ready_to_send: 0, in_transit: 0, completed: 0, cancelled: 0 });

/**
 * List with the count per status group for the other filters. Queries (constant, no loop): the page, its
 * total, the grouped status counts, the grouped line sums of the page, and the actor names (D09, N10).
 */
export const list = async (query: QueryStockTransferDTO, actor: TransferActor): Promise<ResponseStockTransferListDTO> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const base = listWhere(query, actor);
    // The Perlu Tindakan Saya filter (BR16): the same conditions as the detail steps, in one `where` (N3).
    // It starts with the batch (SEC-1). Only the page and its total wait for it, and only for `my_tasks`.
    const myTasks = myTasksWhere(prisma, actor);
    const groupFilter = async (): Promise<Prisma.StockTransferWhereInput> => {
        if (query.status_group === undefined) return base;
        const filter = query.status_group === "my_tasks" ? await myTasks : { status: { in: [...STATUS_GROUPS[query.status_group]] } };
        return { AND: [base, filter] };
    };
    const where = groupFilter();

    const [pageRows, total, grouped, myTasksTotal] = await Promise.all([
        where.then((filter) => prisma.stockTransfer.findMany({
            where: filter, skip, take,
            orderBy: [{ [query.sortBy]: query.sortOrder }, { id: "asc" }],
            include: { ...END_INCLUDE, ...NEXT_STEP_INCLUDE },
        })),
        where.then((filter) => prisma.stockTransfer.count({ where: filter })),
        prisma.stockTransfer.groupBy({ by: ["status"], where: base, _count: { _all: true } }),
        myTasks.then((filter) => prisma.stockTransfer.count({ where: { AND: [base, filter] } })),
    ]);
    const rows = pageRows;
    const ids = rows.map((row) => row.id);
    const [sums, names, heldIds, active] = await Promise.all([
        ids.length === 0 ? Promise.resolve([]) : prisma.stockTransferItem.groupBy({
            by: ["transfer_id"], where: { transfer_id: { in: ids } }, _count: { _all: true },
            _sum: { requested_qty: true, prepared_qty: true, sent_qty: true, received_qty: true, returned_qty: true, lost_qty: true },
        }),
        loadActorNames(prisma, rows.flatMap((row) => [row.sent_by_id, row.cancelled_by_id])),
        // S7c2: the hold and the freeze of the whole page, one query each (D09, N5).
        heldTransferIds(prisma, ids),
        activeOpnamesAt(prisma, rows.flatMap(warehouseIdsOf)),
    ]);
    const held = new Set(heldIds);
    const byTransfer = new Map<string, ItemSums>(sums.map((sum) => {
        const s = sum._sum;
        const zero = dec(0);
        const sent = s.sent_qty ?? zero;
        return [sum.transfer_id, {
            count: sum._count._all, requested: s.requested_qty ?? zero, prepared: s.prepared_qty ?? zero, sent,
            open: sent.minus(s.received_qty ?? zero).minus(s.returned_qty ?? zero).minus(s.lost_qty ?? zero),
        }];
    }));
    const group_counts = emptyCounts();
    for (const row of grouped) group_counts[groupOfStatus(row.status)] += row._count._all;
    // C4: the total of the tab; no status group, so the "Semua" sum leaves it out.
    group_counts.my_tasks = myTasksTotal;
    const empty: ItemSums = { count: 0, requested: dec(0), prepared: dec(0), sent: dec(0), open: dec(0) };
    return {
        // C4: a row carries only the steps the actor can take now.
        items: rows.map((row) => ({
            ...mapHeader(row, byTransfer.get(row.id) ?? empty, names),
            held: held.has(row.id),
            next_steps: transferNextSteps({ ...row, ...nextStepEnds(row), held: held.has(row.id), source_frozen: isFrozen(row.source_warehouse_id, active), destination_frozen: isFrozen(row.destination_warehouse_id, active) }, actor)
                .filter((step) => step.can_act),
        })),
        total, page: query.page, take, query, group_counts,
    };
};

/**
 * Warehouses with the STANDARD role for the pickers and filters (BR35, A22). `filter` and `source`: the scope of the
 * actor. `destination`: the Warehouses supplied from the source (route SUPPLY) and the Warehouses that supply the source (route
 * REVERSE, BR71: a REJECT or RETURN only document may use it). A Warehouse with both routes is SUPPLY. An unknown, trashed, or
 * out-of-scope source gives an empty list, and the destinations are not limited by the scope (the maker sees where it may send).
 */
export const warehouseOptions = async (query: QueryStockTransferWarehouseOptionDTO, actor: TransferActor): Promise<ResponseStockTransferDestinationOptionDTO[]> => {
    const scope = scopeOfActor(actor);
    if (query.purpose === "destination") {
        if (query.source_warehouse === undefined || !slugInScope(scope, query.source_warehouse)) return [];
        const supplied = await prisma.warehouseSupply.findMany({
            where: {
                supplier_warehouse: { slug: query.source_warehouse, stock_role: "STANDARD", deleted_at: null },
                warehouse: { stock_role: "STANDARD", deleted_at: null },
            },
            select: { warehouse: { select: { slug: true, name: true, type: true } } },
            orderBy: [{ warehouse: { name: "asc" } }, { warehouse: { slug: "asc" } }],
            take: 500,
        });
        const supplier = await prisma.warehouseSupply.findMany({
            where: {
                warehouse: { slug: query.source_warehouse, stock_role: "STANDARD", deleted_at: null },
                supplier_warehouse: { stock_role: "STANDARD", deleted_at: null },
            },
            select: { supplier_warehouse: { select: { slug: true, name: true, type: true } } },
            take: 500,
        });
        // BR77: the live outlets that the source supplies (any priority). An outlet has no Warehouse type, so `type` is empty.
        const outlets = await prisma.outletWarehouse.findMany({
            where: { warehouse: { slug: query.source_warehouse, stock_role: "STANDARD", deleted_at: null }, outlet: { deleted_at: null } },
            select: { outlet: { select: { slug: true, name: true } } },
            orderBy: [{ outlet: { name: "asc" } }, { outlet: { slug: "asc" } }],
            take: 500,
        });
        const byDestination = new Map<string, ResponseStockTransferDestinationOptionDTO>();
        for (const row of supplier) byDestination.set(row.supplier_warehouse.slug, { ...row.supplier_warehouse, route: "REVERSE" });
        for (const row of supplied) byDestination.set(row.warehouse.slug, { ...row.warehouse, route: "SUPPLY" });
        // The key carries the kind, so an outlet and a Warehouse with the same slug stay apart.
        const outletRows = outlets.map((row): ResponseStockTransferDestinationOptionDTO => ({ slug: row.outlet.slug, name: row.outlet.name, type: [], route: "OUTLET" }));
        return [...byDestination.values(), ...outletRows]
            .sort((a, b) => a.name.localeCompare(b.name) || a.slug.localeCompare(b.slug))
            .slice(0, 500);
    }
    const rows = await prisma.warehouse.findMany({
        where: { stock_role: "STANDARD", deleted_at: null, ...(scope.all ? {} : { slug: { in: scope.slugs } }) },
        select: { slug: true, name: true, type: true },
        orderBy: [{ name: "asc" }, { slug: "asc" }],
        take: 500,
    });
    return rows;
};

/**
 * Items of the item type with GOOD Tersedia at the source Warehouse, from item stock (BR56). Never the old FG or RM stock.
 * The Warehouse lookup, the candidates, and one balance read: the count does not depend on the number of items (D09, F5).
 */
export const itemOptions = async (query: QueryStockTransferItemOptionDTO, actor: TransferActor): Promise<ResponseStockTransferItemOptionDTO[]> => {
    // BR29, A17: a source outside the scope answers like a missing one.
    if (!slugInScope(scopeOfActor(actor), query.source_warehouse_slug)) throw transferInvalid("Gudang asal tidak ditemukan");
    // BR12: the Warehouse type does not have to match the item type of an item document.
    const warehouse = await prisma.warehouse.findFirst({
        where: { slug: query.source_warehouse_slug, deleted_at: null, stock_role: "STANDARD" },
        select: { id: true },
    });
    if (!warehouse) throw transferInvalid("Gudang asal tidak ditemukan");
    // BR71: REJECT and RETURN lines are FG only; a missing stock_condition is GOOD (S7e, api.md → Changed endpoints).
    const condition = query.stock_condition ?? "GOOD";
    if (condition !== "GOOD" && query.entity_type === "RM") throw conditionInvalid();
    return itemOptionRows(prisma, { warehouse_id: warehouse.id, entity_type: query.entity_type, search: query.search, take: query.take, condition });
};

/**
 * The live STANDARD Warehouses that supply one outlet, for the destination of a Retur (BR78, AC149, AC152). The outlet key covers all outlets, so the
 * answer is not limited by a Warehouse scope. An unknown or trashed outlet gives an empty list. One query.
 */
export const outletWarehouseOptions = async (query: QueryStockTransferOutletWarehouseOptionDTO, _actor: TransferActor): Promise<ResponseStockTransferOutletWarehouseOptionDTO[]> => {
    const rows = await prisma.outletWarehouse.findMany({
        where: { outlet: { slug: query.outlet_slug, deleted_at: null }, warehouse: { stock_role: "STANDARD", deleted_at: null } },
        select: { warehouse: { select: { slug: true, name: true, type: true } } },
        orderBy: [{ warehouse: { name: "asc" } }, { warehouse: { slug: "asc" } }],
        take: 500,
    });
    return rows.map((row) => row.warehouse);
};

/** FG items with RETURN Sisa above 0 at the source outlet of a Retur (BR78, BR72). An unknown or trashed outlet answers 400, as a missing source Warehouse does. */
export const outletItemOptions = async (query: QueryStockTransferOutletItemOptionDTO, _actor: TransferActor): Promise<ResponseStockTransferOutletItemOptionDTO[]> => {
    const outlet = await prisma.outlet.findFirst({ where: { slug: query.source_outlet_slug, deleted_at: null }, select: { id: true } });
    if (!outlet) throw transferInvalid("Outlet asal tidak ditemukan");
    return outletItemOptionRows(prisma, { outlet_id: outlet.id, search: query.search, take: query.take });
};

// ─── First result of a write (S11, F2) ───────────────────────────────────────
/** The response of a write: read in its transaction and stored on its event row, so a replay returns it unchanged. */
async function respondWith(tx: TransferClient, idempotency: TransferIdempotency, transferId: string): Promise<ResponseStockTransferDTO> {
    const response = await loadDetail(tx, { id: transferId });
    await storeResponse(tx, idempotency, response);
    return response;
}

/** The stored first response with `replayed: true`. A row without a stored response (written before F2) falls back to the current document. */
async function replayOf(tx: TransferClient, replay: { transfer_id: string; response: Prisma.JsonValue | null }): Promise<ResponseStockTransferDTO> {
    const stored = ResponseStockTransferSchema.safeParse(replay.response);
    return { ...(stored.success ? stored.data : await loadDetail(tx, { id: replay.transfer_id })), replayed: true };
}

// ─── Draft writes ────────────────────────────────────────────────────────────
/** The shared allocator takes the next number of the Jakarta month; its row lock lasts to the commit (A3). */
const issueDocumentNumber = (tx: TransferClient): Promise<string> => nextStockDocumentNumber("TRF", tx, serverPeriod().key);

const requiredOnCreate = (): ValidationError => new ValidationError("Data transfer belum lengkap");

// The request hash covers the lines as the service reads them: a missing condition is GOOD (BR50).
const hashedLines = (items: readonly StockTransferLineInputDTO[]) =>
    items.map((line) => ({ item_id: line.item_id, qty: line.qty, stock_condition: line.stock_condition ?? "GOOD" }));

/** The ends of a draft: a Kiriman (a Warehouse source) or a Retur (an outlet source, a Warehouse destination). */
type DraftEnds =
    | { kind: "SHIPMENT"; source_slug: string; destination: ItemDestination }
    | { kind: "RETURN"; outlet_slug: string; destination_slug: string };

/**
 * The ends of a draft request (S7f). A Kiriman goes from a Warehouse to a Warehouse or an outlet. A Retur goes from an outlet to a Warehouse. The shared
 * schema already refuses a side with both or neither slug; a direct caller gets the same 422. BR79: no outlet to outlet.
 */
function draftEnds(input: Pick<RequestStockTransferDTO, "source_warehouse_slug" | "source_outlet_slug" | "destination_warehouse_slug" | "destination_outlet_slug">): DraftEnds {
    const { source_warehouse_slug, source_outlet_slug, destination_warehouse_slug, destination_outlet_slug } = input;
    if (source_outlet_slug !== undefined) {
        if (destination_outlet_slug !== undefined) throw new BadRequestError("Transfer dari outlet ke outlet tidak diizinkan", "STOCK_TRANSFER_ROUTE_INVALID");
        if (source_warehouse_slug !== undefined || destination_warehouse_slug === undefined) throw requiredOnCreate();
        return { kind: "RETURN", outlet_slug: source_outlet_slug, destination_slug: destination_warehouse_slug };
    }
    if (source_warehouse_slug === undefined || (destination_warehouse_slug === undefined) === (destination_outlet_slug === undefined)) throw requiredOnCreate();
    return {
        kind: "SHIPMENT",
        source_slug: source_warehouse_slug,
        destination: destination_outlet_slug !== undefined ? { kind: "OUTLET", slug: destination_outlet_slug } : { kind: "WAREHOUSE", slug: destination_warehouse_slug! },
    };
}

/** The source and destination fields of the request hash. A Kiriman keeps the keys of S7c1, so a stored replay still matches (S11). */
const endsHash = (ends: DraftEnds) =>
    ends.kind === "RETURN"
        ? { source_outlet_slug: ends.outlet_slug, destination_warehouse_slug: ends.destination_slug }
        : { source_warehouse_slug: ends.source_slug, ...destinationHash(ends.destination) };

/** The ids of the resolved ends of a draft, one shape for both kinds: the source location and the columns of the row. */
type ResolvedDraft = { source: ItemLocation; source_warehouse_id: string | null; source_outlet_id: string | null; destination_warehouse_id: string | null; destination_outlet_id: string | null };

/**
 * Locks and checks the ends of a draft after the replay check, in the lock order of N3 (Warehouses, then outlets). `also` holds the old source
 * Warehouse of an edit and `alsoOutlets` its old source outlet (the lock only; the new ends are the ones checked).
 */
async function lockDraftEnds(
    tx: TransferClient, ends: DraftEnds, entity_type: MovementEntityType, conditions: ReturnType<typeof conditionOf>[],
    also: { warehouse_ids?: readonly string[]; outlet_ids?: readonly string[] } = {},
): Promise<ResolvedDraft> {
    if (ends.kind === "RETURN") {
        const resolved = await lockAndCheckReturEnds(tx, { outlet_slug: ends.outlet_slug, destination_slug: ends.destination_slug, entity_type, conditions }, also.outlet_ids);
        return {
            source: { outlet_id: resolved.outlet_id }, source_warehouse_id: null, source_outlet_id: resolved.outlet_id,
            destination_warehouse_id: resolved.destination_warehouse_id, destination_outlet_id: null,
        };
    }
    const resolved = await lockAndCheckItemEnds(tx, { source_slug: ends.source_slug, destination: ends.destination, entity_type, conditions }, also.warehouse_ids);
    return {
        source: { warehouse_id: resolved.source_id }, source_warehouse_id: resolved.source_id, source_outlet_id: null,
        destination_warehouse_id: resolved.destination_warehouse_id, destination_outlet_id: resolved.destination_outlet_id,
    };
}

/** The destination field of the request hash. A Warehouse destination keeps the key of S7c1, so a stored replay still matches (S11). */
const destinationHash = (destination: ItemDestination): { destination_warehouse_slug: string } | { destination_outlet_slug: string } =>
    destination.kind === "OUTLET" ? { destination_outlet_slug: destination.slug } : { destination_warehouse_slug: destination.slug };

/**
 * Creates an ITEM draft (AC1–AC3, AC101) and reserves its GOOD quantity at the source (BR50). The key lock comes first so
 * identical parallel requests make one document. Then the lock order of N3: Warehouses FOR SHARE, items FOR UPDATE, balances.
 * The reservation comes before the document number, so a refused line takes no number. A refusal rolls back the whole create.
 */
export const create = async (input: RequestStockTransferDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => {
    const { entity_type, items, expected_version, idempotency_key, ...rest } = input;
    const ends = draftEnds(input);
    if (!entity_type || !items || expected_version !== undefined) throw requiredOnCreate();
    if (ends.kind === "RETURN") {
        // BR78, BR85: a Retur starts at an outlet, so it needs the outlet key. The outlet key covers all outlets and a Retur has no source Warehouse scope.
        assertOutletKey(actor);
    } else {
        // BR85: the holder of the outlet key alone never starts a Warehouse step (the route accepts both keys).
        assertWarehouseKey(actor, P.transferWrite);
        // BR29, A17: the scope reads only the token, so a request outside it takes no lock and writes nothing.
        if (!slugInScope(scopeOfActor(actor), ends.source_slug)) throw transferInvalid("Gudang tidak ditemukan");
    }
    const idempotency = transferIdempotency("CREATE", actor, idempotency_key, {
        entity_type, ...endsHash(ends), notes: rest.notes ?? null, items: hashedLines(items),
    });
    return prisma.$transaction(async (tx) => {
        await lockIdempotencyKey(tx, idempotency);
        const replay = await findReplay(tx, idempotency);
        if (replay) return replayOf(tx, replay);

        const resolved = await lockDraftEnds(tx, ends, entity_type, items.map(conditionOf));
        // BR57: a create reserves stock at a Warehouse source, so a frozen source refuses it before any write. An outlet has no freeze (BR86).
        if (resolved.source_warehouse_id !== null) await assertNotFrozen(tx, [resolved.source_warehouse_id]);
        const lines = await resolveItemLines(tx, entity_type, items);
        const entries = reservationEntries({ entity_type, location: resolved.source, lines });
        if (entries.length > 0) await changeItemStockReservations(tx, entries);
        const who = await resolveActor(tx, actor);
        const documentNumber = await issueDocumentNumber(tx);
        const created = await tx.stockTransfer.create({
            data: {
                slug: documentNumber.toLowerCase(), document_number: documentNumber, entity_type, stock_domain: "ITEM", status: "DRAFT",
                source_warehouse_id: resolved.source_warehouse_id, source_outlet_id: resolved.source_outlet_id,
                destination_warehouse_id: resolved.destination_warehouse_id, destination_outlet_id: resolved.destination_outlet_id,
                notes: rest.notes?.trim() || null, created_by_id: actor.id, created_by: actor.email,
            },
            select: { id: true },
        });
        await tx.stockTransferItem.createMany({ data: itemLineRows(created.id, entity_type, lines) });
        await writeEvent(tx, { transfer_id: created.id, action: "CREATE", status_before: null, status_after: "DRAFT", actor: who, idempotency });
        return respondWith(tx, idempotency, created.id);
    }, TX_OPTIONS);
};

// The side and the key of each step (BR85). `warehouse` steps never take an outlet end; the outlet receipt takes only an outlet end.
const P = PERMISSIONS.warehouse;
const STEP = {
    write: { side: "source", key: P.transferWrite },
    prepare: { side: "source", key: P.transferPrepare },
    approveSend: { side: "source", key: P.transferApproveSend },
    send: { side: "source", key: P.transferSend },
    receive: { side: "destination", key: P.transferReceive, ends: "warehouse" },
    approveReceive: { side: "destination", key: P.transferApproveReceive, ends: "warehouse" },
    // The difference is the destination Warehouse's, or the source Warehouse's for a Kiriman to an outlet (BR77).
    recordDifference: { side: "difference", key: P.transferReceive },
    approveLoss: { side: "difference", key: P.transferApproveLoss },
    outletReceive: { side: "destination", key: OUTLET_TRANSFER_KEY, ends: "outlet" },
} as const satisfies Record<string, TransferStepAccess>;

// Runs one action on an existing transfer under the lock order: transfer row, replay check, then `run`. `warehouseSource` keeps a Retur out of the
// steps that only a Warehouse source takes (submit, prepare, the send approval): they answer 409 before the replay check.
async function withAnyTransfer(
    slug: string, actor: TransferActor, idempotency: TransferIdempotency, step: TransferStepAccess,
    run: (tx: TransferClient, locked: LockedTransfer, who: ResolvedActor) => Promise<void>,
    options: { policy?: "shared"; warehouseSource?: true } = {},
): Promise<ResponseStockTransferDTO> {
    return prisma.$transaction(async (tx) => {
        // Level 1: the policy lock, shared by a request-send and a saved receipt check (N4).
        if (options.policy === "shared") await takeSharedPolicyLock(tx);
        const locked = await lockTransfer(tx, slug);
        // Scope and key before replay (A23, AB16, BR85): a lost scope never returns a stored response.
        assertTransferSide(locked, actor, step);
        if (options.warehouseSource === true && locked.source_kind === "OUTLET") throw returStepRefused();
        const replay = await findReplay(tx, idempotency);
        if (replay) return replayOf(tx, replay);
        await run(tx, locked, await resolveActor(tx, actor));
        return respondWith(tx, idempotency, locked.id);
    }, TX_OPTIONS);
}

// The steps that run on a Warehouse source: every S7c1 step and every Kiriman step. A Retur (outlet source) has its own steps.
const withTransfer = (
    slug: string, actor: TransferActor, idempotency: TransferIdempotency, step: TransferStepAccess,
    run: (tx: TransferClient, locked: WarehouseSourceTransfer, who: ResolvedActor) => Promise<void>,
    options: { policy?: "shared" } = {},
): Promise<ResponseStockTransferDTO> =>
    withAnyTransfer(slug, actor, idempotency, step, (tx, locked, who) => run(tx, requireSourceWarehouse(locked), who), { ...options, warehouseSource: true });

/**
 * One conditional status write (D12): the guard names the status and the version read under the lock,
 * so a count of 0 can only mean another writer got there first.
 */
export async function transition(
    tx: TransferClient, locked: LockedTransfer, from: readonly StockTransferStatus[], to: StockTransferStatus,
    data: Prisma.StockTransferUncheckedUpdateManyInput = {},
): Promise<void> {
    const updated = await tx.stockTransfer.updateMany({
        where: { id: locked.id, status: { in: [...from] }, version: locked.version },
        data: { ...data, status: to, version: { increment: 1 } },
    });
    if (updated.count !== 1) throw stateInvalid("Status dokumen sudah berubah, muat ulang data");
}

const assertStatus = (locked: LockedTransfer, allowed: readonly StockTransferStatus[], message: string): void => {
    if (!allowed.includes(locked.status)) throw stateInvalid(message);
};

/**
 * Edits an ITEM draft (BR5). PUT takes the full create request: the new lines replace the old lines (transfer api.md → S7c1).
 * The reservation changes by the difference in the same transaction (BR50). A refusal changes no line and no reservation.
 * Lock order of N3: transfer row, scope, replay, status and version, Warehouses (old and new source), items, balances.
 * A LEGACY document has no item lines to replace, so it answers 409 (transfer flow.md → S7c1, hand-off (f)).
 */
export const edit = async (slug: string, input: RequestStockTransferDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => {
    const { expected_version, idempotency_key, entity_type, items, notes } = input;
    if (expected_version === undefined) throw new ValidationError("Versi dokumen wajib diisi");
    const ends = draftEnds(input);
    if (!entity_type || !items) throw requiredOnCreate();
    const idempotency = transferIdempotency("EDIT", actor, idempotency_key, {
        slug, expected_version, entity_type, ...endsHash(ends), notes: notes ?? null, items: hashedLines(items),
    });
    return withAnyTransfer(slug, actor, idempotency, STEP.write, async (tx, locked, who) => {
        assertStatus(locked, ["DRAFT"], "Hanya draft yang dapat diubah");
        if (locked.stock_domain !== "ITEM") throw domainInvalid();
        assertVersion(locked, expected_version);
        // A Retur stays a Retur and a Kiriman stays a Kiriman: the reservation sits at a Warehouse or at an outlet, and the steps differ (BR78).
        if ((ends.kind === "RETURN") !== (locked.source_kind === "OUTLET")) throw transferInvalid("Jenis transfer tidak dapat diubah. Batalkan draft ini lalu buat transfer baru");
        // BR29, A17: a new source outside the scope answers like a missing Warehouse, before the Warehouse locks. A Retur has no source Warehouse scope.
        if (ends.kind === "SHIPMENT" && !slugInScope(scopeOfActor(actor), ends.source_slug)) throw transferInvalid("Gudang tidak ditemukan");
        const current = await tx.stockTransfer.findUniqueOrThrow({ where: { id: locked.id }, select: { notes: true } });
        const previousSource = sourceLocationOf(locked);
        const resolved = await lockDraftEnds(tx, ends, entity_type, items.map(conditionOf), {
            warehouse_ids: previousSource.warehouse_id === undefined ? [] : [previousSource.warehouse_id],
            outlet_ids: previousSource.outlet_id === undefined ? [] : [previousSource.outlet_id],
        });
        // BR57: every edit refuses at a frozen current or new source Warehouse, also an edit that only lowers a line. An outlet has no freeze (BR86).
        const frozenCheck = [locked.source_warehouse_id, resolved.source_warehouse_id].filter((id): id is string => id !== null);
        if (frozenCheck.length > 0) await assertNotFrozen(tx, frozenCheck);
        const previous = (await loadLines(tx, locked.id)).flatMap((line) => (line.item_id === null ? [] : [{ item_id: line.item_id, stock_condition: line.stock_condition, requested_qty: line.requested_qty, reserved_qty: line.reserved_qty }]));
        // N6: an unchanged line keeps its reduced reservation; a changed line targets its new request.
        const lines = keepReducedReservations(await resolveItemLines(tx, entity_type, items, previous.map((line) => line.item_id)), previous);
        const entries = reservationEntries({ entity_type, location: resolved.source, lines }, { entity_type: locked.entity_type, location: previousSource, lines: previous });
        // BR61, ARC decision 7: a raise on a short key answers 409 STOCK_TRANSFER_HELD before the ledger runs. The hold is a GOOD Warehouse rule; a Retur has none.
        if (ends.kind === "SHIPMENT") await assertNoRaiseOnShortKey(tx, entries);
        if (entries.length > 0) await changeItemStockReservations(tx, entries);
        await replaceItemLines(tx, locked.id, entity_type, lines);
        await transition(tx, locked, ["DRAFT"], "DRAFT", {
            entity_type, notes: notes !== undefined ? notes.trim() || null : current.notes,
            source_warehouse_id: resolved.source_warehouse_id, source_outlet_id: resolved.source_outlet_id,
            destination_warehouse_id: resolved.destination_warehouse_id, destination_outlet_id: resolved.destination_outlet_id,
        });
        await writeEvent(tx, { transfer_id: locked.id, action: "EDIT", status_before: "DRAFT", status_after: "DRAFT", actor: who, idempotency });
    });
};

/** DRAFT → PACKING_LIST at once (BR7). At least one line (the create already holds one). */
export const submit = async (slug: string, input: RequestStockTransferActionDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => {
    const idempotency = transferIdempotency("SUBMIT", actor, input.idempotency_key, { slug, expected_version: input.expected_version ?? null });
    return withTransfer(slug, actor, idempotency, STEP.write, async (tx, locked, who) => {
        assertStatus(locked, ["DRAFT"], "Hanya draft yang dapat diajukan");
        assertVersion(locked, input.expected_version);
        if ((await tx.stockTransferItem.count({ where: { transfer_id: locked.id } })) === 0) throw transferInvalid("Dokumen belum punya baris");
        if (locked.stock_domain === "ITEM") {
            // BR54, AC109: Dipesan 0 on every line refuses the submit. The Warehouse checks follow in the same helper.
            await assertItemSubmittable(tx, locked);
            await assertNotFrozen(tx, [locked.source_warehouse_id]);
            await assertNotHeld(tx, locked);
        } else {
            // BR2, BR3, BR34: the Warehouses are locked FOR SHARE (level 3), then the pair is checked again on its committed state.
            const destinationId = requireDestinationWarehouse(locked);
            const warehouses = await lockWarehouses(tx, [locked.source_warehouse_id, destinationId]);
            const source = warehouses.get(locked.source_warehouse_id);
            const destination = warehouses.get(destinationId);
            if (!source || !destination) throw transferInvalid("Gudang tidak ditemukan");
            assertWarehousesUsable(locked.entity_type, source, destination);
            await assertSupplyRoute(tx, source.id, destination.id);
            await assertNotFrozen(tx, [source.id]);
        }
        await transition(tx, locked, ["DRAFT"], "PACKING_LIST");
        await writeEvent(tx, { transfer_id: locked.id, action: "SUBMIT", status_before: "DRAFT", status_after: "PACKING_LIST", actor: who, idempotency });
    });
};

const BEFORE_SEND = UNSENT_STATUSES;

/**
 * Cancels before send with a reason (BR5, AC6). No stock moves. An ITEM document also releases its whole reservation
 * in the same transaction (BR52, AC106); the status guard comes first, so a second Cancel releases nothing.
 */
export const cancel = async (slug: string, input: RequestStockTransferActionDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => {
    const reason = input.reason?.trim();
    if (!reason) throw reasonRequired();
    const idempotency = transferIdempotency("CANCEL", actor, input.idempotency_key, { slug, expected_version: input.expected_version ?? null, reason });
    return withAnyTransfer(slug, actor, idempotency, STEP.write, async (tx, locked, who) => {
        assertStatus(locked, BEFORE_SEND, "Transfer yang sudah dikirim atau selesai tidak dapat dibatalkan");
        assertVersion(locked, input.expected_version);
        if (locked.stock_domain === "ITEM") await releaseItemReservations(tx, locked);
        await transition(tx, locked, BEFORE_SEND, "CANCELLED", {
            cancel_reason: reason, cancelled_by_id: actor.id, cancelled_by: actor.email, cancelled_at: new Date(),
        });
        await writeEvent(tx, { transfer_id: locked.id, action: "CANCEL", status_before: locked.status, status_after: "CANCELLED", reason, actor: who, idempotency });
    });
};

// ─── Reservation reduction (BR54, AC108, AC109) ──────────────────────────────
type ReductionPlan = { line: LineRow; item_id: string; item_type: NonNullable<LineRow["item_type"]>; target: Prisma.Decimal; position: number };

const reductionRefused = (message: string, positions: readonly number[], code: string): ValidationError =>
    new ValidationError(message, positions.map((position) => ({ path: ["lines", position, "reserved_qty"], message })), 422, code);

/**
 * Checks each target against the line it names: the line belongs to this transfer (IDOR on line_id), an FG target is a whole
 * number (A2), and `prepared_qty` <= target < `reserved_qty`. The first refused rule answers for the whole request.
 */
function planReduction(entity: MovementEntityType, lines: readonly LineRow[], targets: RequestStockTransferReservationReductionDTO["lines"]): ReductionPlan[] {
    // T14 F2: the schema refuses a repeated line_id at the route; this guard keeps a direct caller from lowering one line twice.
    const seen = new Set<string>();
    const repeated = targets.flatMap((target, position) => (seen.size === seen.add(target.line_id).size ? [position] : []));
    if (repeated.length > 0) {
        throw new ValidationError("Baris tidak boleh duplikat", repeated.map((position) => ({ path: ["lines", position, "line_id"], message: "Baris tidak boleh duplikat" })), 422, "VALIDATION_ERROR");
    }
    const plan = targets.map((target, position): ReductionPlan => {
        const line = lineOf(lines, target.line_id);
        if (line.item_id === null || line.item_type === null) throw transferInvalid("Baris tidak punya item");
        if (entity === "FG" && !Number.isInteger(target.reserved_qty)) throw quantityInvalid("Qty FG harus bilangan bulat");
        return { line, item_id: line.item_id, item_type: line.item_type, target: dec(target.reserved_qty), position };
    });
    const belowPrepared = plan.filter((entry) => entry.target.lessThan(entry.line.prepared_qty)).map((entry) => entry.position);
    if (belowPrepared.length > 0) throw reductionRefused("Reservasi tidak boleh di bawah qty yang sudah disiapkan", belowPrepared, "STOCK_TRANSFER_RESERVATION_BELOW_PREPARED");
    const notLower = plan.filter((entry) => !entry.target.lessThan(entry.line.reserved_qty)).map((entry) => entry.position);
    if (notLower.length > 0) throw reductionRefused("Reservasi baru harus di bawah reservasi saat ini", notLower, "VALIDATION_ERROR");
    return plan;
}

/**
 * Sets `reserved_qty` of several lines in one statement (D09). `planReduction` keeps each target below the current value, which
 * is at most `requested_qty`. The CHECKs `stock_transfer_items_reserved_check` (not negative) and
 * `stock_transfer_items_reserved_le_requested_check` (not above `requested_qty`, T14 F4) back this up.
 */
async function saveReserved(tx: TransferClient, plan: readonly ReductionPlan[]): Promise<void> {
    const values = plan.map((entry) => Prisma.sql`(${entry.line.id}::uuid, ${entry.target.toFixed(2)}::numeric)`);
    await tx.$executeRaw`
        UPDATE stock_transfer_items AS item
        SET reserved_qty = changed.qty, updated_at = NOW() AT TIME ZONE 'UTC'
        FROM (VALUES ${Prisma.join(values)}) AS changed(id, qty)
        WHERE item.id = changed.id
    `;
}

/**
 * Lowers the reservation of ITEM lines before Send, with a reason (BR54, AC108, AC109). `requested_qty` and `prepared_qty` do
 * not change. The release is a reservation-only ledger entry: no movement. Lock order of N3: transfer row, scope, replay,
 * status and version, the source Warehouse FOR SHARE, the items FOR UPDATE (sorted), then the balances (ledger).
 * A LEGACY document has no reservation, so it answers 409 (A30). The event keeps the old and new value of each line.
 */
export const reduceReservation = async (slug: string, input: RequestStockTransferReservationReductionDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => {
    const reason = input.reason?.trim();
    if (!reason) throw reasonRequired();
    const idempotency = transferIdempotency("RESERVATION_REDUCED", actor, input.idempotency_key, {
        slug, expected_version: input.expected_version, reason, lines: input.lines.map((line) => ({ line_id: line.line_id, reserved_qty: line.reserved_qty })),
    });
    return withAnyTransfer(slug, actor, idempotency, STEP.write, async (tx, locked, who) => {
        assertStatus(locked, BEFORE_SEND, "Reservasi hanya dapat dikurangi sebelum transfer dikirim");
        if (locked.stock_domain !== "ITEM") throw domainInvalid();
        assertVersion(locked, input.expected_version);
        const plan = planReduction(locked.entity_type, await loadLines(tx, locked.id), input.lines);
        // A Retur holds its reservation at the source outlet (S7f): the outlet is locked FOR SHARE instead of the Warehouse.
        const source = sourceLocationOf(locked);
        if (source.outlet_id !== undefined) await lockOutlets(tx, [source.outlet_id]);
        else await lockWarehouses(tx, [source.warehouse_id]);
        await lockItemStockItems(tx, plan.map((entry) => entry.item_id));
        await changeItemStockReservations(tx, plan.map((entry): ItemStockReservationEntry => ({
            item_id: entry.item_id, item_type: entry.item_type, ...locationFields(source), stock_condition: entry.line.stock_condition,
            reserve_delta: entry.target.minus(entry.line.reserved_qty), path: ["lines", entry.position, "reserved_qty"],
        })));
        await saveReserved(tx, plan);
        const details = plan.map((entry): ResponseStockTransferEventDetailDTO => ({
            line_id: entry.line.id, item_id: entry.item_id, reserved_before: entry.line.reserved_qty.toNumber(), reserved_after: entry.target.toNumber(),
        }));
        await transition(tx, locked, BEFORE_SEND, locked.status);
        await writeEvent(tx, { transfer_id: locked.id, action: "RESERVATION_REDUCED", status_before: locked.status, status_after: locked.status, reason, details, actor: who, idempotency });
    });
};


// ─── Prepare, request-send, and the send approval (BR6–BR10) ─────────────────
/**
 * BR57 and BR61 for a step that books or sends the source and posts nothing itself (prepare, request send, approve send). Order of
 * transfer flow.md → Check order: the source Warehouse FOR SHARE, the freeze check, then (ITEM) the items, the balance rows, and the
 * hold check. The caller has done the status, version, and actor checks. A LEGACY document has no reservation, so no hold.
 */
async function assertSourceOpen(tx: TransferClient, locked: WarehouseSourceTransfer): Promise<void> {
    await lockWarehouses(tx, [locked.source_warehouse_id]);
    await assertNotFrozen(tx, [locked.source_warehouse_id]);
    if (locked.stock_domain === "ITEM") await assertNotHeld(tx, locked);
}

const PREPARABLE = ["PACKING_LIST", "PREPARED"] as const satisfies readonly StockTransferStatus[];

/** BR9: 0 to the packing list quantity per line; a line that is not named keeps its quantity. */
async function applyPrepared(tx: TransferClient, transfer: LockedTransfer, items: readonly { line_id: string; prepared_qty: number }[]): Promise<void> {
    const entries = items.map((item) => ({ line_id: item.line_id, qty: item.prepared_qty }));
    assertLineInputs(transfer.entity_type, entries);
    const lines = await loadLines(tx, transfer.id);
    for (const entry of entries) {
        const line = lineOf(lines, entry.line_id);
        if (entry.qty < 0) throw quantityInvalid("Qty disiapkan tidak boleh negatif");
        if (transfer.stock_domain === "LEGACY" && dec(entry.qty).greaterThan(line.requested_qty)) throw quantityInvalid("Qty disiapkan melebihi qty packing list");
    }
    // BR52, AB27: an ITEM line is bound by the reservation it still holds, which is at most its requested quantity.
    if (transfer.stock_domain === "ITEM") assertPreparedWithinReserved(entries.map((entry) => ({ line: lineOf(lines, entry.line_id), qty: dec(entry.qty) })));
    await savePrepared(tx, entries);
}

/** Saves the prepared quantities (AC12). The status becomes PREPARED. */
export const prepare = async (slug: string, input: RequestStockTransferPrepareDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => {
    const { items } = input;
    if (!items) throw new ValidationError("Baris wajib diisi");
    const idempotency = transferIdempotency("PREPARE", actor, input.idempotency_key, { slug, expected_version: input.expected_version ?? null, items: items.map((item) => ({ ...item })) });
    return withTransfer(slug, actor, idempotency, STEP.prepare, async (tx, locked, who) => {
        assertStatus(locked, PREPARABLE, "Qty hanya dapat disiapkan pada packing list");
        assertVersion(locked, input.expected_version);
        await assertSourceOpen(tx, locked);
        await applyPrepared(tx, locked, items);
        await transition(tx, locked, PREPARABLE, "PREPARED");
        await writeEvent(tx, { transfer_id: locked.id, action: "PREPARE", status_before: locked.status, status_after: "PREPARED", actor: who, idempotency });
    });
};

/**
 * Submits the prepared quantities for the send approval (BR7, BR21). With `items` the save and the submit
 * commit together or not at all ("Simpan dan Ajukan"). The switch is read once and stored on the transfer.
 */
export const requestSend = async (slug: string, input: RequestStockTransferPrepareDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => {
    const idempotency = transferIdempotency("REQUEST_SEND", actor, input.idempotency_key, {
        slug, expected_version: input.expected_version ?? null, items: input.items?.map((item) => ({ ...item })) ?? null,
    });
    return withTransfer(slug, actor, idempotency, STEP.prepare, async (tx, locked, who) => {
        assertStatus(locked, PREPARABLE, "Pengajuan kirim hanya dari packing list yang sudah disiapkan");
        assertVersion(locked, input.expected_version);
        await assertSourceOpen(tx, locked);
        if (input.items) await applyPrepared(tx, locked, input.items);
        if ((await preparedTotal(tx, locked.id)).lessThanOrEqualTo(0)) throw quantityInvalid("Belum ada qty yang disiapkan untuk dikirim");
        const policy = await readPolicySwitches(tx);
        const next = policy.send ? "PENDING_SEND_APPROVAL" : "READY_TO_SEND";
        await transition(tx, locked, PREPARABLE, next, { send_approval_required: policy.send });
        await writeEvent(tx, { transfer_id: locked.id, action: "REQUEST_SEND", status_before: locked.status, status_after: next, actor: who, idempotency });
    }, { policy: "shared" });
};

/** BR6: every actor of a prepare or request-send event is barred, a system position included. */
async function assertNotPreparer(tx: TransferClient, transferId: string, actor: TransferActor): Promise<void> {
    if ((await preparerIds(tx, transferId)).has(actor.id)) throw actorInvalid("Penyiap barang tidak dapat menyetujui persiapannya sendiri");
}

async function decideSend(slug: string, input: RequestStockTransferActionDTO, actor: TransferActor, decision: "APPROVE" | "REJECT"): Promise<ResponseStockTransferDTO> {
    const reason = input.reason?.trim();
    if (decision === "REJECT" && !reason) throw reasonRequired();
    const action = decision === "APPROVE" ? "APPROVE_SEND" : "REJECT_SEND";
    const idempotency = transferIdempotency(action, actor, input.idempotency_key, { slug, expected_version: input.expected_version ?? null, reason: decision === "REJECT" ? reason ?? null : null });
    return withTransfer(slug, actor, idempotency, STEP.approveSend, async (tx, locked, who) => {
        assertStatus(locked, ["PENDING_SEND_APPROVAL"], "Persiapan tidak sedang menunggu persetujuan kirim");
        assertVersion(locked, input.expected_version);
        await assertNotPreparer(tx, locked.id, actor);
        // BR57, BR61: the approval refuses at a frozen source or a hold. The reject posts nothing and passes (ARC decision 3).
        if (decision === "APPROVE") await assertSourceOpen(tx, locked);
        const next = decision === "APPROVE" ? "READY_TO_SEND" : "PREPARED";
        await transition(tx, locked, ["PENDING_SEND_APPROVAL"], next);
        await writeEvent(tx, { transfer_id: locked.id, action, status_before: "PENDING_SEND_APPROVAL", status_after: next, reason: decision === "REJECT" ? reason : null, actor: who, idempotency });
    });
}

export const approveSend = (slug: string, input: RequestStockTransferActionDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => decideSend(slug, input, actor, "APPROVE");
export const rejectSend = (slug: string, input: RequestStockTransferActionDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => decideSend(slug, input, actor, "REJECT");

// ─── Posting steps ───────────────────────────────────────────────────────────
// S7f: a Kiriman to an outlet has no destination Warehouse (`destination_id` is null). Its outlet is locked by the step that posts there.
// A Retur has no source Warehouse (`source_id` is null); its source outlet is `source_outlet_id`.
type Route = {
    entity: MovementEntityType; document_number: string; source_id: string | null; source_outlet_id: string | null;
    destination_id: string | null; destination_outlet_id: string | null; transit_id: string;
};

/** The destination Warehouse of a step that only a Warehouse destination takes (a receipt). `assertTransferSide` refuses an outlet end before. */
const destinationOf = (route: Route): string => requireDestinationWarehouse({ destination_warehouse_id: route.destination_id });

/** The source Warehouse of a step that only a Warehouse source takes (every S7c1 step and every Kiriman step). */
const sourceOf = (route: Route): string => requireWarehouseId(route.source_id);

/** Locks the Warehouses of a step in sorted id order (level 3) and returns the ones the step needs. */
async function lockRoute(tx: TransferClient, locked: LockedTransfer): Promise<{ route: Route; warehouses: Awaited<ReturnType<typeof lockWarehouses>> }> {
    const transfer = await tx.stockTransfer.findUniqueOrThrow({ where: { id: locked.id }, select: { document_number: true } });
    const transitId = await systemWarehouseId(tx);
    const warehouses = await lockWarehouses(tx, [
        ...(locked.source_warehouse_id === null ? [] : [locked.source_warehouse_id]),
        ...(locked.destination_warehouse_id === null ? [] : [locked.destination_warehouse_id]),
        transitId,
    ]);
    return {
        route: {
            entity: locked.entity_type, document_number: transfer.document_number, source_id: locked.source_warehouse_id, source_outlet_id: locked.source_outlet_id,
            destination_id: locked.destination_warehouse_id, destination_outlet_id: locked.destination_outlet_id, transit_id: transitId,
        },
        warehouses,
    };
}

const warehouseOf = (warehouses: Awaited<ReturnType<typeof lockWarehouses>>, id: string) => {
    const row = warehouses.get(id);
    if (!row) throw transferInvalid("Gudang tidak ditemukan");
    return row;
};

/**
 * BR2, BR3, BR12 on the Warehouses a step books. An ITEM document needs a live STANDARD Warehouse and no type match;
 * a LEGACY document keeps its type rule (A30).
 */
function assertRouteUsable(locked: LockedTransfer, route: Route, warehouses: Awaited<ReturnType<typeof lockWarehouses>>, sides: readonly TransferSide[]): void {
    // A Retur has no source Warehouse, and an outlet end is checked by `lockAndCheckSuppliedOutlet` or `assertOutletUsable`: only a Warehouse end is read here.
    const source = route.source_id === null ? null : warehouseOf(warehouses, route.source_id);
    const destination = route.destination_id === null ? null : warehouseOf(warehouses, route.destination_id);
    if (locked.stock_domain === "ITEM") {
        if (source !== null && sides.includes("source")) assertItemWarehouseUsable(source);
        if (destination !== null && sides.includes("destination")) assertItemWarehouseUsable(destination);
    } else if (sides.length === 2) {
        assertWarehousesUsable(route.entity, warehouseOf(warehouses, sourceOf(route)), warehouseOf(warehouses, destinationOf(route)));
    } else {
        assertWarehouseUsable(route.entity, sides[0] === "source" ? warehouseOf(warehouses, sourceOf(route)) : warehouseOf(warehouses, destinationOf(route)));
    }
}

/** One posting group for the moves of a receipt, return, or loss, on the ledger of the document's domain (A30). */
const postStep = (tx: TransferClient, locked: LockedTransfer, route: Route, moves: readonly StockMove[], actor: TransferActor, label: string): Promise<string> => {
    const context = { actor: actor.email, reason: `Transfer ${route.document_number}: ${label}` };
    return locked.stock_domain === "ITEM" ? postItemMoves(tx, locked.id, moves, context) : postMoves(tx, route.entity, moves, context);
};

/** The status after a step that changed the counters: COMPLETED when nothing is open or waiting (BR18). */
async function statusAfterCounters(tx: TransferClient, transferId: string): Promise<StockTransferStatus> {
    return (await isClosed(tx, transferId)) ? "COMPLETED" : "IN_TRANSIT";
}

/** LEGACY Send: the prepared quantity of every line moves from the source to Dalam Perjalanan on the old ledger (A30). */
async function sendLegacy(tx: TransferClient, locked: LockedTransfer, route: Route, actor: TransferActor): Promise<string> {
    const lines = await loadLines(tx, locked.id);
    const moves = lines.map((line) => ({ line, qty: line.prepared_qty, from: sourceOf(route), to: route.transit_id }));
    if (!moves.some((move) => move.qty.greaterThan(0))) throw quantityInvalid("Belum ada qty yang disiapkan untuk dikirim");
    return postMoves(tx, route.entity, moves, { actor: actor.email, reason: `Transfer ${route.document_number}: kirim` });
}

/**
 * Send of a Retur (BR78): DRAFT to IN_TRANSIT at once, with no prepare and no send approval. The outlet RETURN falls by the reserved quantity of each
 * line, "Dalam Perjalanan" RETURN rises, and `sent_qty` equals what was reserved. Lock order (flow.md → S7f): the transfer row, the destination and
 * transit Warehouses FOR SHARE, the source outlet FOR SHARE, the items FOR UPDATE, then the balances. The outlet, its supply route to the destination,
 * and the destination Warehouse are read again after the locks (D14). A frozen destination does not stop the Send (ARC decision 3, AC113).
 */
async function sendRetur(tx: TransferClient, locked: LockedTransfer, actor: TransferActor): Promise<string> {
    const { route, warehouses } = await lockRoute(tx, locked);
    assertRouteUsable(locked, route, warehouses, ["destination"]);
    await lockAndCheckSuppliedOutlet(tx, requireSourceOutlet(locked), destinationOf(route));
    return postItemReturSend(tx, { id: locked.id, outlet_id: requireSourceOutlet(locked), transit_id: route.transit_id }, { actor: actor.email, reason: `Transfer ${route.document_number}: kirim retur` });
}

/** Posts the prepared quantity: source falls, Dalam Perjalanan rises, in one posting (BR10, BR11). A Retur sends from DRAFT (BR78). */
export const send = async (slug: string, input: RequestStockTransferActionDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => {
    const idempotency = transferIdempotency("SEND", actor, input.idempotency_key, { slug, expected_version: input.expected_version ?? null });
    return withAnyTransfer(slug, actor, idempotency, STEP.send, async (tx, locked, who) => {
        const retur = locked.source_kind === "OUTLET";
        assertStatus(locked, retur ? ["DRAFT"] : ["READY_TO_SEND"], retur ? "Retur hanya dapat dikirim dari draft" : "Transfer belum siap dikirim");
        assertVersion(locked, input.expected_version);
        if (retur) {
            const group = await sendRetur(tx, locked, actor);
            await transition(tx, locked, ["DRAFT"], "IN_TRANSIT", { send_posting_group_id: group, sent_by_id: actor.id, sent_by: actor.email, sent_at: new Date() });
            await writeEvent(tx, { transfer_id: locked.id, action: "SEND", status_before: "DRAFT", status_after: "IN_TRANSIT", actor: who, idempotency });
            return;
        }
        const { route, warehouses } = await lockRoute(tx, locked);
        assertRouteUsable(locked, route, warehouses, ["source", "destination"]);
        const sourceId = sourceOf(route);
        // BR77: a Kiriman to an outlet reads the outlet and its supply route again, after the Warehouse locks (D14).
        if (route.destination_outlet_id !== null) await lockAndCheckSuppliedOutlet(tx, route.destination_outlet_id, sourceId);
        // BR57, BR61: the source is not frozen and not held. A frozen destination does not stop the Send (ARC decision 3, AC113).
        await assertNotFrozen(tx, [sourceId]);
        if (locked.stock_domain === "ITEM") await assertNotHeld(tx, requireSourceWarehouse(locked), { alsoWarehouseIds: [route.transit_id] });
        // An ITEM document posts the prepared quantity and releases the rest of its reservation in one step (BR52, AC105).
        const group = locked.stock_domain === "ITEM"
            ? await postItemSend(tx, { id: locked.id, source_id: sourceId, transit_id: route.transit_id }, { actor: actor.email, reason: `Transfer ${route.document_number}: kirim` }, { locked: true })
            : await sendLegacy(tx, locked, route, actor);
        await markSent(tx, locked.id);
        await transition(tx, locked, ["READY_TO_SEND"], "IN_TRANSIT", { send_posting_group_id: group, sent_by_id: actor.id, sent_by: actor.email, sent_at: new Date() });
        await writeEvent(tx, { transfer_id: locked.id, action: "SEND", status_before: "READY_TO_SEND", status_after: "IN_TRANSIT", actor: who, idempotency });
    });
};

// ─── Receipt check (BR12–BR14, A14) ──────────────────────────────────────────
/** Saves a receipt check. Switch on: the quantity waits. Switch off: it posts at once (AC19). */
export const saveReceipt = async (slug: string, input: RequestStockTransferReceiptDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => {
    const idempotency = transferIdempotency("RECEIPT_SAVE", actor, input.idempotency_key, { slug, expected_version: input.expected_version, items: input.items.map((item) => ({ ...item })) });
    return withAnyTransfer(slug, actor, idempotency, STEP.receive, async (tx, locked, who) => {
        assertStatus(locked, ["IN_TRANSIT"], "Penerimaan hanya untuk transfer yang sedang dalam perjalanan");
        assertVersion(locked, input.expected_version);
        // BR57: the receipt check refuses at a frozen destination, also when it only waits for the approval. One lock for both branches.
        const { route, warehouses } = await lockRoute(tx, locked);
        await assertNotFrozen(tx, [destinationOf(route)]);
        if (await tx.stockTransferReceipt.findFirst({ where: { transfer_id: locked.id, status: "PENDING_APPROVAL" }, select: { id: true } })) throw pendingExists();
        assertLineInputs(locked.entity_type, input.items.map((item) => ({ line_id: item.line_id, qty: item.qty })));
        const lines = await loadLines(tx, locked.id);
        // Every entry names a line of this transfer and a quantity of 0 or more; only then the zero entries drop out.
        const checked = input.items.map((item) => ({ line: lineOf(lines, item.line_id), qty: item.qty }));
        if (checked.some((entry) => entry.qty < 0)) throw quantityInvalid("Qty diterima tidak boleh negatif");
        const received = checked.filter((entry) => entry.qty > 0).map((entry) => ({ line: entry.line, qty: dec(entry.qty) }));
        for (const { line, qty } of received) if (qty.greaterThan(freeQty(line))) throw quantityInvalid("Qty diterima melebihi selisih yang masih bebas");
        if (received.length === 0) throw quantityInvalid("Qty diterima harus lebih dari 0");

        const policy = await readPolicySwitches(tx);
        const sequence = ((await tx.stockTransferReceipt.aggregate({ where: { transfer_id: locked.id }, _max: { sequence: true } }))._max.sequence ?? 0) + 1;
        const lineQty = received.map(({ line, qty }) => ({ line_id: line.id, qty }));
        if (policy.receive) {
            await insertReceipt(tx, { transfer_id: locked.id, sequence, approval_required: true, actor: who, posting_group_id: null, lines: lineQty });
            await bumpCounters(tx, lineQty.map((row) => ({ line_id: row.line_id, pending: row.qty })));
        } else {
            assertRouteUsable(locked, route, warehouses, ["destination"]);
            const group = await postStep(tx, locked, route, received.map(({ line, qty }) => ({ line, qty, from: route.transit_id, to: destinationOf(route) })), actor, "terima");
            await insertReceipt(tx, { transfer_id: locked.id, sequence, approval_required: false, actor: who, posting_group_id: group, lines: lineQty });
            await bumpCounters(tx, lineQty.map((row) => ({ line_id: row.line_id, received: row.qty })));
        }
        const next = await statusAfterCounters(tx, locked.id);
        await transition(tx, locked, ["IN_TRANSIT"], next);
        await writeEvent(tx, { transfer_id: locked.id, action: "RECEIPT_SAVE", status_before: "IN_TRANSIT", status_after: next, actor: who, idempotency });
    }, { policy: "shared" });
};

/**
 * The receipt of a Kiriman at its outlet, in one step (BR77, AC147). The receipt row is approved at insert, so the receive approval
 * switch does not apply and no policy lock is taken. "Dalam Perjalanan" GOOD falls and the outlet GOOD rises in one posting. A difference
 * stays in "Dalam Perjalanan" until the source Warehouse records it. Lock order (flow.md → S7f): the transfer row, the transit Warehouse
 * FOR SHARE, the outlet FOR SHARE, the items FOR UPDATE, then the balances. The outlet has no opname and no freeze (BR86).
 */
export const outletReceipt = async (slug: string, input: RequestStockTransferOutletReceiptDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => {
    const idempotency = transferIdempotency("OUTLET_RECEIPT", actor, input.idempotency_key, {
        slug, expected_version: input.expected_version, lines: input.lines.map((line) => ({ item_id: line.item_id, received_qty: line.received_qty })),
    });
    return withTransfer(slug, actor, idempotency, STEP.outletReceive, async (tx, locked, who) => {
        assertStatus(locked, ["IN_TRANSIT"], "Penerimaan hanya untuk transfer yang sedang dalam perjalanan");
        assertVersion(locked, input.expected_version);
        const outletId = locked.destination_outlet_id;
        if (outletId === null) throw transferNotFound();
        const transitId = await systemWarehouseId(tx);
        await lockWarehouses(tx, [transitId]);
        const outlet = (await lockOutlets(tx, [outletId])).get(outletId);
        if (!outlet) throw transferInvalid("Outlet tidak ditemukan");
        assertOutletUsable(outlet);

        const lines = await loadLines(tx, locked.id);
        const checked = input.lines.map((entry) => {
            const line = lines.find((row) => row.item_id === entry.item_id && row.stock_condition === "GOOD");
            if (!line) throw transferInvalid("Baris tidak ditemukan pada transfer ini");
            return { line, qty: entry.received_qty };
        });
        const received = checked.filter((entry) => entry.qty > 0).map((entry) => ({ line: entry.line, qty: dec(entry.qty) }));
        for (const { line, qty } of received) if (qty.greaterThan(freeQty(line))) throw quantityInvalid("Qty diterima melebihi selisih yang masih bebas");
        const sequence = ((await tx.stockTransferReceipt.aggregate({ where: { transfer_id: locked.id }, _max: { sequence: true } }))._max.sequence ?? 0) + 1;
        // ARC decision (security review F1): a Kiriman that never arrives has one path. The outlet records a receipt of 0 on every line, as the first
        // receipt only. It posts nothing and opens the difference step; the source Warehouse then records the whole difference as a loss with approval.
        if (received.length === 0 && sequence > 1) throw quantityInvalid("Qty diterima harus lebih dari 0");

        const transfer = await tx.stockTransfer.findUniqueOrThrow({ where: { id: locked.id }, select: { document_number: true } });
        // CHECK stock_transfer_receipts_accepted_check needs a posting group on an ACCEPTED receipt. The receipt of 0 posts no movement, so its group is a
        // fresh id that names no movement (no foreign key reads it). Relaxing the CHECK needs a migration and an ARC decision.
        const group = received.length === 0 ? crypto.randomUUID() : await postItemOutletReceipt(tx, { id: locked.id, transit_id: transitId, outlet_id: outletId }, received, {
            actor: actor.email, reason: `Transfer ${transfer.document_number}: terima di outlet`,
        });
        const lineQty = received.map(({ line, qty }) => ({ line_id: line.id, qty }));
        await insertReceipt(tx, { transfer_id: locked.id, sequence, approval_required: false, actor: who, posting_group_id: group, lines: lineQty });
        if (lineQty.length > 0) await bumpCounters(tx, lineQty.map((row) => ({ line_id: row.line_id, received: row.qty })));
        const next = await statusAfterCounters(tx, locked.id);
        await transition(tx, locked, ["IN_TRANSIT"], next);
        await writeEvent(tx, { transfer_id: locked.id, action: "OUTLET_RECEIPT", status_before: "IN_TRANSIT", status_after: next, actor: who, idempotency });
    });
};

async function waitingReceipt(tx: TransferClient, transferId: string, receiptId: string) {
    const receipt = await tx.stockTransferReceipt.findFirst({ where: { id: receiptId, transfer_id: transferId }, include: { items: true } });
    if (!receipt) throw transferNotFound();
    if (receipt.status !== "PENDING_APPROVAL") throw stateInvalid("Pemeriksaan penerimaan tidak sedang menunggu persetujuan");
    return receipt;
}

async function decideReceiptStep(slug: string, receiptId: string, input: RequestStockTransferActionDTO, actor: TransferActor, decision: "APPROVE" | "REJECT"): Promise<ResponseStockTransferDTO> {
    const reason = input.reason?.trim();
    if (decision === "REJECT" && !reason) throw reasonRequired();
    const action = decision === "APPROVE" ? "RECEIPT_APPROVE" : "RECEIPT_REJECT";
    const idempotency = transferIdempotency(action, actor, input.idempotency_key, { slug, receipt: receiptId, expected_version: input.expected_version ?? null, reason: decision === "REJECT" ? reason ?? null : null });
    return withAnyTransfer(slug, actor, idempotency, STEP.approveReceive, async (tx, locked, who) => {
        assertStatus(locked, ["IN_TRANSIT"], "Transfer tidak sedang dalam perjalanan");
        assertVersion(locked, input.expected_version);
        const receipt = await waitingReceipt(tx, locked.id, receiptId);
        if (receipt.checked_by_id === actor.id) throw actorInvalid("Pemeriksa penerimaan tidak dapat memutuskan pemeriksaannya sendiri");
        const lines = await loadLines(tx, locked.id);
        const quantities = receipt.items.map((item) => ({ line: lineOf(lines, item.transfer_item_id), qty: item.qty }));
        const decided = { decided_by_id: actor.id, decided_by: actor.email, decided_at: new Date() };
        if (decision === "APPROVE") {
            const { route, warehouses } = await lockRoute(tx, locked);
            assertRouteUsable(locked, route, warehouses, ["destination"]);
            // BR57, ARC decision 4: the approval posts destination stock, so a frozen destination refuses it. The reject passes.
            await assertNotFrozen(tx, [destinationOf(route)]);
            const group = await postStep(tx, locked, route, quantities.map(({ line, qty }) => ({ line, qty, from: route.transit_id, to: destinationOf(route) })), actor, "terima");
            await decideReceipt(tx, receipt.id, { ...decided, status: "ACCEPTED", posting_group_id: group });
            await bumpCounters(tx, quantities.map(({ line, qty }) => ({ line_id: line.id, pending: qty.negated(), received: qty })));
        } else {
            await decideReceipt(tx, receipt.id, { ...decided, status: "REJECTED", reject_reason: reason });
            await bumpCounters(tx, quantities.map(({ line, qty }) => ({ line_id: line.id, pending: qty.negated() })));
        }
        const next = await statusAfterCounters(tx, locked.id);
        await transition(tx, locked, ["IN_TRANSIT"], next);
        await writeEvent(tx, { transfer_id: locked.id, action, status_before: "IN_TRANSIT", status_after: next, reason: decision === "REJECT" ? reason : null, actor: who, idempotency });
    });
}

/** BR13, BR14: the destination rises at the approval; the checker cannot decide. */
export const approveReceipt = (slug: string, receiptId: string, input: RequestStockTransferActionDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => decideReceiptStep(slug, receiptId, input, actor, "APPROVE");
export const rejectReceipt = (slug: string, receiptId: string, input: RequestStockTransferActionDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => decideReceiptStep(slug, receiptId, input, actor, "REJECT");

// ─── Return and loss (BR15–BR17) ─────────────────────────────────────────────
/** Records a return or a loss within the free difference (AC36). Nothing is posted yet. */
export const recordResolution = async (slug: string, input: RequestStockTransferResolutionDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => {
    const reason = input.reason.trim();
    if (!reason) throw reasonRequired();
    const idempotency = transferIdempotency("RESOLUTION_RECORD", actor, input.idempotency_key, { slug, line_id: input.line_id, kind: input.kind, qty: input.qty, reason, expected_version: input.expected_version });
    return withAnyTransfer(slug, actor, idempotency, STEP.recordDifference, async (tx, locked, who) => {
        assertStatus(locked, ["IN_TRANSIT"], "Selisih hanya dapat diselesaikan saat transfer dalam perjalanan");
        assertVersion(locked, input.expected_version);
        // BR77, S13, D12: the source Warehouse of a Kiriman records the difference from the first outlet receipt, never before the outlet acts.
        if (locked.destination_outlet_id !== null && (await tx.stockTransferReceipt.count({ where: { transfer_id: locked.id } })) === 0) {
            throw stateInvalid("Selisih Kiriman ke outlet dicatat setelah outlet menerima");
        }
        assertLineInputs(locked.entity_type, [{ line_id: input.line_id, qty: input.qty }]);
        if (input.qty <= 0) throw quantityInvalid("Qty harus lebih dari 0");
        const line = lineOf(await loadLines(tx, locked.id), input.line_id);
        if (dec(input.qty).greaterThan(freeQty(line))) throw quantityInvalid("Qty melebihi selisih yang masih bebas");
        await insertResolution(tx, { transfer_id: locked.id, line_id: line.id, kind: input.kind, qty: input.qty, reason, actor: who });
        await bumpCounters(tx, [{ line_id: line.id, pending: dec(input.qty) }]);
        await transition(tx, locked, ["IN_TRANSIT"], "IN_TRANSIT");
        await writeEvent(tx, { transfer_id: locked.id, action: "RESOLUTION_RECORD", status_before: "IN_TRANSIT", status_after: "IN_TRANSIT", reason, actor: who, idempotency });
    });
};

async function waitingResolution(tx: TransferClient, transferId: string, resolutionId: string, kind: "RETURN" | "LOSS" | null) {
    const resolution = await tx.stockTransferResolution.findFirst({ where: { id: resolutionId, transfer_id: transferId } });
    if (!resolution) throw transferNotFound();
    if (resolution.status !== "PENDING" || (kind !== null && resolution.kind !== kind)) throw stateInvalid("Penyelesaian selisih tidak dapat diputuskan dengan cara ini");
    return resolution;
}

type ResolutionStep = "RETURN_CONFIRM" | "LOSS_APPROVE" | "LOSS_REJECT" | "RESOLUTION_CANCEL";

async function decideResolutionStep(slug: string, resolutionId: string, input: RequestStockTransferActionDTO, actor: TransferActor, step: ResolutionStep): Promise<ResponseStockTransferDTO> {
    const reason = input.reason?.trim();
    if (step === "LOSS_REJECT" && !reason) throw reasonRequired();
    const idempotency = transferIdempotency(step, actor, input.idempotency_key, { slug, resolution: resolutionId, expected_version: input.expected_version ?? null, reason: step === "LOSS_REJECT" ? reason ?? null : null });
    const access = step === "RETURN_CONFIRM" ? STEP.send : step === "RESOLUTION_CANCEL" ? STEP.recordDifference : STEP.approveLoss;
    return withAnyTransfer(slug, actor, idempotency, access, async (tx, locked, who) => {
        assertStatus(locked, ["IN_TRANSIT"], "Transfer tidak sedang dalam perjalanan");
        assertVersion(locked, input.expected_version);
        const resolution = await waitingResolution(tx, locked.id, resolutionId, step === "RETURN_CONFIRM" ? "RETURN" : step === "RESOLUTION_CANCEL" ? null : "LOSS");
        const line = lineOf(await loadLines(tx, locked.id), resolution.transfer_item_id);
        if (step === "LOSS_APPROVE" || step === "LOSS_REJECT") {
            // BR17: the recorder and every receipt checker of this transfer are barred; a system position too.
            if (resolution.recorded_by_id === actor.id || (await receiptCheckerIds(tx, locked.id)).has(actor.id)) {
                throw actorInvalid("Pencatat kehilangan dan pemeriksa penerimaan tidak dapat memutuskan kehilangan ini");
            }
        }
        const decided = { decided_by_id: actor.id, decided_by: actor.email, decided_at: new Date() };
        if (step === "RETURN_CONFIRM" || step === "LOSS_APPROVE") {
            const { route, warehouses } = await lockRoute(tx, locked);
            const toOutlet = step === "RETURN_CONFIRM" && route.source_outlet_id !== null;
            if (step === "RETURN_CONFIRM" && !toOutlet) {
                assertRouteUsable(locked, route, warehouses, ["source"]);
                // BR57: the return posts source stock. The loss approval posts from transit only and has no Warehouse check.
                await assertNotFrozen(tx, [sourceOf(route)]);
            }
            let group: string;
            if (toOutlet) {
                // BR78: a Retur difference goes back into RETURN at the source outlet, confirmed by the outlet key. The outlet is locked FOR SHARE (level 3)
                // after the Warehouses, and it must still be live. An outlet has no freeze (BR86).
                const outletId = requireSourceOutlet(locked);
                const outlet = (await lockOutlets(tx, [outletId])).get(outletId);
                if (!outlet) throw transferInvalid("Outlet tidak ditemukan");
                assertOutletUsable(outlet);
                group = await postItemOutletReceipt(tx, { id: locked.id, transit_id: route.transit_id, outlet_id: outletId }, [{ line, qty: resolution.qty }], {
                    actor: actor.email, reason: `Transfer ${route.document_number}: retur ke outlet`,
                });
            } else {
                const move = { line, qty: resolution.qty, from: route.transit_id, to: step === "RETURN_CONFIRM" ? sourceOf(route) : null };
                const label = step === "RETURN_CONFIRM" ? "retur" : `selisih hilang (${resolution.reason})`;
                group = await postStep(tx, locked, route, [move], actor, label);
            }
            await decideResolution(tx, resolution.id, { ...decided, status: "DONE", posting_group_id: group });
            await bumpCounters(tx, [step === "RETURN_CONFIRM"
                ? { line_id: line.id, pending: resolution.qty.negated(), returned: resolution.qty }
                : { line_id: line.id, pending: resolution.qty.negated(), lost: resolution.qty }]);
        } else {
            const data = step === "LOSS_REJECT" ? { ...decided, status: "REJECTED" as const, reject_reason: reason } : { status: "CANCELLED" as const };
            await decideResolution(tx, resolution.id, data);
            await bumpCounters(tx, [{ line_id: line.id, pending: resolution.qty.negated() }]);
        }
        const next = await statusAfterCounters(tx, locked.id);
        await transition(tx, locked, ["IN_TRANSIT"], next);
        await writeEvent(tx, { transfer_id: locked.id, action: step, status_before: "IN_TRANSIT", status_after: next, reason: step === "LOSS_REJECT" ? reason : null, actor: who, idempotency });
    });
}

/** BR16: a return counts when the source Warehouse confirms it. */
export const confirmReturn = (slug: string, id: string, input: RequestStockTransferActionDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => decideResolutionStep(slug, id, input, actor, "RETURN_CONFIRM");
/** BR17: an approved loss lowers the stock in transit. */
export const approveLoss = (slug: string, id: string, input: RequestStockTransferActionDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => decideResolutionStep(slug, id, input, actor, "LOSS_APPROVE");
export const rejectLoss = (slug: string, id: string, input: RequestStockTransferActionDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => decideResolutionStep(slug, id, input, actor, "LOSS_REJECT");
/** The receiver cancels a waiting return or loss; no stock changes. */
export const cancelResolution = (slug: string, id: string, input: RequestStockTransferActionDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => decideResolutionStep(slug, id, input, actor, "RESOLUTION_CANCEL");

// ─── Print data (BR22) ───────────────────────────────────────────────────────
const notYet = (message: string) => stateInvalid(message);

/**
 * The data of one printout; the web app writes the HTML. Each kind exists from its step (BR22), else 409:
 * packing list after the submit, surat jalan after the send, bukti penerimaan per accepted receipt,
 * berita acara selisih when a line differs or an outcome exists.
 */
export const printData = async (slug: string, query: QueryStockTransferPrintDTO, actor: TransferActor): Promise<ResponseStockTransferPrintDataDTO> => {
    const row = await prisma.stockTransfer.findFirst({ where: { AND: [{ slug }, transferScopeWhere(scopeOfActor(actor))] }, include: DETAIL_INCLUDE });
    if (!row) throw transferNotFound();
    const names = await loadActorNames(prisma, detailActorIds(row));
    const transfer = mapDetail(row, names);
    const base = { transfer: { ...transfer, items: transfer.items ?? [] }, generated_at: new Date() };
    const submitted = row.events.some((event) => event.action === "SUBMIT");
    if (query.kind === "PACKING_LIST") {
        if (!submitted) throw notYet("Packing list tersedia setelah draft diajukan");
        return { kind: "PACKING_LIST", ...base };
    }
    if (query.kind === "DELIVERY_NOTE") {
        if (row.sent_at === null) throw notYet("Surat jalan tersedia setelah barang dikirim");
        return { kind: "DELIVERY_NOTE", ...base };
    }
    if (query.kind === "RECEIPT_PROOF") {
        const receipt = (transfer.receipts ?? []).find((candidate) => candidate.id === query.receipt);
        if (!receipt) throw transferNotFound();
        if (receipt.status !== "ACCEPTED") throw notYet("Bukti penerimaan tersedia setelah pemeriksaan diterima");
        return { kind: "RECEIPT_PROOF", ...base, receipt };
    }
    const resolutions = transfer.resolutions ?? [];
    // A difference is known once a receipt is accepted; before that, goods in transit are not a difference.
    const differs = row.receipts.some((receipt) => receipt.status === "ACCEPTED") && row.items.some((item) => item.sent_qty.minus(item.received_qty).greaterThan(0));
    if (row.sent_at === null || (!differs && resolutions.length === 0)) throw notYet("Berita acara selisih tersedia saat ada selisih, retur, atau kehilangan");
    return { kind: "DIFFERENCE_REPORT", ...base, resolutions };
};
