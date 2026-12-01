import { Prisma, type ItemType, type StockCondition, type WarehouseStockRole } from "@prisma/client";
import { BadRequestError, ConflictError, NotFoundError } from "./errors.js";
import { isPrismaUniqueConflict, isPrismaUniqueErrorOn } from "./prisma-errors.js";

// Item stock posting primitive (docs/modules/warehouse/item-stock/flow.md → Item ledger). It copies the
// algorithm of lib/stock-ledger.ts for the item tables (BR30: the old ledger stays unchanged). The caller owns
// the transaction and takes the locks of the Lock order first: the Warehouse FOR SHARE, then the items FOR UPDATE.
// This file is the only writer of item_stock_balances and item_stock_movements (SOP 11, item-stock-writer.arch.test.ts).

export type ItemStockKey = {
    item_id: string;
    warehouse_id: string;
    stock_condition: StockCondition;
};

export type ItemStockEntry = ItemStockKey & {
    item_type: ItemType;
    period_month: Date;
    // Signed change of the GOOD, HOLD, or REJECT balance; never zero. FG whole numbers, RM two decimals (BR3).
    delta: Prisma.Decimal.Value;
    // Movement key of this entry (UUID). Every entry of a posting carries one when context.idempotency is set.
    idempotency_key?: string;
};

export type ItemStockContext = {
    posting_group_id: string;
    actor: string;
    reason: string;
    // Scope and request hash of the posting (S11). The same key with another hash is IDEMPOTENCY_CONFLICT (BR9).
    idempotency?: { scope: string; request_hash: string };
};

export type ItemStockPostingResult = {
    entry: ItemStockEntry;
    qty_before: Prisma.Decimal;
    qty_after: Prisma.Decimal;
    movement_id: number;
};

export type ItemStockBalanceRow = ItemStockKey & { qty: Prisma.Decimal };

// Any client that runs a raw read: the module client or a transaction client.
type RawClient = Pick<Prisma.TransactionClient, "$queryRaw">;

type BalanceRow = ItemStockKey & { id: number; period_month: Date; qty: Prisma.Decimal };

type MutableRow = { id: number | null; period_month: Date; qty: Prisma.Decimal; changed: boolean };

// DECIMAL(18,2) holds 16 whole digits and 2 decimals (data.md → Models).
const QTY_LIMIT = new Prisma.Decimal("9999999999999999.99");
const ZERO = new Prisma.Decimal(0);

const invalidQty = () => new BadRequestError("Jumlah stok tidak valid", "STOCK_QTY_INVALID");
const outOfRange = () => new BadRequestError("Saldo stok melebihi batas", "STOCK_QTY_OUT_OF_RANGE");
// The message names the balance that limits the OUT and the requested qty (ui.md → Messages). Plain digits; FG whole, RM two decimals.
const messageQty = (value: Prisma.Decimal, itemType: ItemType): string => value.toDecimalPlaces(itemType === "FG" ? 0 : 2).toFixed();
const insufficient = (entry: ItemStockEntry, limit: Prisma.Decimal, requested: Prisma.Decimal) =>
    new BadRequestError(
        `Saldo ${entry.stock_condition} di gudang ini ${messageQty(limit, entry.item_type)}. Jumlah ${messageQty(requested, entry.item_type)} melebihi saldo itu.`,
        "STOCK_INSUFFICIENT",
    );
const postingConflict = () => new ConflictError("Saldo stok berubah bersamaan, coba lagi", "STOCK_POSTING_CONFLICT");

const compareText = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0);
const balanceKey = (key: ItemStockKey) => `${key.item_id}|${key.warehouse_id}|${key.stock_condition}`;
const keySql = (key: ItemStockKey) => Prisma.sql`(${key.item_id}, ${key.warehouse_id}, ${key.stock_condition}::"StockCondition")`;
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

/** The exact-month balance rows of the keys. A key without a row for that month has no row in the result. One query. */
export async function readItemStockBalances(client: RawClient, keys: ItemStockKey[], period: Date): Promise<ItemStockBalanceRow[]> {
    if (keys.length === 0) return [];
    const unique = [...new Map(keys.map((key) => [balanceKey(key), keySql(key)])).values()];
    return client.$queryRaw<ItemStockBalanceRow[]>`
        SELECT item_id, warehouse_id, stock_condition, qty
        FROM item_stock_balances
        WHERE period_month = ${period}::date AND (item_id, warehouse_id, stock_condition) IN (${Prisma.join(unique)})
        ORDER BY item_id, warehouse_id, stock_condition
    `;
}

/**
 * Read-only pre-check before a document number is used. It runs the same coverage rule as the posting, without
 * locks. The posting still checks under its locks; this check is advice, not a guard.
 */
