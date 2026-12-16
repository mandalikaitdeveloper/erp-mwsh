import { Prisma, type ItemType, type StockCondition, type WarehouseStockRole } from "@prisma/client";
import { BadRequestError, ConflictError, NotFoundError } from "./errors.js";
import { isPrismaUniqueConflict, isPrismaUniqueErrorOn } from "./prisma-errors.js";
import { assertWarehouseNotFrozen } from "./stock-ledger.js";

// Item stock posting primitive (docs/modules/warehouse/item-stock-live/flow.md → Ledger). One live balance row per
// item, location (a Warehouse or, since S7f, an outlet), and condition, with no month (README BR1, BR76). The old ledger lib/stock-ledger.ts stays unchanged
// (parent BR30). The caller owns the transaction and takes the locks of the Lock order first: the Warehouse
// FOR SHARE, then the outlet FOR SHARE (lockItemStockOutlets), then the items FOR UPDATE.
// This file is the only writer of item_stock_balances and item_stock_movements (SOP 11, item-stock-writer.arch.test.ts).
// S7c2: an active opname of any domain freezes its Warehouse (BR8). Every entry that changes qty or raises reserved_qty is refused
// with 409 STOCK_WAREHOUSE_FROZEN after the replay check. Only `postItemStockOpname` passes an opname id and posts under the freeze.

// A key names one location: a Warehouse (`warehouse_id`) or an outlet (`outlet_id`), never both and never none (S7f, ADR 0028 D2).
// A caller that posts at a Warehouse passes `warehouse_id` only, as before S7f. `assertOneLocation` refuses any other shape.
export type ItemStockKey = {
    item_id: string;
    warehouse_id?: string;
    outlet_id?: string;
    stock_condition: StockCondition;
};

// The location columns as a raw row or a Prisma row holds them: the unused one is null.
type LocationColumns = { warehouse_id?: string | null; outlet_id?: string | null };

export type ItemStockEntry = ItemStockKey & {
    item_type: ItemType;
    // Signed change of the GOOD, HOLD, or REJECT balance; never zero. FG whole numbers, RM two decimals (BR3).
    delta: Prisma.Decimal.Value;
    // Movement key of this entry (UUID). Every entry of a posting carries one when context.idempotency is set.
    idempotency_key?: string;
    // Signed change of the GOOD reservation (reserved_qty) of the same key, never zero (S7c1, flow.md → Entries 1).
    reserve_delta?: Prisma.Decimal.Value;
    // True only for the source entry of a Send: it releases `reserve_delta` (negative) while it takes the qty out.
    consumes_reservation?: boolean;
    // Request line of the entry, for the details of STOCK_INSUFFICIENT, for example ["items", 0, "qty"].
    path?: Array<string | number>;
    // Own posting group of this entry (S11, stock document: one group per line). It replaces context.posting_group_id on the movement.
    // Allowed only when the context links no document: a document id is the posting group (assertDocumentShape).
    posting_group_id?: string;
};

// A reservation entry changes reserved_qty and nothing else. It writes no movement (flow.md → Entries 5).
export type ItemStockReservationEntry = ItemStockKey & {
    item_type: ItemType;
    reserve_delta: Prisma.Decimal.Value;
    path?: Array<string | number>;
};

export type ItemStockReservationResult = {
    entry: ItemStockReservationEntry;
    reserved_before: Prisma.Decimal;
    reserved_after: Prisma.Decimal;
};

export type ItemStockContext = {
    posting_group_id: string;
    actor: string;
    reason: string;
    // Scope and request hash of the posting (S11). The same key with another hash is IDEMPOTENCY_CONFLICT (BR9).
    idempotency?: { scope: string; request_hash: string };
    // Reject document of this posting (S7b). When set, it equals posting_group_id (Data rules 11); adjust and import leave it unset.
    condition_document_id?: string;
    // ITEM transfer of this posting (S7c1): the send, receipt, return, and loss movements carry it. A posting has either this or condition_document_id (CHECK item_stock_movements_transfer_document_check).
    stock_transfer_id?: string;
    // Outlet return receipt of this posting (S7e). Its lines carry it; the CHECK item_stock_movements_one_document_check allows one document link.
    outlet_return_id?: string;
    // Disposal of this posting (S7e). Its approval carries it; the same one-document CHECK applies.
    disposal_id?: string;
    // Daily sales import of this posting (S7g). Its execute and its cancel carry it; the same one-document CHECK applies.
    sales_import_id?: string;
};

// One line of an ITEM opname post (S7c2): the counted qty minus the system qty of the line, as a GOOD movement.
export type ItemStockOpnameEntry = ItemStockKey & {
    // An opname counts a Warehouse only (BR86: outlets have no opname).
    warehouse_id: string;
    stock_condition: "GOOD";
    item_type: ItemType;
    delta: Prisma.Decimal.Value;
};

export type ItemStockOpnameContext = { actor: string; reason: string };

export type ItemStockPostingResult = {
    entry: ItemStockEntry;
    qty_before: Prisma.Decimal;
    qty_after: Prisma.Decimal;
    movement_id: number;
};

// A balance row as the database holds it: one of the two location columns is null.
export type ItemStockBalanceRow = {
    item_id: string;
    warehouse_id: string | null;
    outlet_id: string | null;
    stock_condition: StockCondition;
    qty: Prisma.Decimal;
    reserved_qty: Prisma.Decimal;
};

// Any client that runs a raw read: the module client or a transaction client.
type RawClient = Pick<Prisma.TransactionClient, "$queryRaw">;

type BalanceRow = ItemStockBalanceRow & { id: number };

// The qty and the GOOD reservation of one balance key at one point of a call.
type KeyState = { qty: Prisma.Decimal; reserved: Prisma.Decimal };

