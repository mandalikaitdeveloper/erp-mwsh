import { Prisma, type MovementEntityType } from "@prisma/client";
import { ConflictError, ValidationError } from "../../../../../lib/errors.js";
import {
    lockItemStockItems, readItemStockBalances,
    type ItemStockKey, type ItemStockReservationEntry,
} from "../../../../../lib/item-stock-ledger.js";
import type { ResponseStockTransferItemOptionDTO, StockTransferLineInputDTO } from "../transfer.schema.js";
import {
    assertSupplyRoute, dec, lockWarehouses, quantityInvalid, toQty, transferInvalid,
    type TransferClient, type WarehouseCheck,
} from "./transfer.shared.js";

// ITEM documents of the warehouse transfer (S7c1; docs/modules/warehouse/transfer/flow.md → S7c1: item transfer delta).
// A draft holds item lines and reserves its GOOD quantity at the source. Helpers take the caller's transaction
// client; only the service imports config/prisma. The callers keep the lock order of N3: transfer row, scope, replay,
// status and version, Warehouses FOR SHARE (sorted), items FOR UPDATE (sorted), then the balances (ledger).

export const domainInvalid = (): ConflictError =>
    new ConflictError("Dokumen stok lama tidak dapat diubah. Batalkan dokumen ini lalu buat transfer baru.", "STOCK_TRANSFER_DOMAIN_INVALID");

const conditionRefused = (): ValidationError => new ValidationError("Saat ini transfer hanya untuk kondisi Good");

/**
 * BR3 and BR12 for an ITEM document: the Warehouse is live and has the STANDARD role. Its type does not matter,
 * because the item type is the type of the document (BR12, AC14).
 */
function assertItemWarehouseUsable(warehouse: WarehouseCheck): void {
    if (warehouse.deleted_at !== null) throw transferInvalid(`Gudang ${warehouse.name} sudah diarsipkan`);
    if (warehouse.stock_role !== "STANDARD") throw transferInvalid(`Gudang ${warehouse.name} tidak berperan STANDARD`);
}

export type ItemWarehouses = { source_id: string; destination_id: string };

/**
 * Locks every Warehouse that the write reads or books (`also` holds the old source of an edit), sorted by id (level 3).
 * It checks BR2, BR3, and the supply route (BR34) of the new pair on their committed state.
 */
export async function lockAndCheckItemWarehouses(
    tx: TransferClient,
    fields: { source_slug: string; destination_slug: string },
    also: readonly string[] = [],
): Promise<ItemWarehouses> {
    const found = await tx.warehouse.findMany({ where: { slug: { in: [fields.source_slug, fields.destination_slug] } }, select: { id: true, slug: true } });
    const source = found.find((row) => row.slug === fields.source_slug);
    const destination = found.find((row) => row.slug === fields.destination_slug);
    if (!source || !destination) throw transferInvalid("Gudang tidak ditemukan");
    const locked = await lockWarehouses(tx, [source.id, destination.id, ...also]);
    const sourceRow = locked.get(source.id);
    const destinationRow = locked.get(destination.id);
    if (!sourceRow || !destinationRow) throw transferInvalid("Gudang tidak ditemukan");
    if (source.id === destination.id) throw transferInvalid("Gudang asal dan tujuan harus berbeda");
    assertItemWarehouseUsable(sourceRow);
    assertItemWarehouseUsable(destinationRow);
    await assertSupplyRoute(tx, source.id, destination.id);
    return { source_id: source.id, destination_id: destination.id };
}

export type ResolvedItemLine = { item_id: string; qty: number };

/**
 * The lines of a draft request, checked against the item master: GOOD only (BR50), one line per item, FG whole numbers (A2),
 * and every item active and of the document item type (BR12, AC33). The items are locked FOR UPDATE in one sorted
 * statement (level 4); `alsoItemIds` holds the items of the lines that the write replaces. One query.
 */
export async function resolveItemLines(
    tx: TransferClient,
    entity: MovementEntityType,
    lines: readonly StockTransferLineInputDTO[],
    alsoItemIds: readonly string[] = [],
): Promise<ResolvedItemLine[]> {
    if (lines.some((line) => line.stock_condition !== undefined && line.stock_condition !== "GOOD")) throw conditionRefused();
    if (new Set(lines.map((line) => line.item_id)).size !== lines.length) throw transferInvalid("Baris tidak boleh duplikat");
    const locked = await lockItemStockItems(tx, [...lines.map((line) => line.item_id), ...alsoItemIds]);
    const byId = new Map(locked.map((row) => [row.id, row]));
    return lines.map((line) => {
        const row = byId.get(line.item_id);
        if (!row || row.deleted_at !== null) throw transferInvalid("Item tidak ditemukan");
        if (row.type !== entity) throw transferInvalid(`Item harus bertipe ${entity} sesuai jenis dokumen`);
        if (entity === "FG" && !Number.isInteger(line.qty)) throw quantityInvalid("Qty FG harus bilangan bulat");
        return { item_id: line.item_id, qty: line.qty };
    });
}

