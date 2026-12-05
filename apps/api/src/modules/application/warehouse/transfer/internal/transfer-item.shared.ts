import { Prisma, type ItemType, type MovementEntityType, type StockCondition } from "@prisma/client";
import { BadRequestError, ConflictError, ValidationError } from "../../../../../lib/errors.js";
import {
    changeItemStockReservations, lockItemStockItems, postItemStockEntries, readItemStockBalances,
    type ItemStockEntry, type ItemStockKey, type ItemStockReservationEntry,
} from "../../../../../lib/item-stock-ledger.js";
import {
    STOCK_TRANSFER_CONDITIONS, type ResponseStockTransferItemOptionDTO, type ResponseStockTransferOutletItemOptionDTO, type StockTransferItemConditionDTO, type StockTransferLineInputDTO,
} from "../transfer.schema.js";
import {
    UNSENT_STATUSES, assertItemRoute, dec, loadLines, lockAndCheckSuppliedOutlet, lockOutlets, lockWarehouses, quantityInvalid, toQty, transferHeld, transferInvalid,
    type LineRow, type LockedTransfer, type StockMove, type TransferClient, type WarehouseCheck, type WarehouseSourceTransfer,
} from "./transfer.shared.js";

// ITEM documents of the warehouse transfer (S7c1; docs/modules/warehouse/transfer/flow.md → S7c1: item transfer delta).
// A draft holds item lines and reserves its GOOD quantity at the source. Helpers take the caller's transaction
// client; only the service imports config/prisma. The callers keep the lock order of N3: transfer row, scope, replay,
// status and version, Warehouses FOR SHARE (sorted), items FOR UPDATE (sorted), then the balances (ledger).

export const domainInvalid = (): ConflictError =>
    new ConflictError("Dokumen stok lama tidak dapat diubah. Batalkan dokumen ini lalu buat transfer baru.", "STOCK_TRANSFER_DOMAIN_INVALID");

/** BR71: a REJECT or RETURN line needs an FG item. HOLD never reaches here (the wire schema refuses it). */
export const conditionInvalid = (): BadRequestError => new BadRequestError("Kondisi ini hanya untuk item FG", "STOCK_CONDITION_INVALID");

/** A line without `stock_condition` is GOOD (BR50). */
export const conditionOf = (line: Pick<StockTransferLineInputDTO, "stock_condition">): StockTransferItemConditionDTO => line.stock_condition ?? "GOOD";

/**
 * BR3 and BR12 for an ITEM document: the Warehouse is live and has the STANDARD role. Its type does not matter,
 * because the item type is the type of the document (BR12, AC14).
 */
export function assertItemWarehouseUsable(warehouse: WarehouseCheck): void {
    if (warehouse.deleted_at !== null) throw transferInvalid(`Gudang ${warehouse.name} sudah diarsipkan`);
    if (warehouse.stock_role !== "STANDARD") throw transferInvalid(`Gudang ${warehouse.name} tidak berperan STANDARD`);
}

/** The ids of the two ends of a draft: the source Warehouse, and the destination Warehouse or the destination outlet (one is null). */
export type ItemEnds = { source_id: string; destination_warehouse_id: string | null; destination_outlet_id: string | null };

/** The destination that a request names: a Warehouse slug or an outlet slug (S7f, BR77). */
export type ItemDestination = { kind: "WAREHOUSE"; slug: string } | { kind: "OUTLET"; slug: string };

/**
 * BR77, BR79: a Kiriman to an outlet carries FG items in GOOD only. The check is static, so it runs before any lock and a refused
 * request takes no lock.
 */
export function assertOutletLines(entity: MovementEntityType, conditions: readonly StockCondition[]): void {
    if (entity !== "FG" || conditions.some((condition) => condition !== "GOOD")) throw conditionInvalid();
}

/**
 * Locks every Warehouse that the write reads or books (`also` holds the old source of an edit), sorted by id (level 3), then the
 * destination outlet (level 3, after the Warehouses). It checks BR2, BR3, and the supply route (BR34, BR71, BR77) of the new pair on
 * their committed state. `conditions` are the line conditions of the request: a REJECT or RETURN only document may use the route in
 * either direction between two Warehouses. An outlet destination takes GOOD FG lines only, from a Warehouse that supplies the outlet.
 */