// A live row in memory. A row without an id is new: the posting inserts it, with the item type of its entry.
type MutableRow = KeyState & { key: ItemStockKey; item_type: ItemType | null; id: number | null; changed: boolean };

// One validated entry: a qty delta (zero for a reservation entry) and a reservation delta (zero when it has none).
type Change = {
    source: ItemStockEntry | ItemStockReservationEntry;
    key: ItemStockKey;
    item_type: ItemType;
    qty: Prisma.Decimal;
    reserve: Prisma.Decimal;
    path?: Array<string | number>;
};

type Step = { before: KeyState; after: KeyState };
type Steps = Map<Change, Step>;

// The details of STOCK_INSUFFICIENT, one object per refused entry (api.md → S7c1). Quantities are plain numbers.
export type ItemStockInsufficientDetail = ItemStockKey & {
    path?: Array<string | number>;
    on_hand_qty: number;
    reserved_qty: number;
    available_qty: number;
};

// The limit of one change and of one balance: 13 whole digits and 2 decimals, 15 significant digits. A JS number keeps such a value
// exact, so the numbers of STOCK_INSUFFICIENT details equal the stored Decimal (D07). The column DECIMAL(18,2) is wider on purpose.
const QTY_LIMIT = new Prisma.Decimal("9999999999999.99");
const ZERO = new Prisma.Decimal(0);

const invalidQty = () => new BadRequestError("Jumlah stok tidak valid", "STOCK_QTY_INVALID");
const outOfRange = () => new BadRequestError("Saldo stok melebihi batas", "STOCK_QTY_OUT_OF_RANGE");
// The message names the balance that limits the OUT and the requested qty (ui.md → Messages). Plain digits; FG whole, RM two decimals.
const messageQty = (value: Prisma.Decimal, itemType: ItemType): string => value.toDecimalPlaces(itemType === "FG" ? 0 : 2).toFixed();

// 400 STOCK_INSUFFICIENT with the details of every refused entry. The status and the code stay as before S7c1 (H06).
class StockInsufficientError extends BadRequestError {
    public readonly details: ItemStockInsufficientDetail[];
    constructor(message: string, details: ItemStockInsufficientDetail[]) {
        super(message, "STOCK_INSUFFICIENT");
        this.details = details;
    }
}

type Failure = { change: Change; before: KeyState; release: boolean };

// The word of the messages for the location of a key (the text of a Warehouse stays as before S7f).
const placeNoun = (key: ItemStockKey): string => (key.outlet_id === undefined ? "gudang" : "outlet");

// A key without a reservation keeps the message of BR3. A key with Dipesan names Tersedia: the whole balance is not free.
function insufficientMessage({ change, before, release }: Failure): string {
    const { stock_condition } = change.key;
    const place = placeNoun(change.key);
    if (release) {
        return `Dipesan ${stock_condition} di ${place} ini ${messageQty(before.reserved, change.item_type)}. Jumlah ${messageQty(change.reserve.negated(), change.item_type)} melebihi jumlah dipesan.`;
    }
    const requested = change.reserve.greaterThan(ZERO) ? change.reserve : change.qty.negated();
    if (before.reserved.isZero() && !change.reserve.greaterThan(ZERO)) {
        return `Saldo ${stock_condition} di ${place} ini ${messageQty(before.qty, change.item_type)}. Jumlah ${messageQty(requested, change.item_type)} melebihi saldo itu.`;
    }
    return `Tersedia ${stock_condition} di ${place} ini ${messageQty(availableOf(before), change.item_type)}. Jumlah ${messageQty(requested, change.item_type)} melebihi stok yang tersedia.`;
}

// Tersedia of a key: on hand minus Dipesan, never below zero (README BR51).
const availableOf = (state: KeyState): Prisma.Decimal => Prisma.Decimal.max(state.qty.minus(state.reserved), ZERO);

const insufficientDetail = ({ change, before }: Failure): ItemStockInsufficientDetail => ({
    ...(change.path === undefined ? {} : { path: change.path }),
    item_id: change.key.item_id,
    ...(change.key.warehouse_id === undefined ? {} : { warehouse_id: change.key.warehouse_id }),
    ...(change.key.outlet_id === undefined ? {} : { outlet_id: change.key.outlet_id }),
    stock_condition: change.key.stock_condition,
    on_hand_qty: before.qty.toNumber(),
    reserved_qty: before.reserved.toNumber(),
    available_qty: availableOf(before).toNumber(),
});

// The first refused entry in key order gives the message; every refused entry gives one detail.
const insufficient = (failures: Failure[]) => new StockInsufficientError(insufficientMessage(failures[0]!), failures.map(insufficientDetail));
const postingConflict = () => new ConflictError("Saldo stok berubah bersamaan, coba lagi", "STOCK_POSTING_CONFLICT");

const compareText = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0);

/**
 * A key names exactly one location (S7f). Both ids, or none, is a programming error (RangeError, as the other shape checks).
 * A raw or Prisma row passes too: its unused column is null.
 */
function assertOneLocation(key: LocationColumns): { kind: "W" | "O"; id: string } {
    const warehouseId = key.warehouse_id ?? undefined;
    const outletId = key.outlet_id ?? undefined;
    if ((warehouseId === undefined) === (outletId === undefined)) {
        throw new RangeError("An item stock key needs exactly one of warehouse_id and outlet_id");
    }
    return warehouseId !== undefined ? { kind: "W", id: warehouseId } : { kind: "O", id: outletId! };
}