export async function assertItemStockCovers(client: RawClient, entries: ItemStockEntry[]): Promise<void> {
    if (entries.length === 0) return;
    const deltas = entries.map((entry) => ({ key: balanceKey(entry), period: entry.period_month.getTime(), delta: normalizeDelta(entry), entry }));
    const keys = [...new Map(entries.map((entry) => [balanceKey(entry), keySql(entry)])).values()];
    const rows = await client.$queryRaw<Array<ItemStockBalanceRow & { period_month: Date }>>`
        SELECT item_id, warehouse_id, stock_condition, period_month, qty
        FROM item_stock_balances
        WHERE (item_id, warehouse_id, stock_condition) IN (${Prisma.join(keys)})
        ORDER BY item_id, warehouse_id, stock_condition, period_month
    `;
    for (const key of new Set(deltas.map((item) => item.key))) {
        const group = deltas.filter((item) => item.key === key).sort((left, right) => left.period - right.period);
        const rowsOfKey = rows.filter((row) => balanceKey(row) === key);
        const earliest = group[0]!.period;
        // A balance changes only at a row month or at a posting month, so these points cover every change.
        const points = new Set<number>(group.map((item) => item.period));
        for (const row of rowsOfKey) if (row.period_month.getTime() >= earliest) points.add(row.period_month.getTime());
        const sorted = [...points].sort((left, right) => left - right);
        const balanceAt = (point: number) => rowsOfKey.filter((row) => row.period_month.getTime() <= point).at(-1)?.qty ?? ZERO;
        for (const point of sorted) {
            const cumulative = group.filter((item) => item.period <= point).reduce((sum, item) => sum.plus(item.delta), ZERO);
            if (balanceAt(point).plus(cumulative).isNegative()) {
                // Every point is at or after the earliest posting month, so the minimum is the most that can go out (BR5).
                throw insufficient(group[0]!.entry, Prisma.Decimal.min(...sorted.map(balanceAt)), cumulative.negated());
            }
        }
    }
}

/**
 * Posts signed deltas in the caller's transaction (BR4). It refuses a missing, trashed, or other-type item and a
 * missing or trashed Warehouse, after the caller's locks. A key that already has a movement replays its result,
 * or answers IDEMPOTENCY_CONFLICT when the request hash differs. A month without a row opens at the latest earlier
 * balance, and every later row moves by the same delta (BR6). Every affected month must stay nonnegative (BR5).
 */