/** The rows of the new lines. The draft reserves its whole requested quantity (BR50), so `reserved_qty` equals `requested_qty`. */
export const itemLineRows = (transferId: string, entity: MovementEntityType, lines: readonly ResolvedItemLine[]): Prisma.StockTransferItemCreateManyInput[] =>
    lines.map((line) => ({
        transfer_id: transferId, stock_domain: "ITEM", item_id: line.item_id, item_type: entity,
        stock_condition: "GOOD", requested_qty: line.qty, reserved_qty: line.qty,
    }));

/** One statement removes the old lines and one inserts the new ones, in the caller's transaction (D03). */
export async function replaceItemLines(tx: TransferClient, transferId: string, entity: MovementEntityType, lines: readonly ResolvedItemLine[]): Promise<void> {
    await tx.stockTransferItem.deleteMany({ where: { transfer_id: transferId } });
    await tx.stockTransferItem.createMany({ data: itemLineRows(transferId, entity, lines) });
}

type Booking = { warehouse_id: string; item_id: string; item_type: MovementEntityType; qty: Prisma.Decimal; path?: Array<string | number> };

/**
 * The reservation entries of one create or edit: what the new lines book at the new source, minus what the old lines
 * held at the old source (BR50). The deltas of one key are summed, so an edit with the same source books only the
 * difference. A key with a delta of 0 gives no entry. The path names the request line, for the details of STOCK_INSUFFICIENT.
 * Each side has its own item type: an edit can change the type of the document, and the old lines keep the old type.
 */
export function reservationEntries(
    next: { entity_type: MovementEntityType; warehouse_id: string; lines: readonly ResolvedItemLine[] },
    previous?: { entity_type: MovementEntityType; warehouse_id: string; lines: readonly { item_id: string; reserved_qty: Prisma.Decimal }[] },
): ItemStockReservationEntry[] {
    const bookings: Booking[] = [
        ...(previous?.lines ?? []).map((line) => ({
            warehouse_id: previous!.warehouse_id, item_id: line.item_id, item_type: previous!.entity_type, qty: line.reserved_qty.negated(),
        })),
        ...next.lines.map((line, index) => ({
            warehouse_id: next.warehouse_id, item_id: line.item_id, item_type: next.entity_type, qty: dec(line.qty), path: ["items", index, "qty"],
        })),
    ];
    const byKey = new Map<string, Booking>();
    for (const booking of bookings) {
        const key = `${booking.warehouse_id}|${booking.item_id}`;
        const known = byKey.get(key);
        byKey.set(key, known ? { ...known, qty: known.qty.plus(booking.qty), path: known.path ?? booking.path } : booking);
    }
    return [...byKey.values()].filter((booking) => !booking.qty.isZero()).map((booking): ItemStockReservationEntry => ({
        item_id: booking.item_id, item_type: booking.item_type, warehouse_id: booking.warehouse_id, stock_condition: "GOOD",
        reserve_delta: booking.qty, ...(booking.path === undefined ? {} : { path: booking.path }),
    }));
}

// ─── Item options (BR56) ─────────────────────────────────────────────────────
const likePattern = (search: string): string => `%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

/**
 * Items of the document item type with GOOD Tersedia above 0 at the source (BR56). Two queries, whatever the number of
 * items: the candidates, then one read of their balances (D09, F5). The items without a Tersedia are left out.
 */
export async function itemOptionRows(
    client: TransferClient | Prisma.DefaultPrismaClient,
    input: { warehouse_id: string; entity_type: MovementEntityType; search: string | undefined; take: number },
): Promise<ResponseStockTransferItemOptionDTO[]> {
    const pattern = input.search ? likePattern(input.search) : null;
    const candidates = await client.$queryRaw<Array<{ id: string; sku: string; name: string }>>`
        SELECT i.id, i.sku, i.name
        FROM items i
        WHERE i.type = ${input.entity_type}::"ItemType" AND i.deleted_at IS NULL
          AND (${pattern}::text IS NULL OR i.name ILIKE ${pattern} OR i.sku ILIKE ${pattern})
          AND EXISTS (
              SELECT 1 FROM item_stock_balances b
              WHERE b.item_id = i.id AND b.warehouse_id = ${input.warehouse_id} AND b.stock_condition = 'GOOD'::"StockCondition"
                AND b.qty > b.reserved_qty
          )
        ORDER BY i.name ASC, i.id ASC
        LIMIT ${input.take}`;
    const keys: ItemStockKey[] = candidates.map((item) => ({ item_id: item.id, warehouse_id: input.warehouse_id, stock_condition: "GOOD" }));
    const balances = new Map((await readItemStockBalances(client, keys)).map((row) => [row.item_id, row]));
    return candidates.flatMap((item) => {
        const balance = balances.get(item.id);
        if (!balance) return [];
        const available = balance.qty.minus(balance.reserved_qty);
        if (!available.greaterThan(0)) return [];
        return [{ item_id: item.id, sku: item.sku, name: item.name, good_qty: toQty(balance.qty), good_reserved_qty: toQty(balance.reserved_qty), good_available_qty: toQty(available) }];
    });
}