// The kind prefix keeps a Warehouse id and an outlet id apart in the maps (they are ids of different tables).
const balanceKey = (key: ItemStockKey | ItemStockBalanceRow): string => {
    const location = assertOneLocation(key);
    return `${key.item_id}|${location.kind}:${location.id}|${key.stock_condition}`;
};
// One predicate serves both kinds: the unused column is NULL, and IS NOT DISTINCT FROM matches NULL to NULL (flow.md → S7f Ledger changes).
const keySql = (key: ItemStockKey): Prisma.Sql => Prisma.sql`(item_id = ${key.item_id}
    AND warehouse_id IS NOT DISTINCT FROM ${key.warehouse_id ?? null}::text
    AND outlet_id IS NOT DISTINCT FROM ${key.outlet_id ?? null}::text
    AND stock_condition = ${key.stock_condition}::"StockCondition")`;
// Stable order by key: the order of the SQL lock, so the first refused entry does not depend on the caller's order.
const inKeyOrder = (changes: Change[]): Change[] => [...changes].sort((left, right) => compareText(balanceKey(left.key), balanceKey(right.key)));
const keyOf = (entry: ItemStockEntry): string | null => entry.idempotency_key?.toLowerCase() ?? null;

/** Takes the shared Warehouse lock and returns the committed row, or null when no Warehouse has the id. */
export async function lockItemStockWarehouse(
    tx: Prisma.TransactionClient,
    warehouseId: string,
): Promise<{ id: string; stock_role: WarehouseStockRole; deleted_at: Date | null } | null> {
    const [row] = await tx.$queryRaw<Array<{ id: string; stock_role: WarehouseStockRole; deleted_at: Date | null }>>`
        SELECT id, stock_role, deleted_at FROM warehouses WHERE id = ${warehouseId} FOR SHARE
    `;
    return row ?? null;
}

// BR16 (S11, moved here by N4): an ERP item writer refuses an outlet that an integration client writes.
// lib/stock-ledger.ts re-exports it, so the old FG callers keep their import until S12.
export const integrationManagedLocationError = () =>
    new ConflictError("Stok outlet ini dikelola client integrasi. Ubah stok lewat dokumen stok client.", "STOCK_LOCATION_INTEGRATION_MANAGED");

/**
 * Takes the shared lock of the outlets in id order and returns the committed rows, one per outlet that exists (S7f). The lock order puts it
 * after the Warehouse lock and before the items. An outlet soft delete locks the row FOR UPDATE, so it waits for a posting and a posting waits for it.
 * S11: each row also names the active integration client of the outlet (null = free). Two statements on purpose: under READ COMMITTED a
 * statement that waited on a row lock still reads other tables from its start snapshot, so a joined read would miss an assignment that a
 * client save committed meanwhile (L381). A client save locks the outlet FOR UPDATE, so after the share lock the second read is current.
 */
export async function lockItemStockOutlets(
    tx: Prisma.TransactionClient,
    ids: string[],
): Promise<Array<{ id: string; deleted_at: Date | null; integration_client_id: string | null }>> {
    const unique = [...new Set(ids)].sort(compareText);
    if (unique.length === 0) return [];
    const locked = await tx.$queryRaw<Array<{ id: string; deleted_at: Date | null }>>`
        SELECT id, deleted_at FROM outlets WHERE id IN (${Prisma.join(unique)}) ORDER BY id FOR SHARE
    `;
    if (locked.length === 0) return [];
    const active = await tx.$queryRaw<Array<{ outlet_id: string; client_id: string }>>`
        SELECT outlet_id, client_id FROM integration_stock_locations
        WHERE outlet_id IN (${Prisma.join(locked.map((row) => row.id))}) AND removed_at IS NULL
    `;
    const clientByOutlet = new Map(active.map((row) => [row.outlet_id, row.client_id]));
    return locked.map((row) => ({ ...row, integration_client_id: clientByOutlet.get(row.id) ?? null }));
}

/** Locks the item rows in one sorted statement and returns the committed rows (L354: deleted_at is read after the wait). */
export async function lockItemStockItems(
    tx: Prisma.TransactionClient,
    ids: string[],
): Promise<Array<{ id: string; type: ItemType; deleted_at: Date | null }>> {
    const unique = [...new Set(ids)].sort(compareText);
    if (unique.length === 0) return [];
    return tx.$queryRaw<Array<{ id: string; type: ItemType; deleted_at: Date | null }>>`
        SELECT id, type, deleted_at FROM items WHERE id IN (${Prisma.join(unique)}) ORDER BY id FOR UPDATE
    `;
}

/** The live balance rows of the keys. A key without a row has no row in the result. One query. */
export async function readItemStockBalances(client: RawClient, keys: ItemStockKey[]): Promise<ItemStockBalanceRow[]> {
    if (keys.length === 0) return [];
    const unique = [...new Map(keys.map((key) => [balanceKey(key), keySql(key)])).values()];
    return client.$queryRaw<ItemStockBalanceRow[]>`
        SELECT item_id, warehouse_id, outlet_id, stock_condition, qty, reserved_qty
        FROM item_stock_balances
        WHERE ${Prisma.join(unique, " OR ")}
        ORDER BY item_id, warehouse_id, outlet_id, stock_condition
    `;
}

/**
 * Read-only pre-check before a document number is used. Per key, the live balance plus the deltas of the key must
 * stay nonnegative, entry by entry, and must keep the booked quantity (qty_after >= reserved_after, README BR53).
 * It takes no lock. The posting still checks under its locks; this check is advice, not a guard.
 */
export async function assertItemStockCovers(client: RawClient, entries: ItemStockEntry[]): Promise<void> {
    if (entries.length === 0) return;
    const changes = entries.map(toChange);
    const live = new Map((await readItemStockBalances(client, entries)).map((row) => [balanceKey(row), row]));
    const rows = new Map<string, MutableRow>();
    for (const change of changes) {
        const row = live.get(balanceKey(change.key));
        if (row) rows.set(balanceKey(change.key), liveRow(row, null));
    }
    evaluateChanges(changes, rows, new Map());
}

