import { Prisma, type MovementEntityType, type StockTransferStatus } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { nextStockDocumentNumber } from "../../../../lib/stock-document-number.js";
import type {
    QueryStockTransferPrintDTO,
    ResponseStockTransferPrintDataDTO,
    RequestStockTransferPrepareDTO,
    RequestStockTransferReceiptDTO,
    RequestStockTransferResolutionDTO,
    QueryStockTransferDTO,
    QueryStockTransferItemOptionDTO,
    QueryStockTransferWarehouseOptionDTO,
    RequestStockTransferActionDTO,
    RequestStockTransferDTO,
    ResponseStockTransferDTO,
    ResponseStockTransferItemOptionDTO,
    ResponseStockTransferListDTO,
    ResponseStockTransferWarehouseOptionDTO,
    StockTransferLineInputDTO,
} from "./transfer.schema.js";
import { ValidationError } from "../../../../lib/errors.js";
import { ResponseStockTransferSchema } from "./transfer.schema.js";
import { NEXT_STEP_INCLUDE, myTasksWhere, transferNextSteps } from "./internal/transfer-next-steps.shared.js";
import {
    DETAIL_INCLUDE, STATUS_GROUPS, assertVersion, assertWarehousesUsable, detailActorIds, dec, groupOfStatus,
    loadActorNames, lockIdempotencyKey, lockTransfer, lockWarehouses, mapDetail, mapHeader, quantityInvalid,
    reasonRequired, pendingExists, resolveActor, serverPeriod, stateInvalid, toQty, transferNotFound, transferIdempotency, transferInvalid,
    assertSupplyRoute, assertTransferSide, scopeOfActor, slugInScope, transferScopeWhere, type TransferSide,
    findReplay, storeResponse, writeEvent, assertLineInputs, assertWarehouseUsable, bumpCounters, decideReceipt, decideResolution, insertReceipt,
    insertResolution, isClosed, lineOf, loadLines, markSent, postMoves, preparedTotal, preparerIds, readPolicySwitches,
    receiptCheckerIds, savePrepared, actorInvalid, systemWarehouseId, takeSharedPolicyLock, freeQty,
    type ItemSums, type LockedTransfer, type ResolvedActor, type TransferActor, type TransferClient,
    type TransferIdempotency,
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

/** Detail of a transfer by slug: lines, receipts, outcomes, and history. Two queries. A transfer outside the scope is a 404 (BR31). */
export const detail = async (slug: string, actor: TransferActor): Promise<ResponseStockTransferDTO> => {
    const row = await prisma.stockTransfer.findFirst({ where: { AND: [{ slug }, transferScopeWhere(scopeOfActor(actor))] }, include: DETAIL_INCLUDE });
    if (!row) throw transferNotFound();
    // Every open step of the document (C5), from the rows that the detail already loaded.
    return { ...mapDetail(row, await loadActorNames(prisma, detailActorIds(row))), next_steps: transferNextSteps(row, actor) };
};

// The scope condition is its own `AND` member, so no filter of the query can widen it (BR31, AB13).
const listWhere = (query: QueryStockTransferDTO, actor: TransferActor): Prisma.StockTransferWhereInput => ({
    AND: [
        transferScopeWhere(scopeOfActor(actor)),
        {
            ...(query.search && { document_number: { contains: query.search, mode: "insensitive" } }),
            ...(query.entity_type && { entity_type: query.entity_type }),
            ...(query.source_warehouse && { source_warehouse: { slug: query.source_warehouse } }),
            ...(query.destination_warehouse && { destination_warehouse: { slug: query.destination_warehouse } }),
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

    const [rows, total, grouped, myTasksTotal] = await Promise.all([
        where.then((filter) => prisma.stockTransfer.findMany({
            where: filter, skip, take,
            orderBy: [{ [query.sortBy]: query.sortOrder }, { id: "asc" }],
            include: {
                source_warehouse: { select: { slug: true, name: true } }, destination_warehouse: { select: { slug: true, name: true } },
                ...NEXT_STEP_INCLUDE,
            },
        })),
        where.then((filter) => prisma.stockTransfer.count({ where: filter })),
        prisma.stockTransfer.groupBy({ by: ["status"], where: base, _count: { _all: true } }),
        myTasks.then((filter) => prisma.stockTransfer.count({ where: { AND: [base, filter] } })),
    ]);
    const ids = rows.map((row) => row.id);
    const [sums, names] = await Promise.all([
        ids.length === 0 ? Promise.resolve([]) : prisma.stockTransferItem.groupBy({
            by: ["transfer_id"], where: { transfer_id: { in: ids } }, _count: { _all: true },
            _sum: { requested_qty: true, prepared_qty: true, sent_qty: true, received_qty: true, returned_qty: true, lost_qty: true },
        }),
        loadActorNames(prisma, rows.flatMap((row) => [row.sent_by_id, row.cancelled_by_id])),
    ]);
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
            next_steps: transferNextSteps(row, actor).filter((step) => step.can_act),
        })),
        total, page: query.page, take, query, group_counts,
    };
};