export async function lockAndCheckItemEnds(
    tx: TransferClient,
    fields: { source_slug: string; destination: ItemDestination; entity_type: MovementEntityType; conditions: readonly StockCondition[] },
    also: readonly string[] = [],
): Promise<ItemEnds> {
    const outlet = fields.destination.kind === "OUTLET";
    if (outlet) assertOutletLines(fields.entity_type, fields.conditions);
    const source = await tx.warehouse.findUnique({ where: { slug: fields.source_slug }, select: { id: true } });
    if (!source) throw transferInvalid("Gudang tidak ditemukan");
    if (fields.destination.kind === "OUTLET") {
        const place = await tx.outlet.findUnique({ where: { slug: fields.destination.slug }, select: { id: true } });
        if (!place) throw transferInvalid("Outlet tidak ditemukan");
        const locked = await lockWarehouses(tx, [source.id, ...also]);
        const sourceRow = locked.get(source.id);
        if (!sourceRow) throw transferInvalid("Gudang tidak ditemukan");
        assertItemWarehouseUsable(sourceRow);
        await lockAndCheckSuppliedOutlet(tx, place.id, source.id);
        return { source_id: source.id, destination_warehouse_id: null, destination_outlet_id: place.id };
    }
    const destination = await tx.warehouse.findUnique({ where: { slug: fields.destination.slug }, select: { id: true } });
    if (!destination) throw transferInvalid("Gudang tidak ditemukan");
    const locked = await lockWarehouses(tx, [source.id, destination.id, ...also]);
    const sourceRow = locked.get(source.id);
    const destinationRow = locked.get(destination.id);
    if (!sourceRow || !destinationRow) throw transferInvalid("Gudang tidak ditemukan");
    if (source.id === destination.id) throw transferInvalid("Gudang asal dan tujuan harus berbeda");
    assertItemWarehouseUsable(sourceRow);
    assertItemWarehouseUsable(destinationRow);
    await assertItemRoute(tx, source.id, destination.id, fields.conditions);
    return { source_id: source.id, destination_warehouse_id: destination.id, destination_outlet_id: null };
}

/** The ids of the two ends of a Retur draft: the source outlet and the destination Warehouse. */
export type ReturEnds = { outlet_id: string; destination_warehouse_id: string };

/**
 * BR78, BR79: a Retur carries FG items in RETURN only. A GOOD line from an outlet, and a line without a condition (GOOD), are refused. The check
 * is static, so it runs before any lock.
 */
export function assertReturLines(entity: MovementEntityType, conditions: readonly StockCondition[]): void {
    if (entity !== "FG" || conditions.some((condition) => condition !== "RETURN")) throw conditionInvalid();
}

/**
 * Locks the destination Warehouse FOR SHARE (level 3), then the source outlet and the outlet of the old reservation of an edit, FOR SHARE in
 * id order (the outlet lock, flow.md → S7f Lock order). It reads the live state after the locks: the destination is a live STANDARD Warehouse that
 * supplies the outlet, and the outlet is live (BR78, BR79). The supply route is `outlet_warehouses(outlet, destination)`, read after both locks (D14).
 */
export async function lockAndCheckReturEnds(
    tx: TransferClient,
    fields: { outlet_slug: string; destination_slug: string; entity_type: MovementEntityType; conditions: readonly StockCondition[] },
    alsoOutletIds: readonly string[] = [],
): Promise<ReturEnds> {
    assertReturLines(fields.entity_type, fields.conditions);
    const outlet = await tx.outlet.findUnique({ where: { slug: fields.outlet_slug }, select: { id: true } });
    if (!outlet) throw transferInvalid("Outlet tidak ditemukan");
    const destination = await tx.warehouse.findUnique({ where: { slug: fields.destination_slug }, select: { id: true } });
    if (!destination) throw transferInvalid("Gudang tidak ditemukan");
    const warehouses = await lockWarehouses(tx, [destination.id]);
    const destinationRow = warehouses.get(destination.id);
    if (!destinationRow) throw transferInvalid("Gudang tidak ditemukan");
    assertItemWarehouseUsable(destinationRow);
    // The old outlet of an edit joins the same ordered lock; only the new outlet is checked for use and supply.
    if (alsoOutletIds.some((id) => id !== outlet.id)) await lockOutlets(tx, [outlet.id, ...alsoOutletIds]);
    await lockAndCheckSuppliedOutlet(tx, outlet.id, destination.id);
    return { outlet_id: outlet.id, destination_warehouse_id: destination.id };
}

/** `qty` is the request of the line. `reserved_qty` is what the line holds: the request, or the kept reduction of an edit (N6). */
export type ResolvedItemLine = { item_id: string; qty: number; reserved_qty: number; stock_condition: StockTransferItemConditionDTO };

/** The line key of the request and of the stored lines: one line per item and condition (BR71, the contract's `validateStockTransferLines`). */
const lineKeyOf = (itemId: string, condition: string): string => `${itemId}|${condition}`;

/**
 * The lines of a draft request, checked against the item master: GOOD for any item, REJECT and RETURN for FG only (BR71),
 * one line per item and condition, FG whole numbers (A2), and every item active and of the document item type (BR12, AC33).
 * The items are locked FOR UPDATE in one sorted statement (level 4); `alsoItemIds` holds the items of the lines that the
 * write replaces. One query.
 */