/**
 * Posts signed deltas in the caller's transaction (BR4). It refuses a missing, trashed, or other-type item and a
 * missing or trashed Warehouse, after the caller's locks. A key that already has a movement replays its result,
 * or answers IDEMPOTENCY_CONFLICT when the request hash differs (BR12). The live row of each key is locked FOR UPDATE;
 * the balance after the delta must stay nonnegative (BR3). The movement time is the database clock of the insert (BR4).
 * An entry may carry `reserve_delta` (S7c1). A key keeps qty_after >= reserved_after, so an OUT cannot take booked stock
 * (BR53). Only a Send releases a reservation here: its source entry sets `consumes_reservation` and a negative `reserve_delta`.
 */
export async function postItemStockEntries(
    tx: Prisma.TransactionClient,
    entries: ItemStockEntry[],
    context: ItemStockContext,
): Promise<ItemStockPostingResult[]> {
    if (entries.length === 0) throw new RangeError("Item stock posting requires at least one entry");
    assertIdempotencyShape(entries, context);
    assertDocumentShape(context, entries);
    const changeOf = new Map(entries.map((entry) => [entry, toChange(entry)]));
    // The lock of each (scope, key) comes before the replay read, so a parallel posting of the same key waits for the winner
    // and then replays it or answers IDEMPOTENCY_CONFLICT. The unique index is the last guard, not the answer (S11, T08).
    await lockIdempotencyKeys(tx, entries, context);
    // Replays answer first, so a retry still gets its stored result after an item or Warehouse went to Trash (S11).
    const replays = await findReplays(tx, entries, context);
    const fresh = entries.filter((entry) => !replays.has(entry));
    let steps: Steps = new Map();
    const movementIds = new Map<ItemStockEntry, number>();

    if (fresh.length > 0) {
        const freshChanges = fresh.map((entry) => changeOf.get(entry)!);
        // The freeze check follows the replay, so a stored result still returns after the freeze began (flow.md → S7c2 Entries 1, 5).
        await assertNotFrozen(tx, freshChanges);
        await assertLiveTargets(tx, freshChanges);
        const written = await writeFreshChanges(tx, freshChanges, context, { opnameId: null, enforceShortage: true });
        steps = written.steps;
        for (const entry of fresh) movementIds.set(entry, written.movementIdByChange.get(changeOf.get(entry)!)!);
    }

    return entries.map((entry) => {
        const replay = replays.get(entry);
        if (replay) return { entry, qty_before: replay.qty_before, qty_after: replay.qty_after, movement_id: replay.id };
        const { before, after } = steps.get(changeOf.get(entry)!)!;
        return { entry, qty_before: before.qty, qty_after: after.qty, movement_id: movementIds.get(entry)! };
    });
}

/**
 * Changes the GOOD reservation of the keys and nothing else (S7c1, flow.md → Entries 5–7). It writes the balance row and no
 * movement. It takes the same locks as `postItemStockEntries`: the caller holds the Warehouse and the items, this function
 * locks the balance rows in key order. A key keeps 0 <= reserved_after <= qty_after, and a missing row has Tersedia 0,
 * so a booking above Tersedia answers 400 STOCK_INSUFFICIENT. A live STANDARD Warehouse holds a reservation; the QC Warehouse holds a REJECT one only.
 * A replay is the caller's job: the transfer event holds the stored response (flow.md → Replay of a reservation-only write).
 */
export async function changeItemStockReservations(
    tx: Prisma.TransactionClient,
    entries: ItemStockReservationEntry[],
): Promise<ItemStockReservationResult[]> {
    if (entries.length === 0) throw new RangeError("Item stock reservation requires at least one entry");
    const changes = entries.map(toReservationChange);
    // A reservation that grows is refused under a freeze; a release passes (flow.md → S7c2 Entries 3).
    await assertNotFrozen(tx, changes);
    await assertLiveTargets(tx, changes);
    const steps: Steps = new Map();
    const rows = applyChanges(changes, await lockBalances(tx, changes), steps, true);
    await writeBalances(tx, rows);
    return changes.map((change) => {
        const { before, after } = steps.get(change)!;
        return { entry: change.source as ItemStockReservationEntry, reserved_before: before.reserved, reserved_after: after.reserved };
    });
}

/**
 * The opname post (S7c2, flow.md → S7c2 Entries 7–12): posts the counted qty minus the system qty of each line as a GOOD movement
 * that carries `stock_opname_id`. The caller holds the opname row FOR UPDATE, the Warehouse FOR SHARE, and the items (Lock order).
 * The opname must be an ITEM opname in the active set at the Warehouse of the entries; its own freeze passes. The opname id is the
 * posting group, so the unique key blocks a second post of the same opname (STOCK_POSTING_CONFLICT). The shortage rule of S7c1 does not
 * apply: the post may leave qty below reserved_qty and never changes reserved_qty. qty and reserved_qty stay not negative.
 */
export async function postItemStockOpname(
    tx: Prisma.TransactionClient,
    opnameId: string,
    entries: ItemStockOpnameEntry[],
    context: ItemStockOpnameContext,
): Promise<ItemStockPostingResult[]> {
    if (entries.length === 0) throw new RangeError("Item stock opname posting requires at least one entry");
    if (entries.some((entry) => entry.warehouse_id === undefined || entry.outlet_id !== undefined)) {
        throw new RangeError("An opname post covers a Warehouse only");
    }
    const changes = entries.map((entry) => toChange(entry));
    const warehouseIds = [...new Set(entries.map((entry) => entry.warehouse_id))];
    if (warehouseIds.length !== 1) throw new RangeError("An opname post covers one Warehouse");
    await assertActiveItemOpname(tx, opnameId, warehouseIds[0]!);
    await assertWarehouseNotFrozen(tx, warehouseIds, opnameId);
    await assertLiveTargets(tx, changes);
    const written = await writeFreshChanges(
        tx,
        changes,
        { posting_group_id: opnameId, actor: context.actor, reason: context.reason },
        { opnameId, enforceShortage: false },
    );
    return entries.map((entry, index) => {
        const { before, after } = written.steps.get(changes[index]!)!;
        return { entry, qty_before: before.qty, qty_after: after.qty, movement_id: written.movementIdByChange.get(changes[index]!)! };
    });
}