/**
 * Warehouses with the STANDARD role for the pickers and filters (BR35, A22). `filter` and `source`: the scope of the
 * actor. `destination`: the Warehouses supplied from the source; an unknown, trashed, or out-of-scope source gives
 * an empty list, and the destinations are not limited by the scope (the maker sees where it may send).
 */
export const warehouseOptions = async (query: QueryStockTransferWarehouseOptionDTO, actor: TransferActor): Promise<ResponseStockTransferWarehouseOptionDTO[]> => {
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
        return supplied.map((row) => row.warehouse);
    }
    const rows = await prisma.warehouse.findMany({
        where: { stock_role: "STANDARD", deleted_at: null, ...(scope.all ? {} : { slug: { in: scope.slugs } }) },
        select: { slug: true, name: true, type: true },
        orderBy: [{ name: "asc" }, { slug: "asc" }],
        take: 500,
    });
    return rows;
};

const ITEM_OPTIONS_MAX = 100;
const likePattern = (search: string): string => `%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

/**
 * Items with their GOOD and REJECT stock of the current month at the source Warehouse, in one batched read.
 * Items without stock are left out. The Warehouse lookup is the only other query.
 */
export const itemOptions = async (query: QueryStockTransferItemOptionDTO, actor: TransferActor): Promise<ResponseStockTransferItemOptionDTO[]> => {
    // BR29, A17: a source outside the scope answers like a missing one.
    if (!slugInScope(scopeOfActor(actor), query.source_warehouse)) throw transferInvalid("Gudang asal tidak ditemukan");
    const warehouse = await prisma.warehouse.findFirst({
        where: { slug: query.source_warehouse, deleted_at: null, stock_role: "STANDARD", type: { has: query.entity_type === "RM" ? "RAW_MATERIAL" : "FINISH_GOODS" } },
        select: { id: true },
    });
    if (!warehouse) throw transferInvalid("Gudang asal tidak ditemukan");
    const { period } = serverPeriod();
    const pattern = query.search ? likePattern(query.search) : null;
    type Row = { slug: string; code: string | null; name: string; good_qty: Prisma.Decimal; reject_qty: Prisma.Decimal };
    const rows = query.entity_type === "RM"
        ? await prisma.$queryRaw<Row[]>`
            SELECT i.slug, i.barcode AS code, i.name,
                   COALESCE(SUM(s.qty) FILTER (WHERE s.stock_condition = 'GOOD'), 0) AS good_qty,
                   COALESCE(SUM(s.qty) FILTER (WHERE s.stock_condition = 'REJECT'), 0) AS reject_qty
            FROM rm_stocks s JOIN raw_materials i ON i.id = s.rm_id
            WHERE s.location_id = ${warehouse.id} AND s.period_month = ${period}::date
              AND s.stock_condition IN ('GOOD', 'REJECT') AND i.deleted_at IS NULL
              AND (${pattern}::text IS NULL OR i.name ILIKE ${pattern} OR i.barcode ILIKE ${pattern})
            GROUP BY i.id, i.slug, i.barcode, i.name
            HAVING SUM(s.qty) > 0
            ORDER BY i.name ASC, i.slug ASC LIMIT ${ITEM_OPTIONS_MAX}`
        : await prisma.$queryRaw<Row[]>`
            SELECT i.slug, i.code AS code, i.name,
                   COALESCE(SUM(s.qty) FILTER (WHERE s.stock_condition = 'GOOD'), 0) AS good_qty,
                   COALESCE(SUM(s.qty) FILTER (WHERE s.stock_condition = 'REJECT'), 0) AS reject_qty
            FROM fg_stocks s JOIN finish_goods i ON i.id = s.fg_id
            WHERE s.location_id = ${warehouse.id} AND s.period_month = ${period}::date
              AND s.stock_condition IN ('GOOD', 'REJECT') AND i.deleted_at IS NULL
              AND (${pattern}::text IS NULL OR i.name ILIKE ${pattern} OR i.code ILIKE ${pattern})
            GROUP BY i.id, i.slug, i.code, i.name
            HAVING SUM(s.qty) > 0
            ORDER BY i.name ASC, i.slug ASC LIMIT ${ITEM_OPTIONS_MAX}`;
    return rows.map((row) => ({ slug: row.slug, code: row.code, name: row.name, good_qty: toQty(row.good_qty), reject_qty: toQty(row.reject_qty) }));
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
type ResolvedLine = { item_id: string; stock_condition: "GOOD" | "REJECT"; qty: number };

/** Resolves the item slugs of one entity type in one query and checks BR1, BR4, A1, and A2. */
async function resolveLines(tx: TransferClient, entity: MovementEntityType, lines: readonly StockTransferLineInputDTO[]): Promise<ResolvedLine[]> {
    const slugs = [...new Set(lines.map((line) => line.item_slug))];
    // A line appears once per item and condition; the unique index is the backstop (D13).
    if (new Set(lines.map((line) => `${line.item_slug}|${line.stock_condition}`)).size !== lines.length) {
        throw transferInvalid("Baris tidak boleh duplikat");
    }
    const found = entity === "RM"
        ? await tx.rawMaterial.findMany({ where: { slug: { in: slugs }, deleted_at: null }, select: { id: true, slug: true } })
        : await tx.finishGood.findMany({ where: { slug: { in: slugs }, deleted_at: null }, select: { id: true, slug: true } });
    const ids = new Map(found.map((item) => [item.slug, item.id]));
    return lines.map((line) => {
        const itemId = ids.get(line.item_slug);
        if (!itemId) throw transferInvalid(`Item tidak ditemukan sebagai ${entity}`);
        if (entity === "FG" && !Number.isInteger(line.qty)) throw quantityInvalid("Qty FG harus bilangan bulat");
        return { item_id: itemId, stock_condition: line.stock_condition, qty: line.qty };
    });
}

const lineData = (entity: MovementEntityType, line: ResolvedLine) => ({
    ...(entity === "RM" ? { rm_id: line.item_id } : { fg_id: line.item_id }),
    stock_condition: line.stock_condition,
    requested_qty: line.qty,
});

// One nested write: the old lines go and the new ones come in the same statement order (D03).
async function replaceLines(tx: TransferClient, transferId: string, entity: MovementEntityType, lines: readonly ResolvedLine[]): Promise<void> {
    await tx.stockTransfer.update({
        where: { id: transferId },
        data: { items: { deleteMany: {}, create: lines.map((line) => lineData(entity, line)) } },
    });
}

type DraftFields = {
    entity_type: MovementEntityType; source_slug: string; destination_slug: string; notes: string | null; items: StockTransferLineInputDTO[];
};

/** Locks both Warehouses (level 3), then checks BR2, BR3, and the supply route (BR34) on their committed state. Returns their ids. */
async function lockAndCheckWarehouses(tx: TransferClient, fields: Pick<DraftFields, "entity_type" | "source_slug" | "destination_slug">): Promise<{ source_id: string; destination_id: string }> {
    const found = await tx.warehouse.findMany({ where: { slug: { in: [fields.source_slug, fields.destination_slug] } }, select: { id: true, slug: true } });
    const source = found.find((row) => row.slug === fields.source_slug);
    const destination = found.find((row) => row.slug === fields.destination_slug);
    if (!source || !destination) throw transferInvalid("Gudang tidak ditemukan");
    const locked = await lockWarehouses(tx, [source.id, destination.id]);
    const sourceRow = locked.get(source.id);
    const destinationRow = locked.get(destination.id);
    if (!sourceRow || !destinationRow) throw transferInvalid("Gudang tidak ditemukan");
    assertWarehousesUsable(fields.entity_type, sourceRow, destinationRow);
    await assertSupplyRoute(tx, source.id, destination.id);
    return { source_id: source.id, destination_id: destination.id };
}

/** The shared allocator takes the next number of the Jakarta month; its row lock lasts to the commit (A3). */
const issueDocumentNumber = (tx: TransferClient): Promise<string> => nextStockDocumentNumber("TRF", tx, serverPeriod().key);

const requiredOnCreate = (): ValidationError => new ValidationError("Data transfer belum lengkap");

/**
 * Creates a draft (AC1–AC3). The key lock comes first so identical parallel requests make one document;
 * the Warehouses are then locked FOR SHARE, so an archive or role change cannot commit in between.
 */
export const create = async (input: RequestStockTransferDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => {
    const { entity_type, source_warehouse_slug, destination_warehouse_slug, items, expected_version, idempotency_key, ...rest } = input;
    if (!entity_type || !source_warehouse_slug || !destination_warehouse_slug || !items || expected_version !== undefined) throw requiredOnCreate();
    // BR29, A17: the scope reads only the token, so a request outside it takes no lock and writes nothing.
    if (!slugInScope(scopeOfActor(actor), source_warehouse_slug)) throw transferInvalid("Gudang tidak ditemukan");
    const idempotency = transferIdempotency("CREATE", actor, idempotency_key, {
        entity_type, source_warehouse_slug, destination_warehouse_slug, notes: rest.notes ?? null,
        items: items.map((line) => ({ ...line })),
    });
    return prisma.$transaction(async (tx) => {
        await lockIdempotencyKey(tx, idempotency);
        const replay = await findReplay(tx, idempotency);
        if (replay) return replayOf(tx, replay);

        const warehouses = await lockAndCheckWarehouses(tx, { entity_type, source_slug: source_warehouse_slug, destination_slug: destination_warehouse_slug });
        const lines = await resolveLines(tx, entity_type, items);
        const who = await resolveActor(tx, actor);
        const documentNumber = await issueDocumentNumber(tx);
        const created = await tx.stockTransfer.create({
            data: {
                slug: documentNumber.toLowerCase(), document_number: documentNumber, entity_type, status: "DRAFT",
                source_warehouse_id: warehouses.source_id, destination_warehouse_id: warehouses.destination_id,
                notes: rest.notes?.trim() || null, created_by_id: actor.id, created_by: actor.email,
                items: { create: lines.map((line) => lineData(entity_type, line)) },
            },
            select: { id: true },
        });
        await writeEvent(tx, { transfer_id: created.id, action: "CREATE", status_before: null, status_after: "DRAFT", actor: who, idempotency });
        return respondWith(tx, idempotency, created.id);
    }, TX_OPTIONS);
};

// Runs one action on an existing transfer under the lock order: transfer row, replay check, then `run`.
async function withTransfer(
    slug: string, actor: TransferActor, idempotency: TransferIdempotency, side: TransferSide,
    run: (tx: TransferClient, locked: LockedTransfer, who: ResolvedActor) => Promise<void>,
    options: { policy?: "shared" } = {},
): Promise<ResponseStockTransferDTO> {
    return prisma.$transaction(async (tx) => {
        // Level 1: the policy lock, shared by a request-send and a saved receipt check (N4).
        if (options.policy === "shared") await takeSharedPolicyLock(tx);
        const locked = await lockTransfer(tx, slug);
        // Scope before replay (A23, AB16): a lost scope never returns a stored response.
        assertTransferSide(locked, actor, side);
        const replay = await findReplay(tx, idempotency);
        if (replay) return replayOf(tx, replay);
        await run(tx, locked, await resolveActor(tx, actor));
        return respondWith(tx, idempotency, locked.id);
    }, TX_OPTIONS);
}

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

/** Edits a draft (BR5): any holder of the write key; the lines are replaced when `items` is sent. */
export const edit = async (slug: string, input: RequestStockTransferDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => {
    const { expected_version, idempotency_key, ...fields } = input;
    if (expected_version === undefined) throw new ValidationError("Versi dokumen wajib diisi");
    const idempotency = transferIdempotency("EDIT", actor, idempotency_key, {
        slug, expected_version, entity_type: fields.entity_type ?? null, source_warehouse_slug: fields.source_warehouse_slug ?? null,
        destination_warehouse_slug: fields.destination_warehouse_slug ?? null, notes: fields.notes ?? null,
        items: fields.items?.map((line) => ({ ...line })) ?? null,
    });
    return withTransfer(slug, actor, idempotency, "source", async (tx, locked, who) => {
        assertStatus(locked, ["DRAFT"], "Hanya draft yang dapat diubah");
        assertVersion(locked, expected_version);
        const current = await tx.stockTransfer.findUniqueOrThrow({
            where: { id: locked.id },
            select: { notes: true, source_warehouse: { select: { slug: true } }, destination_warehouse: { select: { slug: true } } },
        });
        const entity_type = fields.entity_type ?? locked.entity_type;
        if (entity_type !== locked.entity_type && !fields.items) throw transferInvalid("Ubah jenis transfer harus disertai baris baru");
        const source_slug = fields.source_warehouse_slug ?? current.source_warehouse.slug;
        // BR29, A17: a new source outside the scope answers like a missing Warehouse, before the Warehouse locks.
        if (!slugInScope(scopeOfActor(actor), source_slug)) throw transferInvalid("Gudang tidak ditemukan");
        const destination_slug = fields.destination_warehouse_slug ?? current.destination_warehouse.slug;
        const warehouses = await lockAndCheckWarehouses(tx, { entity_type, source_slug, destination_slug });
        const lines = fields.items ? await resolveLines(tx, entity_type, fields.items) : null;
        const notes = fields.notes !== undefined ? fields.notes.trim() || null : current.notes;
        if (lines) {
            await replaceLines(tx, locked.id, entity_type, lines);
        }
        await transition(tx, locked, ["DRAFT"], "DRAFT", {
            entity_type, notes, source_warehouse_id: warehouses.source_id, destination_warehouse_id: warehouses.destination_id,
        });
        await writeEvent(tx, { transfer_id: locked.id, action: "EDIT", status_before: "DRAFT", status_after: "DRAFT", actor: who, idempotency });
    });
};

/** DRAFT → PACKING_LIST at once (BR7). At least one line (the create already holds one). */
export const submit = async (slug: string, input: RequestStockTransferActionDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => {
    const idempotency = transferIdempotency("SUBMIT", actor, input.idempotency_key, { slug, expected_version: input.expected_version ?? null });
    return withTransfer(slug, actor, idempotency, "source", async (tx, locked, who) => {
        assertStatus(locked, ["DRAFT"], "Hanya draft yang dapat diajukan");
        assertVersion(locked, input.expected_version);
        if ((await tx.stockTransferItem.count({ where: { transfer_id: locked.id } })) === 0) throw transferInvalid("Dokumen belum punya baris");
        // BR2, BR3, BR34: the Warehouses are locked FOR SHARE (level 3), then the pair is checked again on its committed state.
        const warehouses = await lockWarehouses(tx, [locked.source_warehouse_id, locked.destination_warehouse_id]);
        const source = warehouses.get(locked.source_warehouse_id);
        const destination = warehouses.get(locked.destination_warehouse_id);
        if (!source || !destination) throw transferInvalid("Gudang tidak ditemukan");
        assertWarehousesUsable(locked.entity_type, source, destination);
        await assertSupplyRoute(tx, source.id, destination.id);
        await transition(tx, locked, ["DRAFT"], "PACKING_LIST");
        await writeEvent(tx, { transfer_id: locked.id, action: "SUBMIT", status_before: "DRAFT", status_after: "PACKING_LIST", actor: who, idempotency });
    });
};

const BEFORE_SEND = ["DRAFT", "PACKING_LIST", "PREPARED", "PENDING_SEND_APPROVAL", "READY_TO_SEND"] as const satisfies readonly StockTransferStatus[];

/** Cancels before send with a reason (BR5, AC6). No stock changes. */
export const cancel = async (slug: string, input: RequestStockTransferActionDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => {
    const reason = input.reason?.trim();
    if (!reason) throw reasonRequired();
    const idempotency = transferIdempotency("CANCEL", actor, input.idempotency_key, { slug, expected_version: input.expected_version ?? null, reason });
    return withTransfer(slug, actor, idempotency, "source", async (tx, locked, who) => {
        assertStatus(locked, BEFORE_SEND, "Transfer yang sudah dikirim atau selesai tidak dapat dibatalkan");
        assertVersion(locked, input.expected_version);
        await transition(tx, locked, BEFORE_SEND, "CANCELLED", {
            cancel_reason: reason, cancelled_by_id: actor.id, cancelled_by: actor.email, cancelled_at: new Date(),
        });
        await writeEvent(tx, { transfer_id: locked.id, action: "CANCEL", status_before: locked.status, status_after: "CANCELLED", reason, actor: who, idempotency });
    });
};


// ─── Prepare, request-send, and the send approval (BR6–BR10) ─────────────────
const PREPARABLE = ["PACKING_LIST", "PREPARED"] as const satisfies readonly StockTransferStatus[];

/** BR9: 0 to the packing list quantity per line; a line that is not named keeps its quantity. */
async function applyPrepared(tx: TransferClient, transfer: LockedTransfer, items: readonly { line_id: string; prepared_qty: number }[]): Promise<void> {
    const entries = items.map((item) => ({ line_id: item.line_id, qty: item.prepared_qty }));
    assertLineInputs(transfer.entity_type, entries);
    const lines = await loadLines(tx, transfer.id);
    for (const entry of entries) {
        const line = lineOf(lines, entry.line_id);
        if (entry.qty < 0) throw quantityInvalid("Qty disiapkan tidak boleh negatif");
        if (dec(entry.qty).greaterThan(line.requested_qty)) throw quantityInvalid("Qty disiapkan melebihi qty packing list");
    }
    await savePrepared(tx, entries);
}

/** Saves the prepared quantities (AC12). The status becomes PREPARED. */
export const prepare = async (slug: string, input: RequestStockTransferPrepareDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => {
    const { items } = input;
    if (!items) throw new ValidationError("Baris wajib diisi");
    const idempotency = transferIdempotency("PREPARE", actor, input.idempotency_key, { slug, expected_version: input.expected_version ?? null, items: items.map((item) => ({ ...item })) });
    return withTransfer(slug, actor, idempotency, "source", async (tx, locked, who) => {
        assertStatus(locked, PREPARABLE, "Qty hanya dapat disiapkan pada packing list");
        assertVersion(locked, input.expected_version);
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
    return withTransfer(slug, actor, idempotency, "source", async (tx, locked, who) => {
        assertStatus(locked, PREPARABLE, "Pengajuan kirim hanya dari packing list yang sudah disiapkan");
        assertVersion(locked, input.expected_version);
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
    return withTransfer(slug, actor, idempotency, "source", async (tx, locked, who) => {
        assertStatus(locked, ["PENDING_SEND_APPROVAL"], "Persiapan tidak sedang menunggu persetujuan kirim");
        assertVersion(locked, input.expected_version);
        await assertNotPreparer(tx, locked.id, actor);
        const next = decision === "APPROVE" ? "READY_TO_SEND" : "PREPARED";
        await transition(tx, locked, ["PENDING_SEND_APPROVAL"], next);
        await writeEvent(tx, { transfer_id: locked.id, action, status_before: "PENDING_SEND_APPROVAL", status_after: next, reason: decision === "REJECT" ? reason : null, actor: who, idempotency });
    });
}

export const approveSend = (slug: string, input: RequestStockTransferActionDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => decideSend(slug, input, actor, "APPROVE");
export const rejectSend = (slug: string, input: RequestStockTransferActionDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => decideSend(slug, input, actor, "REJECT");

// ─── Posting steps ───────────────────────────────────────────────────────────
type Route = { entity: MovementEntityType; document_number: string; source_id: string; destination_id: string; transit_id: string };

/** Locks the Warehouses of a step in sorted id order (level 3) and returns the ones the step needs. */
async function lockRoute(tx: TransferClient, locked: LockedTransfer): Promise<{ route: Route; warehouses: Awaited<ReturnType<typeof lockWarehouses>> }> {
    const transfer = await tx.stockTransfer.findUniqueOrThrow({ where: { id: locked.id }, select: { document_number: true } });
    const transitId = await systemWarehouseId(tx);
    const warehouses = await lockWarehouses(tx, [locked.source_warehouse_id, locked.destination_warehouse_id, transitId]);
    return {
        route: { entity: locked.entity_type, document_number: transfer.document_number, source_id: locked.source_warehouse_id, destination_id: locked.destination_warehouse_id, transit_id: transitId },
        warehouses,
    };
}

const warehouseOf = (warehouses: Awaited<ReturnType<typeof lockWarehouses>>, id: string) => {
    const row = warehouses.get(id);
    if (!row) throw transferInvalid("Gudang tidak ditemukan");
    return row;
};

/** The status after a step that changed the counters: COMPLETED when nothing is open or waiting (BR18). */
async function statusAfterCounters(tx: TransferClient, transferId: string): Promise<StockTransferStatus> {
    return (await isClosed(tx, transferId)) ? "COMPLETED" : "IN_TRANSIT";
}

/** Posts the prepared quantity: source falls, Dalam Perjalanan rises, in one posting (BR10, BR11). */
export const send = async (slug: string, input: RequestStockTransferActionDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => {
    const idempotency = transferIdempotency("SEND", actor, input.idempotency_key, { slug, expected_version: input.expected_version ?? null });
    return withTransfer(slug, actor, idempotency, "source", async (tx, locked, who) => {
        assertStatus(locked, ["READY_TO_SEND"], "Transfer belum siap dikirim");
        assertVersion(locked, input.expected_version);
        const { route, warehouses } = await lockRoute(tx, locked);
        assertWarehousesUsable(route.entity, warehouseOf(warehouses, route.source_id), warehouseOf(warehouses, route.destination_id));
        const lines = await loadLines(tx, locked.id);
        const moves = lines.map((line) => ({ line, qty: line.prepared_qty, from: route.source_id, to: route.transit_id }));
        if (!moves.some((move) => move.qty.greaterThan(0))) throw quantityInvalid("Belum ada qty yang disiapkan untuk dikirim");
        const group = await postMoves(tx, route.entity, moves, { actor: actor.email, reason: `Transfer ${route.document_number}: kirim` });
        await markSent(tx, locked.id);
        await transition(tx, locked, ["READY_TO_SEND"], "IN_TRANSIT", { send_posting_group_id: group, sent_by_id: actor.id, sent_by: actor.email, sent_at: new Date() });
        await writeEvent(tx, { transfer_id: locked.id, action: "SEND", status_before: "READY_TO_SEND", status_after: "IN_TRANSIT", actor: who, idempotency });
    });
};

// ─── Receipt check (BR12–BR14, A14) ──────────────────────────────────────────
/** Saves a receipt check. Switch on: the quantity waits. Switch off: it posts at once (AC19). */
export const saveReceipt = async (slug: string, input: RequestStockTransferReceiptDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => {
    const idempotency = transferIdempotency("RECEIPT_SAVE", actor, input.idempotency_key, { slug, expected_version: input.expected_version, items: input.items.map((item) => ({ ...item })) });
    return withTransfer(slug, actor, idempotency, "destination", async (tx, locked, who) => {
        assertStatus(locked, ["IN_TRANSIT"], "Penerimaan hanya untuk transfer yang sedang dalam perjalanan");
        assertVersion(locked, input.expected_version);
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
            const { route, warehouses } = await lockRoute(tx, locked);
            assertWarehouseUsable(route.entity, warehouseOf(warehouses, route.destination_id));
            const group = await postMoves(tx, route.entity, received.map(({ line, qty }) => ({ line, qty, from: route.transit_id, to: route.destination_id })), { actor: actor.email, reason: `Transfer ${route.document_number}: terima` });
            await insertReceipt(tx, { transfer_id: locked.id, sequence, approval_required: false, actor: who, posting_group_id: group, lines: lineQty });
            await bumpCounters(tx, lineQty.map((row) => ({ line_id: row.line_id, received: row.qty })));
        }
        const next = await statusAfterCounters(tx, locked.id);
        await transition(tx, locked, ["IN_TRANSIT"], next);
        await writeEvent(tx, { transfer_id: locked.id, action: "RECEIPT_SAVE", status_before: "IN_TRANSIT", status_after: next, actor: who, idempotency });
    }, { policy: "shared" });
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
    return withTransfer(slug, actor, idempotency, "destination", async (tx, locked, who) => {
        assertStatus(locked, ["IN_TRANSIT"], "Transfer tidak sedang dalam perjalanan");
        assertVersion(locked, input.expected_version);
        const receipt = await waitingReceipt(tx, locked.id, receiptId);
        if (receipt.checked_by_id === actor.id) throw actorInvalid("Pemeriksa penerimaan tidak dapat memutuskan pemeriksaannya sendiri");
        const lines = await loadLines(tx, locked.id);
        const quantities = receipt.items.map((item) => ({ line: lineOf(lines, item.transfer_item_id), qty: item.qty }));
        const decided = { decided_by_id: actor.id, decided_by: actor.email, decided_at: new Date() };
        if (decision === "APPROVE") {
            const { route, warehouses } = await lockRoute(tx, locked);
            assertWarehouseUsable(route.entity, warehouseOf(warehouses, route.destination_id));
            const group = await postMoves(tx, route.entity, quantities.map(({ line, qty }) => ({ line, qty, from: route.transit_id, to: route.destination_id })), { actor: actor.email, reason: `Transfer ${route.document_number}: terima` });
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
    return withTransfer(slug, actor, idempotency, "destination", async (tx, locked, who) => {
        assertStatus(locked, ["IN_TRANSIT"], "Selisih hanya dapat diselesaikan saat transfer dalam perjalanan");
        assertVersion(locked, input.expected_version);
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
    return withTransfer(slug, actor, idempotency, step === "RETURN_CONFIRM" ? "source" : "destination", async (tx, locked, who) => {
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
            if (step === "RETURN_CONFIRM") assertWarehouseUsable(route.entity, warehouseOf(warehouses, route.source_id));
            const move = { line, qty: resolution.qty, from: route.transit_id, to: step === "RETURN_CONFIRM" ? route.source_id : null };
            const label = step === "RETURN_CONFIRM" ? "retur" : `selisih hilang (${resolution.reason})`;
            const group = await postMoves(tx, route.entity, [move], { actor: actor.email, reason: `Transfer ${route.document_number}: ${label}` });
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