export async function resolveItemLines(
    tx: TransferClient,
    entity: MovementEntityType,
    lines: readonly StockTransferLineInputDTO[],
    alsoItemIds: readonly string[] = [],
): Promise<ResolvedItemLine[]> {
    // The wire schema answers 422 for HOLD; a direct caller that skips the schema gets the same status (BR50, BR71).
    if (lines.some((line) => !(STOCK_TRANSFER_CONDITIONS as readonly string[]).includes(conditionOf(line)))) throw new ValidationError("Kondisi ini tidak bisa ditransfer");
    if (new Set(lines.map((line) => lineKeyOf(line.item_id, conditionOf(line)))).size !== lines.length) throw transferInvalid("Baris tidak boleh duplikat");
    const locked = await lockItemStockItems(tx, [...lines.map((line) => line.item_id), ...alsoItemIds]);
    const byId = new Map(locked.map((row) => [row.id, row]));
    return lines.map((line) => {
        const row = byId.get(line.item_id);
        if (!row || row.deleted_at !== null) throw transferInvalid("Item tidak ditemukan");
        if (row.type !== entity) throw transferInvalid(`Item harus bertipe ${entity} sesuai jenis dokumen`);
        if (entity === "FG" && !Number.isInteger(line.qty)) throw quantityInvalid("Qty FG harus bilangan bulat");
        const condition = conditionOf(line);
        if (condition !== "GOOD" && entity !== "FG") throw conditionInvalid();
        // A new draft reserves its whole request (BR50). An edit then keeps a reduction of an unchanged line (`keepReducedReservations`).
        return { item_id: line.item_id, qty: line.qty, reserved_qty: line.qty, stock_condition: condition };
    });
}

/**
 * N6, ARC decision 1 (ADR 0025 line 105, L415): an edit keeps `reserved_qty` of a line with the same item, condition, and
 * request. A changed or new line targets its new request. A line that a user reduced before is therefore not restored by an edit.
 */
export function keepReducedReservations(
    lines: readonly ResolvedItemLine[],
    previous: readonly { item_id: string; stock_condition: string; requested_qty: Prisma.Decimal; reserved_qty: Prisma.Decimal }[],
): ResolvedItemLine[] {
    const byLine = new Map(previous.map((line) => [lineKeyOf(line.item_id, line.stock_condition), line]));
    return lines.map((line) => {
        const before = byLine.get(lineKeyOf(line.item_id, line.stock_condition));
        return before && before.requested_qty.equals(line.qty) ? { ...line, reserved_qty: before.reserved_qty.toNumber() } : line;
    });
}

/** The rows of the new lines. A draft reserves its whole requested quantity (BR50); an edit can keep a lower reservation (N6). */
export const itemLineRows = (transferId: string, entity: MovementEntityType, lines: readonly ResolvedItemLine[]): Prisma.StockTransferItemCreateManyInput[] =>
    lines.map((line) => ({
        transfer_id: transferId, stock_domain: "ITEM", item_id: line.item_id, item_type: entity,
        stock_condition: line.stock_condition, requested_qty: line.qty, reserved_qty: line.reserved_qty,
    }));

/** One statement removes the old lines and one inserts the new ones, in the caller's transaction (D03). */
export async function replaceItemLines(tx: TransferClient, transferId: string, entity: MovementEntityType, lines: readonly ResolvedItemLine[]): Promise<void> {
    await tx.stockTransferItem.deleteMany({ where: { transfer_id: transferId } });
    await tx.stockTransferItem.createMany({ data: itemLineRows(transferId, entity, lines) });
}

/** The location of a reservation: a Warehouse (a Kiriman or an S7c1 transfer) or an outlet (a Retur, S7f). Exactly one is set. */
export type ItemLocation = { warehouse_id: string; outlet_id?: undefined } | { outlet_id: string; warehouse_id?: undefined };

/** The location key fields of a ledger entry. The unused one is left out, so `assertOneLocation` of the ledger sees exactly one. */
export const locationFields = (location: ItemLocation): { warehouse_id: string } | { outlet_id: string } =>
    location.outlet_id !== undefined ? { outlet_id: location.outlet_id } : { warehouse_id: location.warehouse_id };

const locationKey = (location: ItemLocation): string => (location.outlet_id !== undefined ? `O:${location.outlet_id}` : `W:${location.warehouse_id}`);

/** The source location of a locked transfer: its source Warehouse, or its source outlet for a Retur. */
export function sourceLocationOf(transfer: Pick<LockedTransfer, "source_warehouse_id" | "source_outlet_id">): ItemLocation {
    if (transfer.source_outlet_id !== null) return { outlet_id: transfer.source_outlet_id };
    if (transfer.source_warehouse_id === null) throw transferInvalid("Data transfer stok tidak lengkap");
    return { warehouse_id: transfer.source_warehouse_id };
}

type Booking = { location: ItemLocation; item_id: string; item_type: MovementEntityType; stock_condition: StockCondition; qty: Prisma.Decimal; path?: Array<string | number> };

/**
 * The reservation entries of one create or edit: what the new lines book at the new source, minus what the old lines
 * held at the old source (BR50). The key is the location (a Warehouse or an outlet), the item, and the condition (BR71), so a GOOD line and a REJECT
 * line of one item reserve apart. The deltas of one key are summed, so an edit with the same source books only the
 * difference. A key with a delta of 0 gives no entry. The path names the request line, for the details of STOCK_INSUFFICIENT.
 * Each side has its own item type: an edit can change the type of the document, and the old lines keep the old type.
 */