// A value that is not a number makes Decimal throw. The caller gets STOCK_QTY_INVALID instead.
function parseDelta(value: Prisma.Decimal.Value): Prisma.Decimal {
    try {
        return new Prisma.Decimal(value);
    } catch {
        throw invalidQty();
    }
}

// A signed, nonzero value with the places of the item type (BR3): FG whole numbers, RM two decimals. Used for qty and reservation deltas.
function normalizeAmount(value: Prisma.Decimal.Value, itemType: ItemType): Prisma.Decimal {
    const amount = parseDelta(value);
    if (!amount.isFinite() || amount.isZero()) throw invalidQty();
    const places = itemType === "FG" ? 0 : 2;
    if (amount.decimalPlaces() > places) throw invalidQty();
    if (amount.abs().greaterThan(QTY_LIMIT)) throw outOfRange();
    return amount;
}

// The key of an entry, a raw row, or a Prisma row: only the used location column stays, and it must be exactly one (assertOneLocation).
const keyOfEntry = (entry: ItemStockKey | ItemStockBalanceRow): ItemStockKey => {
    const location = assertOneLocation(entry);
    return {
        item_id: entry.item_id,
        ...(location.kind === "W" ? { warehouse_id: location.id } : { outlet_id: location.id }),
        stock_condition: entry.stock_condition,
    };
};

// Shape rules of a posting entry (flow.md → S7c1 Entries 1). Programming errors throw RangeError, as the other shape checks do.
function toChange(entry: ItemStockEntry): Change {
    const qty = normalizeAmount(entry.delta, entry.item_type);
    const reserve = entry.reserve_delta === undefined ? ZERO : normalizeAmount(entry.reserve_delta, entry.item_type);
    if (!reserve.isZero() && entry.stock_condition === "HOLD") throw new RangeError("A HOLD entry cannot change a reservation");
    if (reserve.isNegative() && entry.consumes_reservation !== true) {
        throw new RangeError("A posting entry releases a reservation only with consumes_reservation (a Send)");
    }
    if (entry.consumes_reservation === true && !(reserve.isNegative() && qty.isNegative())) {
        throw new RangeError("consumes_reservation needs a negative delta and a negative reserve_delta");
    }
    return { source: entry, key: keyOfEntry(entry), item_type: entry.item_type, qty, reserve, path: entry.path };
}

// A reservation entry: reserve_delta not 0 and a qty delta of 0 (flow.md → S7c1 Entries 5).
function toReservationChange(entry: ItemStockReservationEntry): Change {
    if (entry.stock_condition === "HOLD") throw new RangeError("A HOLD entry cannot change a reservation");
    return {
        source: entry,
        key: keyOfEntry(entry),
        item_type: entry.item_type,
        qty: ZERO,
        reserve: normalizeAmount(entry.reserve_delta, entry.item_type),
        path: entry.path,
    };
}

function assertIdempotencyShape(entries: ItemStockEntry[], context: ItemStockContext): void {
    const keyed = entries.filter((entry) => entry.idempotency_key !== undefined).length;
    if (context.idempotency === undefined) {
        if (keyed > 0) throw new RangeError("An entry idempotency key requires context.idempotency");
        return;
    }
    if (keyed !== entries.length) throw new RangeError("Every entry needs an idempotency key when context.idempotency is set");
}

// The document id is the posting group of its movements. CHECK item_stock_movements_document_group_check pins the same equality.
// A posting has one document link at most (CHECK item_stock_movements_one_document_check); the check here refuses it before any write.
// An entry group would split the group of a document, so a posting with a document link takes none (S11, flow.md → Ledger change 2).
function assertDocumentShape(context: ItemStockContext, entries: ItemStockEntry[] = []): void {
    const links = [
        context.condition_document_id,
        context.stock_transfer_id,
        context.outlet_return_id,
        context.disposal_id,
        context.sales_import_id,
    ].filter((id) => id !== undefined);
    if (links.length > 1) {
        throw new RangeError("a posting carries one document link at most");
    }
    if (links.length > 0 && entries.some((entry) => entry.posting_group_id !== undefined)) {
        throw new RangeError("an entry posting_group_id cannot be used in a posting with a document link");
    }
    if (context.condition_document_id === undefined) return;
    if (context.condition_document_id.toLowerCase() !== context.posting_group_id.toLowerCase()) {
        throw new RangeError("condition_document_id must equal posting_group_id");
    }
}

// A STANDARD Warehouse holds every reservation. The QC Warehouse holds the REJECT reservation of a disposal only (S4-2c N4, BR47);
// a GOOD or RETURN reservation there stays refused (BR50). Every other role holds none.
function holdsReservation(role: WarehouseStockRole, condition: StockCondition): boolean {
    return role === "STANDARD" || (role === "QC_INCOMING" && condition === "REJECT");
}

/**
 * Refuses a missing or trashed Warehouse, and a missing, trashed, or other-type item. A change of a reservation also needs a
 * STANDARD Warehouse, or the QC Warehouse for REJECT (flow.md → S7c1 Entries 6; S4-2c N4). Reads after the caller's locks (L354).
 * An outlet key (S7f, BR76) needs a live outlet, an FG item, and the condition GOOD or RETURN. A reservation there is RETURN only (BR78).
 */