export async function postItemStockEntries(
    tx: Prisma.TransactionClient,
    entries: ItemStockEntry[],
    context: ItemStockContext,
): Promise<ItemStockPostingResult[]> {
    if (entries.length === 0) throw new RangeError("Item stock posting requires at least one entry");
    assertIdempotencyShape(entries, context);
    const deltas = new Map(entries.map((entry) => [entry, normalizeDelta(entry)]));
    // Replays answer first, so a retry still gets its stored result after an item or Warehouse went to Trash (S11).
    const replays = await findReplays(tx, entries, context);
    const fresh = entries.filter((entry) => !replays.has(entry));
    if (fresh.length > 0) await assertLiveTargets(tx, fresh);
    const balances = new Map<ItemStockEntry, { before: Prisma.Decimal; after: Prisma.Decimal }>();
    const movementIds = new Map<ItemStockEntry, number>();

    if (fresh.length > 0) {
        const locked = await lockBalances(tx, fresh);
        const rowsByKey = applyDeltas(fresh, deltas, locked, balances);
        await writeBalances(tx, rowsByKey, fresh);
        for (const [entry, id] of await insertMovements(tx, fresh, deltas, balances, context)) movementIds.set(entry, id);
    }

    return entries.map((entry) => {
        const replay = replays.get(entry);
        if (replay) return { entry, qty_before: replay.qty_before, qty_after: replay.qty_after, movement_id: replay.id };
        const { before, after } = balances.get(entry)!;
        return { entry, qty_before: before, qty_after: after, movement_id: movementIds.get(entry)! };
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

function normalizeDelta(entry: ItemStockEntry): Prisma.Decimal {
    const delta = parseDelta(entry.delta);
    if (!delta.isFinite() || delta.isZero()) throw invalidQty();
    const places = entry.item_type === "FG" ? 0 : 2;
    if (delta.decimalPlaces() > places) throw invalidQty();
    if (delta.abs().greaterThan(QTY_LIMIT)) throw outOfRange();
    return delta;
}

function assertIdempotencyShape(entries: ItemStockEntry[], context: ItemStockContext): void {
    const keyed = entries.filter((entry) => entry.idempotency_key !== undefined).length;
    if (context.idempotency === undefined) {
        if (keyed > 0) throw new RangeError("An entry idempotency key requires context.idempotency");
        return;
    }
    if (keyed !== entries.length) throw new RangeError("Every entry needs an idempotency key when context.idempotency is set");
}

/** Refuses a missing or trashed Warehouse, and a missing, trashed, or other-type item. Reads after the caller's locks (L354). */
async function assertLiveTargets(tx: Prisma.TransactionClient, entries: ItemStockEntry[]): Promise<void> {
    const warehouseIds = [...new Set(entries.map((entry) => entry.warehouse_id))];
    const itemIds = [...new Set(entries.map((entry) => entry.item_id))];
    const warehouses = await tx.warehouse.findMany({ where: { id: { in: warehouseIds } }, select: { id: true, deleted_at: true } });
    const items = await tx.item.findMany({ where: { id: { in: itemIds } }, select: { id: true, type: true, deleted_at: true } });
    const warehouseById = new Map(warehouses.map((row) => [row.id, row]));
    for (const warehouseId of warehouseIds) {
        const row = warehouseById.get(warehouseId);
        if (!row) throw new NotFoundError("Gudang tidak ditemukan", "STOCK_LOCATION_NOT_FOUND");
        if (row.deleted_at) throw new BadRequestError("Gudang ada di Sampah", "STOCK_LOCATION_INVALID");
    }
    const itemById = new Map(items.map((row) => [row.id, row]));
    for (const entry of entries) {
        const row = itemById.get(entry.item_id);
        if (!row || row.deleted_at || row.type !== entry.item_type) throw new NotFoundError("Item tidak ditemukan", "STOCK_ITEM_NOT_FOUND");
    }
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

async function lockBalances(tx: Prisma.TransactionClient, entries: ItemStockEntry[]): Promise<BalanceRow[]> {
    const keys = [...new Map(entries.map((entry) => [balanceKey(entry), keySql(entry)])).values()];
    return tx.$queryRaw<BalanceRow[]>`
        SELECT id, item_id, warehouse_id, stock_condition, period_month, qty
        FROM item_stock_balances
        WHERE (item_id, warehouse_id, stock_condition) IN (${Prisma.join(keys)})
        ORDER BY item_id, warehouse_id, stock_condition, period_month
        FOR UPDATE
    `;
}

/** Applies every delta to the locked rows in memory. Throws before any write when a month would go negative. */
function applyDeltas(
    entries: ItemStockEntry[],
    deltas: Map<ItemStockEntry, Prisma.Decimal>,
    locked: BalanceRow[],
    balances: Map<ItemStockEntry, { before: Prisma.Decimal; after: Prisma.Decimal }>,
): Map<string, MutableRow[]> {
    const rowsByKey = new Map<string, MutableRow[]>();
    for (const entry of entries) rowsByKey.set(balanceKey(entry), []);
    for (const row of locked) {
        rowsByKey.get(balanceKey(row))?.push({ id: row.id, period_month: row.period_month, qty: new Prisma.Decimal(row.qty), changed: false });
    }
    const ordered = [...entries].sort((left, right) =>
        compareText(balanceKey(left), balanceKey(right)) || left.period_month.getTime() - right.period_month.getTime());
    for (const entry of ordered) {
        const delta = deltas.get(entry)!;
        const rows = rowsByKey.get(balanceKey(entry))!;
        const period = entry.period_month.getTime();
        let exact = rows.find((row) => row.period_month.getTime() === period);
        const earlier = rows.filter((row) => row.period_month.getTime() < period).at(-1);
        const before = exact?.qty ?? earlier?.qty ?? ZERO;
        const after = before.plus(delta);
        // The most that can go out: the smallest balance of this month and every later month, before this entry (BR5).
        const limit = Prisma.Decimal.min(before, ...rows.filter((row) => row.period_month.getTime() > period).map((row) => row.qty));
        const refuse = () => insufficient(entry, limit, delta.negated());
        assertBalance(after, refuse);
        if (exact) {
            exact.qty = after;
            exact.changed = true;
        } else {
            exact = { id: null, period_month: entry.period_month, qty: after, changed: true };
            rows.splice(earlier ? rows.indexOf(earlier) + 1 : 0, 0, exact);
        }
        for (const later of rows.filter((row) => row.period_month.getTime() > period)) {
            const next = later.qty.plus(delta);
            assertBalance(next, refuse);
            later.qty = next;
            later.changed = true;
        }
        balances.set(entry, { before, after });
    }
    return rowsByKey;
}

function assertBalance(qty: Prisma.Decimal, refuse: () => BadRequestError): void {
    if (qty.isNegative()) throw refuse();
    if (qty.greaterThan(QTY_LIMIT)) throw outOfRange();
}

async function writeBalances(tx: Prisma.TransactionClient, rowsByKey: Map<string, MutableRow[]>, entries: ItemStockEntry[]): Promise<void> {
    const typeByKey = new Map(entries.map((entry) => [balanceKey(entry), entry.item_type]));
    const updates: Prisma.Sql[] = [];
    const inserts: Prisma.Sql[] = [];
    for (const [key, rows] of rowsByKey) {
        const [itemId, warehouseId, condition] = key.split("|") as [string, string, StockCondition];
        for (const row of rows) {
            if (!row.changed) continue;
            if (row.id === null) {
                inserts.push(Prisma.sql`(${itemId}, ${typeByKey.get(key)!}::"ItemType", ${warehouseId}, ${condition}::"StockCondition", ${row.period_month}::date, ${row.qty.toFixed(2)}::numeric, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC')`);
            } else {
                updates.push(Prisma.sql`(${row.id}::int, ${row.qty.toFixed(2)}::numeric)`);
            }
        }
    }
    if (updates.length > 0) {
        await tx.$executeRaw`
            UPDATE item_stock_balances AS balance
            SET qty = changed.qty, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(updates)}) AS changed(id, qty)
            WHERE balance.id = changed.id
        `;
    }
    if (inserts.length > 0) {
        // No ON CONFLICT: a row created outside the item lock fails the unique key and rolls back the posting.
        try {
            await tx.$executeRaw`
                INSERT INTO item_stock_balances (item_id, item_type, warehouse_id, stock_condition, period_month, qty, created_at, updated_at)
                VALUES ${Prisma.join(inserts)}
            `;
        } catch (err) {
            if (isPrismaUniqueConflict(err)) throw postingConflict();
            throw err;
        }
    }
}

/** One INSERT for every movement of the posting (D09). Keyed entries go in key order (L040 lowercase keys). */
async function insertMovements(
    tx: Prisma.TransactionClient,
    entries: ItemStockEntry[],
    deltas: Map<ItemStockEntry, Prisma.Decimal>,
    balances: Map<ItemStockEntry, { before: Prisma.Decimal; after: Prisma.Decimal }>,
    context: ItemStockContext,
): Promise<Map<ItemStockEntry, number>> {
    const keyed = context.idempotency !== undefined;
    const ordered = keyed ? [...entries].sort((left, right) => compareText(keyOf(left)!, keyOf(right)!)) : entries;
    let created: Array<{
        id: number;
        item_id: string;
        warehouse_id: string;
        stock_condition: StockCondition;
        period_month: Date;
        idempotency_key: string | null;
        qty_before: Prisma.Decimal;
        qty_after: Prisma.Decimal;
    }>;
    try {
        created = await tx.itemStockMovement.createManyAndReturn({
            data: ordered.map((entry) => {
                const delta = deltas.get(entry)!;
                const { before, after } = balances.get(entry)!;
                return {
                    item_id: entry.item_id,
                    item_type: entry.item_type,
                    warehouse_id: entry.warehouse_id,
                    stock_condition: entry.stock_condition,
                    period_month: entry.period_month,
                    movement_type: delta.isNegative() ? ("OUT" as const) : ("IN" as const),
                    qty: delta.abs(),
                    qty_before: before,
                    qty_after: after,
                    reason: context.reason,
                    actor: context.actor,
                    posting_group_id: context.posting_group_id,
                    idempotency_scope: context.idempotency?.scope ?? null,
                    idempotency_key: keyOf(entry),
                    request_hash: context.idempotency?.request_hash ?? null,
                };
            }),
            select: {
                id: true, item_id: true, warehouse_id: true, stock_condition: true, period_month: true,
                idempotency_key: true, qty_before: true, qty_after: true,
            },
        });
    } catch (err) {
        // Only the posting group key is a posting conflict. The idempotency key reaches the caller's replay handler (S11).
        if (isPrismaUniqueErrorOn(err, "posting_group_id")) throw postingConflict();
        throw err;
    }
    // RETURNING follows the VALUES order in PostgreSQL. Check it, so a mismatch fails and never misreports an id.
    const ids = new Map<ItemStockEntry, number>();
    ordered.forEach((entry, index) => {
        const row = created[index];
        const { before, after } = balances.get(entry)!;
        const matches = row !== undefined
            && row.item_id === entry.item_id && row.warehouse_id === entry.warehouse_id
            && row.stock_condition === entry.stock_condition && row.period_month.getTime() === entry.period_month.getTime()
            && row.idempotency_key === keyOf(entry) && row.qty_before.equals(before) && row.qty_after.equals(after);
        if (!matches) throw new Error("Item stock movement insert returned rows out of input order");
        ids.set(entry, row.id);
    });
    return ids;
}