export function reservationEntries(
    next: { entity_type: MovementEntityType; location: ItemLocation; lines: readonly ResolvedItemLine[] },
    previous?: { entity_type: MovementEntityType; location: ItemLocation; lines: readonly { item_id: string; stock_condition: StockCondition; reserved_qty: Prisma.Decimal }[] },
): ItemStockReservationEntry[] {
    const bookings: Booking[] = [
        ...(previous?.lines ?? []).map((line) => ({
            location: previous!.location, item_id: line.item_id, item_type: previous!.entity_type, stock_condition: line.stock_condition, qty: line.reserved_qty.negated(),
        })),
        ...next.lines.map((line, index) => ({
            location: next.location, item_id: line.item_id, item_type: next.entity_type, stock_condition: line.stock_condition, qty: dec(line.reserved_qty), path: ["items", index, "qty"],
        })),
    ];
    const byKey = new Map<string, Booking>();
    for (const booking of bookings) {
        const key = `${locationKey(booking.location)}|${booking.item_id}|${booking.stock_condition}`;
        const known = byKey.get(key);
        byKey.set(key, known ? { ...known, qty: known.qty.plus(booking.qty), path: known.path ?? booking.path } : booking);
    }
    return [...byKey.values()].filter((booking) => !booking.qty.isZero()).map((booking): ItemStockReservationEntry => ({
        item_id: booking.item_id, item_type: booking.item_type, ...locationFields(booking.location), stock_condition: booking.stock_condition,
        reserve_delta: booking.qty, ...(booking.path === undefined ? {} : { path: booking.path }),
    }));
}