async function assertLiveTargets(tx: Prisma.TransactionClient, changes: Change[]): Promise<void> {
    const warehouseIds = [...new Set(changes.flatMap((change) => (change.key.warehouse_id === undefined ? [] : [change.key.warehouse_id])))];
    const outletIds = [...new Set(changes.flatMap((change) => (change.key.outlet_id === undefined ? [] : [change.key.outlet_id])))];
    const itemIds = [...new Set(changes.map((change) => change.key.item_id))];
    const warehouses = warehouseIds.length === 0
        ? []
        : await tx.warehouse.findMany({ where: { id: { in: warehouseIds } }, select: { id: true, deleted_at: true, stock_role: true } });
    const outlets = outletIds.length === 0 ? [] : await tx.outlet.findMany({ where: { id: { in: outletIds } }, select: { id: true, deleted_at: true } });
    const items = await tx.item.findMany({ where: { id: { in: itemIds } }, select: { id: true, type: true, deleted_at: true } });
    const warehouseById = new Map(warehouses.map((row) => [row.id, row]));
    for (const warehouseId of warehouseIds) {
        const row = warehouseById.get(warehouseId);
        if (!row) throw new NotFoundError("Gudang tidak ditemukan", "STOCK_LOCATION_NOT_FOUND");
        if (row.deleted_at) throw new BadRequestError("Gudang ada di Sampah", "STOCK_LOCATION_INVALID");
    }
    const outletById = new Map(outlets.map((row) => [row.id, row]));
    for (const outletId of outletIds) {
        const row = outletById.get(outletId);
        if (!row || row.deleted_at) throw new BadRequestError("Outlet tidak dapat dipakai untuk stok item", "STOCK_LOCATION_INVALID");
    }
    const itemById = new Map(items.map((row) => [row.id, row]));
    for (const change of changes) {
        const row = itemById.get(change.key.item_id);
        if (!row || row.deleted_at || row.type !== change.item_type) throw new NotFoundError("Item tidak ditemukan", "STOCK_ITEM_NOT_FOUND");
    }
    for (const change of changes) {
        if (change.key.outlet_id !== undefined) {
            const { stock_condition } = change.key;
            if (change.item_type !== "FG" || (stock_condition !== "GOOD" && stock_condition !== "RETURN")) {
                throw new BadRequestError("Outlet hanya menyimpan stok item FG dengan kondisi Good dan Return", "STOCK_CONDITION_INVALID");
            }
            if (!change.reserve.isZero() && stock_condition !== "RETURN") {
                throw new BadRequestError("Outlet hanya memesan stok Return", "STOCK_CONDITION_INVALID");
            }
            continue;
        }
        if (change.reserve.isZero()) continue;
        if (!holdsReservation(warehouseById.get(change.key.warehouse_id!)!.stock_role, change.key.stock_condition)) {
            throw new BadRequestError("Gudang ini tidak menyimpan stok yang bisa dipesan", "STOCK_LOCATION_INVALID");
        }
    }
}

/**
 * Freeze check (README BR8). It reads the active opnames of the Warehouses of the changes that change qty or raise
 * reserved_qty, of any domain, under the Warehouse lock of the caller. A release-only reservation change passes.
 * The read is the one of the legacy ledger, so both ledgers refuse with the same code and text.
 */
async function assertNotFrozen(tx: Prisma.TransactionClient, changes: Change[], ownOpnameId?: string): Promise<void> {
    // An outlet has no opname and no freeze (BR86), so only Warehouse keys reach the check.
    const raising = changes.filter((change) => change.key.warehouse_id !== undefined && (!change.qty.isZero() || change.reserve.greaterThan(ZERO)));
    await assertWarehouseNotFrozen(tx, raising.map((change) => change.key.warehouse_id!), ownOpnameId);
}

/** The opname of a post must be an ITEM opname in the active set at the Warehouse of the entries (flow.md → Opname post and its verification 1). */
async function assertActiveItemOpname(tx: Prisma.TransactionClient, opnameId: string, warehouseId: string): Promise<void> {
    const opname = await tx.stockOpname.findUnique({ where: { id: opnameId }, select: { warehouse_id: true, stock_domain: true, status: true } });
    if (!opname) throw new NotFoundError("Stock opname tidak ditemukan");
    const active = opname.status === "COUNTING" || opname.status === "COUNTED" || opname.status === "WAITING_APPROVAL";
    if (opname.stock_domain !== "ITEM" || opname.warehouse_id !== warehouseId || !active) {
        throw new ConflictError("Stock opname ini tidak aktif untuk gudang ini", "STOCK_OPNAME_STATUS_CONFLICT");
    }
}

type PostOptions = {
    // The opname of an opname post: the movements carry it. Null for every other posting.
    opnameId: string | null;
    // False only for the opname post: it may leave a shortage (flow.md → S7c2 Entries 7–8).
    enforceShortage: boolean;
};

/** Locks the balance rows, applies the changes, and writes the balances and movements (flow.md → Ledger, steps 3–5). */
async function writeFreshChanges(
    tx: Prisma.TransactionClient,
    changes: Change[],
    context: ItemStockContext,
    options: PostOptions,
): Promise<{ steps: Steps; movementIdByChange: Map<Change, number> }> {
    const steps: Steps = new Map();
    const rows = applyChanges(changes, await lockBalances(tx, changes), steps, options.enforceShortage);
    await writeBalances(tx, rows);
    const movementIdByChange = await insertMovements(tx, changes, steps, context, options.opnameId);
    return { steps, movementIdByChange };
}

/**
 * Takes one transaction advisory lock per (scope, key) of the posting, in one statement and in hash order, so two postings of
 * several keys never wait on each other in a cycle. The caller's item and Warehouse locks are already held. Postgres releases the
 * locks at commit or rollback, so a waiting posting reads the winner's committed movement (READ COMMITTED sees it).
 */
