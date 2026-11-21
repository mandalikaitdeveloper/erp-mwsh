import { Prisma, type MovementEntityType, type StockTransferStatus } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type {
    QueryStockTransferDTO,
    QueryStockTransferItemOptionDTO,
    RequestStockTransferActionDTO,
    RequestStockTransferDTO,
    ResponseStockTransferDTO,
    ResponseStockTransferItemOptionDTO,
    ResponseStockTransferListDTO,
    ResponseStockTransferWarehouseOptionDTO,
    StockTransferLineInputDTO,
} from "./transfer.schema.js";
import { ValidationError } from "../../../../lib/errors.js";
import {
    DETAIL_INCLUDE, STATUS_GROUPS, assertVersion, assertWarehousesUsable, detailActorIds, dec, groupOfStatus,
    loadActorNames, lockIdempotencyKey, lockTransfer, lockWarehouses, mapDetail, mapHeader, quantityInvalid,
    reasonRequired, resolveActor, serverPeriod, stateInvalid, toQty, transferNotFound, transferIdempotency, transferInvalid,
    findReplay, writeEvent,
    type ItemSums, type LockedTransfer, type ResolvedActor, type TransferActor, type TransferClient,
    type TransferIdempotency, type TransferHeaderRow,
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

/** Detail of a transfer by slug: lines, receipts, outcomes, and history. Two queries. */
export const detail = async (slug: string): Promise<ResponseStockTransferDTO> => {
    const row = await prisma.stockTransfer.findUnique({ where: { slug }, include: DETAIL_INCLUDE });
    if (!row) throw transferNotFound();
    return mapDetail(row, await loadActorNames(prisma, detailActorIds(row)));
};

const listWhere = (query: QueryStockTransferDTO): Prisma.StockTransferWhereInput => ({
    ...(query.search && { document_number: { contains: query.search, mode: "insensitive" } }),
    ...(query.entity_type && { entity_type: query.entity_type }),
    ...(query.source_warehouse && { source_warehouse: { slug: query.source_warehouse } }),
    ...(query.destination_warehouse && { destination_warehouse: { slug: query.destination_warehouse } }),
});

const emptyCounts = (): ResponseStockTransferListDTO["group_counts"] =>
    ({ draft: 0, preparing: 0, pending_approval: 0, ready_to_send: 0, in_transit: 0, completed: 0, cancelled: 0 });

/**
 * List with the count per status group for the other filters. Queries (constant, no loop): the page, its
 * total, the grouped status counts, the grouped line sums of the page, and the actor names (D09, N10).
 */
export const list = async (query: QueryStockTransferDTO): Promise<ResponseStockTransferListDTO> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const base = listWhere(query);
    const where: Prisma.StockTransferWhereInput = query.status_group ? { ...base, status: { in: [...STATUS_GROUPS[query.status_group]] } } : base;

    const [rows, total, grouped] = await Promise.all([
        prisma.stockTransfer.findMany({
            where, skip, take,
            orderBy: [{ [query.sortBy]: query.sortOrder }, { id: "asc" }],
            include: { source_warehouse: { select: { slug: true, name: true } }, destination_warehouse: { select: { slug: true, name: true } } },
        }),
        prisma.stockTransfer.count({ where }),
        prisma.stockTransfer.groupBy({ by: ["status"], where: base, _count: { _all: true } }),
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
    const empty: ItemSums = { count: 0, requested: dec(0), prepared: dec(0), sent: dec(0), open: dec(0) };
    return {
        items: rows.map((row: TransferHeaderRow) => mapHeader(row, byTransfer.get(row.id) ?? empty, names)),
        total, page: query.page, take, query, group_counts,
    };
};

/** Warehouses with the STANDARD role for the pickers and filters. */
export const warehouseOptions = async (): Promise<ResponseStockTransferWarehouseOptionDTO[]> => {
    const rows = await prisma.warehouse.findMany({
        where: { stock_role: "STANDARD", deleted_at: null },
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
export const itemOptions = async (query: QueryStockTransferItemOptionDTO): Promise<ResponseStockTransferItemOptionDTO[]> => {
    const warehouse = await prisma.warehouse.findFirst({ where: { slug: query.source_warehouse, deleted_at: null, stock_role: "STANDARD" }, select: { id: true } });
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
              AND s.stock_condition IN ('GOOD', 'REJECT')
              AND (${pattern}::text IS NULL OR i.name ILIKE ${pattern} OR i.code ILIKE ${pattern})
            GROUP BY i.id, i.slug, i.code, i.name
            HAVING SUM(s.qty) > 0
            ORDER BY i.name ASC, i.slug ASC LIMIT ${ITEM_OPTIONS_MAX}`;
    return rows.map((row) => ({ slug: row.slug, code: row.code, name: row.name, good_qty: toQty(row.good_qty), reject_qty: toQty(row.reject_qty) }));
};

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
        : await tx.finishGood.findMany({ where: { slug: { in: slugs } }, select: { id: true, slug: true } });
    const ids = new Map(found.map((item) => [item.slug, item.id]));
    return lines.map((line) => {
        const itemId = ids.get(line.item_slug);
        if (!itemId) throw transferInvalid(`Item ${line.item_slug} tidak ditemukan sebagai ${entity}`);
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

/** Locks both Warehouses (level 3), then checks BR2 and BR3 on their committed state. Returns their ids. */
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
    return { source_id: source.id, destination_id: destination.id };
}

/** One statement allocates the next number of the Jakarta month; its row lock lasts to the commit (A3). */
async function issueDocumentNumber(tx: TransferClient): Promise<string> {
    const { key } = serverPeriod();
    const [row] = await tx.$queryRaw<Array<{ sequence_value: number }>>`
        INSERT INTO stock_document_sequences (document_type, period_key, next_value, updated_at)
        VALUES ('TRF'::"StockDocumentSequenceType", ${key}, 2, NOW() AT TIME ZONE 'UTC')
        ON CONFLICT (document_type, period_key)
        DO UPDATE SET next_value = stock_document_sequences.next_value + 1, updated_at = NOW() AT TIME ZONE 'UTC'
        WHERE stock_document_sequences.next_value <= 99999
        RETURNING next_value - 1 AS sequence_value
    `;
    if (!row) throw stateInvalid("Nomor dokumen transfer bulan ini sudah habis");
    return `TRF-${key}-${String(row.sequence_value).padStart(5, "0")}`;
}

const requiredOnCreate = (): ValidationError => new ValidationError("Data transfer belum lengkap");

/**
 * Creates a draft (AC1–AC3). The key lock comes first so identical parallel requests make one document;
 * the Warehouses are then locked FOR SHARE, so an archive or role change cannot commit in between.
 */
export const create = async (input: RequestStockTransferDTO, actor: TransferActor): Promise<ResponseStockTransferDTO> => {
    const { entity_type, source_warehouse_slug, destination_warehouse_slug, items, expected_version, idempotency_key, ...rest } = input;
    if (!entity_type || !source_warehouse_slug || !destination_warehouse_slug || !items || expected_version !== undefined) throw requiredOnCreate();
    const idempotency = transferIdempotency("CREATE", actor, idempotency_key, {
        entity_type, source_warehouse_slug, destination_warehouse_slug, notes: rest.notes ?? null,
        items: items.map((line) => ({ ...line })),
    });
    return prisma.$transaction(async (tx) => {
        await lockIdempotencyKey(tx, idempotency);
        const replay = await findReplay(tx, idempotency);
        if (replay) return { ...(await loadDetail(tx, { id: replay.transfer_id })), replayed: true as const };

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
        return loadDetail(tx, { id: created.id });
    }, TX_OPTIONS);
};

// Runs one action on an existing transfer under the lock order: transfer row, replay check, then `run`.
async function withTransfer<T>(
    slug: string, actor: TransferActor, idempotency: TransferIdempotency,
    run: (tx: TransferClient, locked: LockedTransfer, who: ResolvedActor) => Promise<void>,
): Promise<ResponseStockTransferDTO> {
    return prisma.$transaction(async (tx) => {
        const locked = await lockTransfer(tx, slug);
        const replay = await findReplay(tx, idempotency);
        if (replay) return { ...(await loadDetail(tx, { id: replay.transfer_id })), replayed: true as const };
        await run(tx, locked, await resolveActor(tx, actor));
        return loadDetail(tx, { id: locked.id });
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
    return withTransfer(slug, actor, idempotency, async (tx, locked, who) => {
        assertStatus(locked, ["DRAFT"], "Hanya draft yang dapat diubah");
        assertVersion(locked, expected_version);
        const current = await tx.stockTransfer.findUniqueOrThrow({
            where: { id: locked.id },
            select: {
                notes: true, source_warehouse: { select: { slug: true } }, destination_warehouse: { select: { slug: true } },
                items: { select: { rm_id: true, fg_id: true } },
            },
        });
        const entity_type = fields.entity_type ?? locked.entity_type;
        if (entity_type !== locked.entity_type && !fields.items) throw transferInvalid("Ubah jenis transfer harus disertai baris baru");
        const source_slug = fields.source_warehouse_slug ?? current.source_warehouse.slug;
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
    return withTransfer(slug, actor, idempotency, async (tx, locked, who) => {
        assertStatus(locked, ["DRAFT"], "Hanya draft yang dapat diajukan");
        assertVersion(locked, input.expected_version);
        if ((await tx.stockTransferItem.count({ where: { transfer_id: locked.id } })) === 0) throw transferInvalid("Dokumen belum punya baris");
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
    return withTransfer(slug, actor, idempotency, async (tx, locked, who) => {
        assertStatus(locked, BEFORE_SEND, "Transfer yang sudah dikirim atau selesai tidak dapat dibatalkan");
        assertVersion(locked, input.expected_version);
        await transition(tx, locked, BEFORE_SEND, "CANCELLED", {
            cancel_reason: reason, cancelled_by_id: actor.id, cancelled_by: actor.email, cancelled_at: new Date(),
        });
        await writeEvent(tx, { transfer_id: locked.id, action: "CANCEL", status_before: locked.status, status_after: "CANCELLED", reason, actor: who, idempotency });
    });
};