// ─── Item options (BR56) ─────────────────────────────────────────────────────
const likePattern = (search: string): string => `%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

/**
 * Items of the document item type with Tersedia above 0 of `condition` at the source (BR56, BR71). Two queries, whatever the
 * number of items: the candidates, then one read of their balances (D09, F5). The items without a Tersedia are left out.
 * The answer names that condition's qty, reserved, and available; the `good_*` fields always carry GOOD (S7e).
 */
export async function itemOptionRows(
    client: TransferClient | Prisma.DefaultPrismaClient,
    input: { warehouse_id: string; entity_type: MovementEntityType; search: string | undefined; take: number; condition: StockTransferItemConditionDTO },
): Promise<ResponseStockTransferItemOptionDTO[]> {
    const pattern = input.search ? likePattern(input.search) : null;
    const candidates = await client.$queryRaw<Array<{ id: string; sku: string; name: string }>>`
        SELECT i.id, i.sku, i.name
        FROM items i
        WHERE i.type = ${input.entity_type}::"ItemType" AND i.deleted_at IS NULL
          AND (${pattern}::text IS NULL OR i.name ILIKE ${pattern} OR i.sku ILIKE ${pattern})
          AND EXISTS (
              SELECT 1 FROM item_stock_balances b
              WHERE b.item_id = i.id AND b.warehouse_id = ${input.warehouse_id} AND b.stock_condition = ${input.condition}::"StockCondition"
                AND b.qty > b.reserved_qty
          )
        ORDER BY i.name ASC, i.id ASC
        LIMIT ${input.take}`;
    const conditions = [...new Set<StockTransferItemConditionDTO>(["GOOD", input.condition])];
    const keys: ItemStockKey[] = candidates.flatMap((item) => conditions.map((condition) => ({ item_id: item.id, warehouse_id: input.warehouse_id, stock_condition: condition })));
    const balances = new Map((await readItemStockBalances(client, keys)).map((row) => [lineKeyOf(row.item_id, row.stock_condition), row]));
    return candidates.flatMap((item) => {
        const balance = balances.get(lineKeyOf(item.id, input.condition));
        if (!balance) return [];
        const available = balance.qty.minus(balance.reserved_qty);
        if (!available.greaterThan(0)) return [];
        const good = balances.get(lineKeyOf(item.id, "GOOD"));
        const goodAvailable = good ? good.qty.minus(good.reserved_qty) : dec(0);
        return [{
            item_id: item.id, sku: item.sku, name: item.name,
            good_qty: toQty(good?.qty ?? 0), good_reserved_qty: toQty(good?.reserved_qty ?? 0), good_available_qty: toQty(goodAvailable),
            qty: toQty(balance.qty), reserved_qty: toQty(balance.reserved_qty), available_qty: toQty(available),
        }];
    });
}

/**
 * FG items with RETURN Sisa above 0 at the source outlet of a Retur (BR78, api.md → outlet-item-options). One query: the balance and the item
 * come back together, so the count does not depend on the number of items (D09).
 */
export async function outletItemOptionRows(
    client: TransferClient | Prisma.DefaultPrismaClient,
    input: { outlet_id: string; search: string | undefined; take: number },
): Promise<ResponseStockTransferOutletItemOptionDTO[]> {
    const pattern = input.search ? likePattern(input.search) : null;
    const rows = await client.$queryRaw<Array<{ id: string; sku: string; name: string; qty: Prisma.Decimal; reserved_qty: Prisma.Decimal }>>`
        SELECT i.id, i.sku, i.name, b.qty, b.reserved_qty
        FROM item_stock_balances b
        JOIN items i ON i.id = b.item_id
        WHERE b.outlet_id = ${input.outlet_id} AND b.stock_condition = 'RETURN'::"StockCondition" AND b.qty > b.reserved_qty
          AND i.type = 'FG'::"ItemType" AND i.deleted_at IS NULL
          AND (${pattern}::text IS NULL OR i.name ILIKE ${pattern} OR i.sku ILIKE ${pattern})
        ORDER BY i.name ASC, i.id ASC
        LIMIT ${input.take}`;
    return rows.map((row) => ({
        item_id: row.id, sku: row.sku, name: row.name,
        qty: toQty(row.qty), reserved_qty: toQty(row.reserved_qty), available_qty: toQty(dec(row.qty).minus(row.reserved_qty)),
    }));
}

// ─── Lifecycle of an ITEM document (S7c1; transfer flow.md → Reservation lifecycle) ──────────────────────
export const nothingReserved = (): ConflictError =>
    new ConflictError("Tidak ada barang yang dipesan. Ubah draf atau batalkan.", "STOCK_TRANSFER_NOTHING_RESERVED");

const ABOVE_RESERVED = "Qty disiapkan melebihi Dipesan";

/** 422 with one detail per refused line; `path` is the position in the request (api.md → S7c1, AC105, AB27). */
export const preparedAboveReserved = (positions: readonly number[]): ValidationError =>
    new ValidationError(ABOVE_RESERVED, positions.map((position) => ({ path: ["items", position, "prepared_qty"], message: ABOVE_RESERVED })), 422, "STOCK_TRANSFER_PREPARED_ABOVE_RESERVED");

/** BR52: every prepared quantity is at most the reservation that is left on its line. */
export function assertPreparedWithinReserved(entries: readonly { line: LineRow; qty: Prisma.Decimal }[]): void {
    const above = entries.flatMap((entry, position) => (entry.qty.greaterThan(entry.line.reserved_qty) ? [position] : []));
    if (above.length > 0) throw preparedAboveReserved(above);
}

/** The item and type of an ITEM line. A line without them is not an ITEM line (the identity CHECK forbids it). */
function itemOf(line: LineRow): { item_id: string; item_type: ItemType } {
    if (line.item_id === null || line.item_type === null) throw transferInvalid("Baris tidak punya item");
    return { item_id: line.item_id, item_type: line.item_type };
}

/**
 * Submit of an ITEM draft (BR54, AC109): a draft with Dipesan 0 on every line cannot move on. BR2, BR3, BR12, and the supply
 * route are checked again on the committed Warehouses (FOR SHARE, sorted). Only the Warehouse type is not compared (BR12). A Kiriman
 * checks its outlet the same way: the outlet lock, the live check, and the supply route (BR77).
 */
export async function assertItemSubmittable(
    tx: TransferClient,
    transfer: Pick<WarehouseSourceTransfer, "id" | "source_warehouse_id" | "destination_warehouse_id" | "destination_outlet_id">,
): Promise<void> {
    const lines = await loadLines(tx, transfer.id);
    if (lines.every((line) => line.reserved_qty.isZero())) throw nothingReserved();
    if (transfer.destination_outlet_id !== null) {
        const warehouses = await lockWarehouses(tx, [transfer.source_warehouse_id]);
        const source = warehouses.get(transfer.source_warehouse_id);
        if (!source) throw transferInvalid("Gudang tidak ditemukan");
        assertItemWarehouseUsable(source);
        await lockAndCheckSuppliedOutlet(tx, transfer.destination_outlet_id, source.id);
        return;
    }
    if (transfer.destination_warehouse_id === null) throw transferInvalid("Gudang tidak ditemukan");
    const warehouses = await lockWarehouses(tx, [transfer.source_warehouse_id, transfer.destination_warehouse_id]);
    const source = warehouses.get(transfer.source_warehouse_id);
    const destination = warehouses.get(transfer.destination_warehouse_id);
    if (!source || !destination) throw transferInvalid("Gudang tidak ditemukan");
    assertItemWarehouseUsable(source);
    assertItemWarehouseUsable(destination);
    await assertItemRoute(tx, source.id, destination.id, lines.map((line) => line.stock_condition));
}

/**
 * Cancel before Send releases the whole reservation of every line and moves no stock (BR52, AC106). One reservation-only
 * write: no movement. Each line releases its own condition (BR71). Lock order of N3: the source Warehouse FOR SHARE, the
 * items FOR UPDATE (sorted), then the balances (ledger). A transfer with Dipesan 0 releases nothing.
 */
export async function releaseItemReservations(tx: TransferClient, transfer: Pick<LockedTransfer, "id" | "source_warehouse_id" | "source_outlet_id">): Promise<void> {
    const booked = (await loadLines(tx, transfer.id)).filter((line) => line.reserved_qty.greaterThan(0));
    if (booked.length === 0) return;
    // A Retur holds its reservation at the source outlet (S7f): the outlet is locked FOR SHARE instead of the Warehouse.
    const source = sourceLocationOf(transfer);
    if (source.outlet_id !== undefined) await lockOutlets(tx, [source.outlet_id]);
    else await lockWarehouses(tx, [source.warehouse_id]);
    await lockItemStockItems(tx, booked.map((line) => itemOf(line).item_id));
    await changeItemStockReservations(tx, booked.map((line): ItemStockReservationEntry => ({
        ...itemOf(line), ...locationFields(source), stock_condition: line.stock_condition, reserve_delta: line.reserved_qty.negated(),
    })));
    await tx.stockTransferItem.updateMany({ where: { transfer_id: transfer.id }, data: { reserved_qty: 0 } });
}

const keySql = (key: ItemStockKey) => Prisma.sql`(${key.item_id}, ${key.warehouse_id}, ${key.stock_condition}::"StockCondition")`;

/**
 * Locks the balance rows of the keys in one statement, in key order (item_id, warehouse_id, condition: the order of the
 * ledger). A Send makes two ledger calls, so this lock keeps one total order for both of them (D14).
 */
export async function lockBalanceRows(tx: TransferClient, keys: readonly ItemStockKey[]): Promise<void> {
    if (keys.length === 0) return;
    const unique = [...new Map(keys.map((key) => [`${key.item_id}|${key.warehouse_id}|${key.stock_condition}`, keySql(key)])).values()];
    await tx.$queryRaw`
        SELECT id FROM item_stock_balances
        WHERE (item_id, warehouse_id, stock_condition) IN (${Prisma.join(unique)})
        ORDER BY item_id, warehouse_id, stock_condition
        FOR UPDATE`;
}

/**
 * Send of an ITEM document (BR11, BR52, AC12, AC105). Each line with a prepared quantity posts it: the source falls and
 * "Dalam Perjalanan" rises, and the source entry releases the whole line reservation in the same entry (`consumes_reservation`).
 * A line prepared at 0 releases its reservation without a movement. Every line ends at Dipesan 0. The movements carry the
 * transfer. The caller holds the Warehouses (FOR SHARE); this function locks the items, then the balances.
 * `locked: true` means the hold check (`assertNotHeld` with the transit Warehouse) already locked both in key order, so this function
 * does not lock them again and the transaction never goes back to an earlier lock level (WB24).
 */
export async function postItemSend(
    tx: TransferClient,
    transfer: { id: string; source_id: string; transit_id: string },
    context: { actor: string; reason: string },
    options: { locked?: boolean } = {},
): Promise<string> {
    const lines = await loadLines(tx, transfer.id);
    assertPreparedWithinReserved(lines.map((line) => ({ line, qty: line.prepared_qty })));
    const sent = lines.filter((line) => line.prepared_qty.greaterThan(0));
    if (sent.length === 0) throw quantityInvalid("Belum ada qty yang disiapkan untuk dikirim");
    const released = lines.filter((line) => line.prepared_qty.isZero() && line.reserved_qty.greaterThan(0));
    if (options.locked !== true) {
        await lockItemStockItems(tx, lines.map((line) => itemOf(line).item_id));
        await lockBalanceRows(tx, [
            ...sent.flatMap((line) => [
                { item_id: itemOf(line).item_id, warehouse_id: transfer.source_id, stock_condition: line.stock_condition },
                { item_id: itemOf(line).item_id, warehouse_id: transfer.transit_id, stock_condition: line.stock_condition },
            ]),
            ...released.map((line) => ({ item_id: itemOf(line).item_id, warehouse_id: transfer.source_id, stock_condition: line.stock_condition })),
        ]);
    }
    const entries = sent.flatMap((line): ItemStockEntry[] => {
        const identity = { ...itemOf(line), stock_condition: line.stock_condition };
        const keeps = line.reserved_qty.greaterThan(0);
        return [
            { ...identity, warehouse_id: transfer.source_id, delta: line.prepared_qty.negated(), ...(keeps ? { reserve_delta: line.reserved_qty.negated(), consumes_reservation: true } : {}) },
            { ...identity, warehouse_id: transfer.transit_id, delta: line.prepared_qty },
        ];
    });
    const group = crypto.randomUUID();
    await postItemStockEntries(tx, entries, { posting_group_id: group, actor: context.actor, reason: context.reason.slice(0, 255), stock_transfer_id: transfer.id });
    if (released.length > 0) {
        await changeItemStockReservations(tx, released.map((line): ItemStockReservationEntry => ({
            ...itemOf(line), warehouse_id: transfer.source_id, stock_condition: line.stock_condition, reserve_delta: line.reserved_qty.negated(),
        })));
    }
    await tx.stockTransferItem.updateMany({ where: { transfer_id: transfer.id }, data: { reserved_qty: 0 } });
    return group;
}

/**
 * Send of a Retur (BR78, AC150): every line with Dipesan above 0 posts its reserved quantity. The outlet RETURN falls and "Dalam Perjalanan" RETURN
 * rises, and the outlet entry consumes the reservation in the same entry. The line then holds `prepared_qty` and `sent_qty` equal to what it sent
 * (the CHECKs keep `sent_qty` at most `prepared_qty`) and Dipesan 0. A line reduced to 0 sends nothing. A Retur with Dipesan 0 on every line has nothing
 * to send. One ledger call locks the balances in key order, so no second ordered lock is needed. The caller holds the transit Warehouse and the outlet
 * FOR SHARE; this function locks the items.
 */
export async function postItemReturSend(
    tx: TransferClient,
    transfer: { id: string; outlet_id: string; transit_id: string },
    context: { actor: string; reason: string },
): Promise<string> {
    const lines = await loadLines(tx, transfer.id);
    const sent = lines.filter((line) => line.reserved_qty.greaterThan(0));
    if (sent.length === 0) throw nothingReserved();
    await lockItemStockItems(tx, sent.map((line) => itemOf(line).item_id));
    const entries = sent.flatMap((line): ItemStockEntry[] => {
        const identity = { ...itemOf(line), stock_condition: line.stock_condition };
        return [
            { ...identity, outlet_id: transfer.outlet_id, delta: line.reserved_qty.negated(), reserve_delta: line.reserved_qty.negated(), consumes_reservation: true },
            { ...identity, warehouse_id: transfer.transit_id, delta: line.reserved_qty },
        ];
    });
    const group = crypto.randomUUID();
    await postItemStockEntries(tx, entries, { posting_group_id: group, actor: context.actor, reason: context.reason.slice(0, 255), stock_transfer_id: transfer.id });
    await tx.$executeRaw`
        UPDATE stock_transfer_items
        SET prepared_qty = reserved_qty, sent_qty = reserved_qty, reserved_qty = 0, updated_at = NOW() AT TIME ZONE 'UTC'
        WHERE transfer_id = ${transfer.id}::uuid
    `;
    return group;
}

/**
 * One posting group for a receipt, a return, or a loss of an ITEM document (BR11): `from` loses the quantity, `to` gains it
 * (no `to` for a loss). The movements carry the transfer. The caller holds the Warehouses (FOR SHARE); this function locks the
 * items (sorted), and the ledger locks the balances in key order.
 */
export async function postItemMoves(tx: TransferClient, transferId: string, moves: readonly StockMove[], context: { actor: string; reason: string }): Promise<string> {
    const active = moves.filter((move) => move.qty.greaterThan(0));
    if (active.length === 0) throw quantityInvalid("Tidak ada kuantitas untuk diposting");
    await lockItemStockItems(tx, active.map((move) => itemOf(move.line).item_id));
    const entries = active.flatMap((move): ItemStockEntry[] => {
        const identity = { ...itemOf(move.line), stock_condition: move.line.stock_condition };
        return [
            ...(move.from ? [{ ...identity, warehouse_id: move.from, delta: move.qty.negated() }] : []),
            ...(move.to ? [{ ...identity, warehouse_id: move.to, delta: move.qty }] : []),
        ];
    });
    const group = crypto.randomUUID();
    await postItemStockEntries(tx, entries, { posting_group_id: group, actor: context.actor, reason: context.reason.slice(0, 255), stock_transfer_id: transferId });
    return group;
}

/**
 * One posting group that moves goods from "Dalam Perjalanan" into an outlet, for each line (the line condition is kept): the receipt of a Kiriman
 * at its outlet (BR77, GOOD) and the return of a Retur difference back to its outlet (BR78, RETURN). The movements carry the transfer. The caller
 * holds the transit Warehouse and the outlet (FOR SHARE); this function locks the items (sorted), and the ledger locks the balances in key order.
 */
export async function postItemOutletReceipt(
    tx: TransferClient,
    transfer: { id: string; transit_id: string; outlet_id: string },
    received: readonly { line: LineRow; qty: Prisma.Decimal }[],
    context: { actor: string; reason: string },
): Promise<string> {
    const active = received.filter((entry) => entry.qty.greaterThan(0));
    if (active.length === 0) throw quantityInvalid("Tidak ada kuantitas untuk diposting");
    await lockItemStockItems(tx, active.map((entry) => itemOf(entry.line).item_id));
    const entries = active.flatMap((entry): ItemStockEntry[] => {
        const identity = { ...itemOf(entry.line), stock_condition: entry.line.stock_condition };
        return [
            { ...identity, warehouse_id: transfer.transit_id, delta: entry.qty.negated() },
            { ...identity, outlet_id: transfer.outlet_id, delta: entry.qty },
        ];
    });
    const group = crypto.randomUUID();
    await postItemStockEntries(tx, entries, { posting_group_id: group, actor: context.actor, reason: context.reason.slice(0, 255), stock_transfer_id: transfer.id });
    return group;
}

// ─── Shortage hold (BR61; transfer flow.md → S7c2 Hold derivation) ───────────────────────────────────────────────
// The hold is derived, never stored: an unsent ITEM transfer is held when a line with Dipesan above 0 sits on a GOOD key of
// its source whose reserved_qty is above its qty (Kurang = reserved − qty). An opname post makes the shortage; nothing is written then.

type ShortKey = { item_id: string; warehouse_id: string; sku: string; shortage: Prisma.Decimal };

/** The keys among `keys` whose Dipesan is above on hand, with the item sku and the Kurang. One query (D09). */
async function readShortKeys(client: TransferClient | Prisma.DefaultPrismaClient, keys: readonly ItemStockKey[]): Promise<ShortKey[]> {
    if (keys.length === 0) return [];
    const unique = [...new Map(keys.map((key) => [`${key.item_id}|${key.warehouse_id}|${key.stock_condition}`, keySql(key)])).values()];
    return client.$queryRaw<ShortKey[]>`
        SELECT b.item_id, b.warehouse_id, i.sku, b.reserved_qty - b.qty AS shortage
        FROM item_stock_balances b
        JOIN items i ON i.id = b.item_id
        WHERE (b.item_id, b.warehouse_id, b.stock_condition) IN (${Prisma.join(unique)}) AND b.reserved_qty > b.qty
        ORDER BY i.sku, b.item_id
    `;
}

const lineKey = (line: LineRow, warehouseId: string): ItemStockKey => ({ item_id: itemOf(line).item_id, warehouse_id: warehouseId, stock_condition: line.stock_condition });
const heldDetails = (short: readonly ShortKey[]) => short.map((row) => ({ sku: row.sku, shortage_qty: toQty(row.shortage) }));
/** The shortage hold reads the GOOD keys only: an opname counts GOOD only (BR73), so a REJECT or RETURN key never goes short. */
const isGood = (key: ItemStockKey): boolean => key.stock_condition === "GOOD";

/**
 * Hold check of a progression (submit, prepare, request send, approve send, send) of an ITEM transfer: 409 STOCK_TRANSFER_HELD with
 * one entry per short GOOD key. It runs under the locks of N5: items FOR UPDATE, then the balance rows of every booked key in key
 * order (each line with its condition), so a posting in flight is seen or waits. `alsoWarehouseIds` (Send: Dalam Perjalanan) adds
 * keys to the same ordered lock, because the ledger locks them next and a second ordered statement could deadlock with another
 * Send (D14). Call it after the freeze check.
 */
export async function assertNotHeld(
    tx: TransferClient,
    transfer: Pick<WarehouseSourceTransfer, "id" | "source_warehouse_id">,
    options: { alsoWarehouseIds?: readonly string[] } = {},
): Promise<void> {
    const booked = (await loadLines(tx, transfer.id)).filter((line) => line.item_id !== null && line.reserved_qty.greaterThan(0));
    if (booked.length === 0) return;
    await lockItemStockItems(tx, booked.map((line) => itemOf(line).item_id));
    const keys = booked.map((line) => lineKey(line, transfer.source_warehouse_id));
    await lockBalanceRows(tx, [...keys, ...(options.alsoWarehouseIds ?? []).flatMap((warehouseId) => booked.map((line) => lineKey(line, warehouseId)))]);
    const short = await readShortKeys(tx, keys.filter(isGood));
    if (short.length > 0) throw transferHeld(heldDetails(short));
}

/**
 * Edit of a held draft (flow.md → Edit of a held draft, ARC decision 7): a line that raises its reservation on a short GOOD key
 * answers 409 STOCK_TRANSFER_HELD before the ledger runs. A keep or a lower passes. All entry keys are locked in one ordered
 * statement, so the ledger lock that follows only repeats held locks (D14). The caller holds the Warehouses and the items.
 */
export async function assertNoRaiseOnShortKey(tx: TransferClient, entries: readonly ItemStockReservationEntry[]): Promise<void> {
    const raising = entries.filter((entry) => dec(entry.reserve_delta).greaterThan(0));
    if (raising.length === 0) return;
    await lockBalanceRows(tx, entries);
    const short = await readShortKeys(tx, raising.filter(isGood));
    if (short.length > 0) throw transferHeld(heldDetails(short));
}

/** The Kurang of the short GOOD key of each GOOD line with Dipesan above 0, by line id; a line that is not on a short key is absent. One query. */
export async function lineShortages(
    client: TransferClient | Prisma.DefaultPrismaClient,
    transfer: { source_warehouse_id: string },
    lines: readonly Pick<LineRow, "id" | "item_id" | "reserved_qty" | "stock_condition">[],
): Promise<Map<string, number>> {
    const booked = lines.filter((line) => line.item_id !== null && line.reserved_qty.greaterThan(0) && line.stock_condition === "GOOD");
    const short = await readShortKeys(client, booked.map((line) => ({ item_id: line.item_id!, warehouse_id: transfer.source_warehouse_id, stock_condition: "GOOD" as const })));
    const byItem = new Map(short.map((row) => [row.item_id, toQty(row.shortage)]));
    return new Map(booked.flatMap((line) => (byItem.has(line.item_id!) ? [[line.id, byItem.get(line.item_id!)!] as const] : [])));
}

/**
 * The ids of the held transfers among `ids`, or of every held transfer when `ids` is absent. One join of the lines to their source
 * balance keys, never a query per row (D09, N5). Prisma cannot compare two columns of a joined table, so the hold filter of
 * `my_tasks` takes this set whole: it has no cap and no limit, so no held transfer can hide (ARC decision 6).
 */
export async function heldTransferIds(client: TransferClient | Prisma.DefaultPrismaClient, ids?: readonly string[]): Promise<string[]> {
    if (ids !== undefined && ids.length === 0) return [];
    const page = ids === undefined ? Prisma.empty : Prisma.sql`AND t.id = ANY(${[...ids]}::uuid[])`;
    const rows = await client.$queryRaw<Array<{ id: string }>>`
        SELECT DISTINCT t.id
        FROM stock_transfers t
        JOIN stock_transfer_items i ON i.transfer_id = t.id
        JOIN item_stock_balances b ON b.item_id = i.item_id AND b.warehouse_id = t.source_warehouse_id AND b.stock_condition = 'GOOD'
        WHERE t.stock_domain = 'ITEM' AND t.status::text = ANY(${[...UNSENT_STATUSES]}::text[])
          AND i.stock_condition = 'GOOD' AND i.reserved_qty > 0 AND b.reserved_qty > b.qty
          ${page}
    `;
    return rows.map((row) => row.id);
}