async function lockIdempotencyKeys(tx: Prisma.TransactionClient, entries: ItemStockEntry[], context: ItemStockContext): Promise<void> {
    if (context.idempotency === undefined) return;
    const names = [...new Set(entries.map((entry) => `item-stock-movement:${context.idempotency!.scope}:${keyOf(entry)!}`))];
    await tx.$queryRaw`
        SELECT pg_advisory_xact_lock(locked.hash)::text AS locked
        FROM (SELECT DISTINCT hashtextextended(name, 0) AS hash FROM unnest(${names}::text[]) AS name ORDER BY hash) AS locked
    `;
}

type StoredMovement = { id: number; request_hash: string | null; qty_before: Prisma.Decimal; qty_after: Prisma.Decimal };

/** Replays of the keys that already have a movement. A key with another request hash is a conflict (BR9). */
async function findReplays(
    tx: Prisma.TransactionClient,
    entries: ItemStockEntry[],
    context: ItemStockContext,
): Promise<Map<ItemStockEntry, StoredMovement>> {
    const replays = new Map<ItemStockEntry, StoredMovement>();
    const keyed = entries.filter((entry) => entry.idempotency_key !== undefined);
    if (keyed.length === 0 || context.idempotency === undefined) return replays;
    const stored = await tx.itemStockMovement.findMany({
        where: { idempotency_scope: context.idempotency.scope, idempotency_key: { in: keyed.map((entry) => keyOf(entry)!) } },
        select: { id: true, idempotency_key: true, request_hash: true, qty_before: true, qty_after: true },
    });
    const byKey = new Map(stored.map((row) => [row.idempotency_key, row]));
    for (const entry of keyed) {
        const row = byKey.get(keyOf(entry));
        if (!row) continue;
        if (row.request_hash !== context.idempotency.request_hash) {
            throw new ConflictError("Kunci idempotensi sudah dipakai untuk permintaan lain", "IDEMPOTENCY_CONFLICT");
        }
        replays.set(entry, row);
    }
    return replays;
}

/** Locks the live rows of the keys in key order (flow.md → Ledger, step 3). A key without a row has no row here. */
async function lockBalances(tx: Prisma.TransactionClient, changes: Change[]): Promise<BalanceRow[]> {
    const keys = [...new Map(changes.map((change) => [balanceKey(change.key), keySql(change.key)])).values()];
    return tx.$queryRaw<BalanceRow[]>`
        SELECT id, item_id, warehouse_id, outlet_id, stock_condition, qty, reserved_qty
        FROM item_stock_balances
        WHERE ${Prisma.join(keys, " OR ")}
        ORDER BY item_id, warehouse_id, outlet_id, stock_condition
        FOR UPDATE
    `;
}

const liveRow = (row: ItemStockBalanceRow, id: number | null): MutableRow => ({
    key: keyOfEntry(row),
    item_type: null,
    id,
    qty: new Prisma.Decimal(row.qty),
    reserved: new Prisma.Decimal(row.reserved_qty),
    changed: false,
});

/** Applies every change to the locked rows in memory. Throws before any write when a key is refused (BR3, BR53). */
function applyChanges(changes: Change[], locked: BalanceRow[], steps: Steps, enforceShortage: boolean): Map<string, MutableRow> {
    const rows = new Map<string, MutableRow>();
    for (const row of locked) rows.set(balanceKey(row), liveRow(row, row.id));
    evaluateChanges(changes, rows, steps, enforceShortage);
    return rows;
}

// BR53 with T14 F5: after is refused when qty_after < reserved_after and the shortage is above max(0, before shortage).
const shortageGrew = (initial: KeyState, after: KeyState): boolean =>
    after.reserved.minus(after.qty).greaterThan(Prisma.Decimal.max(initial.reserved.minus(initial.qty), ZERO));

/**
 * The rule of one call (flow.md → S7c1 Entries 2–3). Per key, entry by entry, in key order: qty_after >= 0 (BR3) and
 * reserved_after >= 0. After the last entry of the key: qty_after >= reserved_after (BR53), or the shortage (reserved − qty) did
 * not grow in this call. So a release (Cancel, reduction, the remainder of a Send) is never refused for a shortage (T14 F5);
 * a key that was already short stays short, but gets no new booking and no OUT. A refused key stops there, and the
 * other keys still run, so the details name every refused entry. The caller's rows change only for a key that passed.
 */
function evaluateChanges(changes: Change[], rows: Map<string, MutableRow>, steps: Steps, enforceShortage = true): void {
    const failures: Failure[] = [];
    const groups = new Map<string, Change[]>();
    for (const change of inKeyOrder(changes)) {
        const key = balanceKey(change.key);
        const group = groups.get(key);
        if (group) group.push(change);
        else groups.set(key, [change]);
    }
    for (const [key, group] of groups) {
        let row = rows.get(key);
        let refused = false;
        let last: { change: Change; before: KeyState } | undefined;
        const initial: KeyState = { qty: row?.qty ?? ZERO, reserved: row?.reserved ?? ZERO };
        for (const change of group) {
            const before: KeyState = { qty: row?.qty ?? ZERO, reserved: row?.reserved ?? ZERO };
            const after: KeyState = { qty: before.qty.plus(change.qty), reserved: before.reserved.plus(change.reserve) };
            // The message names the balance before this entry as the limit (README BR3).
            if (after.qty.isNegative() || after.reserved.isNegative()) {
                failures.push({ change, before, release: !after.qty.isNegative() && after.reserved.isNegative() });
                refused = true;
                break;
            }
            if (after.qty.greaterThan(QTY_LIMIT)) throw outOfRange();
            if (row) {
                row.qty = after.qty;
                row.reserved = after.reserved;
                row.changed = true;
            } else {
                row = { key: change.key, item_type: change.item_type, id: null, qty: after.qty, reserved: after.reserved, changed: true };
                rows.set(key, row);
            }
            steps.set(change, { before, after });
            last = { change, before };
        }
        if (enforceShortage && !refused && last && shortageGrew(initial, row!)) failures.push({ change: last.change, before: last.before, release: false });
    }
    if (failures.length > 0) throw insufficient(failures);
}

/** One UPDATE for the changed rows and one INSERT for the new rows (D09). The rows are already locked. */
async function writeBalances(tx: Prisma.TransactionClient, rows: Map<string, MutableRow>): Promise<void> {
    const updates: Prisma.Sql[] = [];
    const inserts: Prisma.Sql[] = [];
    for (const row of rows.values()) {
        if (!row.changed) continue;
        if (row.id === null) {
            inserts.push(Prisma.sql`(${row.key.item_id}, ${row.item_type!}::"ItemType", ${row.key.warehouse_id ?? null}::text, ${row.key.outlet_id ?? null}::text, ${row.key.stock_condition}::"StockCondition", ${row.qty.toFixed(2)}::numeric, ${row.reserved.toFixed(2)}::numeric, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC')`);
        } else {
            updates.push(Prisma.sql`(${row.id}::int, ${row.qty.toFixed(2)}::numeric, ${row.reserved.toFixed(2)}::numeric)`);
        }
    }
    if (updates.length > 0) {
        await tx.$executeRaw`
            UPDATE item_stock_balances AS balance
            SET qty = changed.qty, reserved_qty = changed.reserved_qty, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(updates)}) AS changed(id, qty, reserved_qty)
            WHERE balance.id = changed.id
        `;
    }
    if (inserts.length > 0) {
        // No ON CONFLICT: a row created outside the item lock fails the unique key and rolls back the posting (Data rules 1).
        try {
            await tx.$executeRaw`
                INSERT INTO item_stock_balances (item_id, item_type, warehouse_id, outlet_id, stock_condition, qty, reserved_qty, created_at, updated_at)
                VALUES ${Prisma.join(inserts)}
            `;
        } catch (err) {
            if (isPrismaUniqueConflict(err)) throw postingConflict();
            throw err;
        }
    }
}

/**
 * One INSERT for every movement of the posting (D09). Keyed entries go in key order (L040 lowercase keys).
 * The insert sends no created_at: the database default clock_timestamp() sets it, after the balance lock (BR4, N4).
 */
async function insertMovements(
    tx: Prisma.TransactionClient,
    changes: Change[],
    steps: Steps,
    context: ItemStockContext,
    opnameId: string | null,
): Promise<Map<Change, number>> {
    const keyed = context.idempotency !== undefined;
    const entryOf = (change: Change) => change.source as ItemStockEntry;
    const ordered = keyed ? [...changes].sort((left, right) => compareText(keyOf(entryOf(left))!, keyOf(entryOf(right))!)) : changes;
    let created: Array<{
        id: number;
        item_id: string;
        warehouse_id: string | null;
        outlet_id: string | null;
        stock_condition: StockCondition;
        idempotency_key: string | null;
        qty_before: Prisma.Decimal;
        qty_after: Prisma.Decimal;
    }>;
    try {
        created = await tx.itemStockMovement.createManyAndReturn({
            data: ordered.map((change) => {
                const entry = entryOf(change);
                const { before, after } = steps.get(change)!;
                return {
                    item_id: entry.item_id,
                    item_type: entry.item_type,
                    warehouse_id: entry.warehouse_id ?? null,
                    outlet_id: entry.outlet_id ?? null,
                    stock_condition: entry.stock_condition,
                    movement_type: change.qty.isNegative() ? ("OUT" as const) : ("IN" as const),
                    qty: change.qty.abs(),
                    qty_before: before.qty,
                    qty_after: after.qty,
                    reason: context.reason,
                    actor: context.actor,
                    posting_group_id: entry.posting_group_id ?? context.posting_group_id,
                    condition_document_id: context.condition_document_id ?? null,
                    stock_transfer_id: context.stock_transfer_id ?? null,
                    outlet_return_id: context.outlet_return_id ?? null,
                    disposal_id: context.disposal_id ?? null,
                    sales_import_id: context.sales_import_id ?? null,
                    stock_opname_id: opnameId,
                    idempotency_scope: context.idempotency?.scope ?? null,
                    idempotency_key: keyOf(entry),
                    request_hash: context.idempotency?.request_hash ?? null,
                };
            }),
            select: {
                id: true, item_id: true, warehouse_id: true, outlet_id: true, stock_condition: true,
                idempotency_key: true, qty_before: true, qty_after: true,
            },
        });
    } catch (err) {
        // Only the posting group key is a posting conflict. A same-key race is answered before the insert by the key lock (S11).
        if (isPrismaUniqueErrorOn(err, "posting_group_id")) throw postingConflict();
        throw err;
    }
    // RETURNING follows the VALUES order in PostgreSQL. Check it, so a mismatch fails and never misreports an id.
    const ids = new Map<Change, number>();
    ordered.forEach((change, index) => {
        const row = created[index];
        const entry = entryOf(change);
        const { before, after } = steps.get(change)!;
        const matches = row !== undefined
            && row.item_id === entry.item_id && row.warehouse_id === (entry.warehouse_id ?? null) && row.outlet_id === (entry.outlet_id ?? null)
            && row.stock_condition === entry.stock_condition
            && row.idempotency_key === keyOf(entry) && row.qty_before.equals(before.qty) && row.qty_after.equals(after.qty);
        if (!matches) throw new Error("Item stock movement insert returned rows out of input order");
        ids.set(change, row.id);
    });
    return ids;
}
