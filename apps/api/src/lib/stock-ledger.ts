import { createHash } from "node:crypto";
import { Prisma, type MovementEntityType, type StockCondition, type WarehouseStockRole } from "@prisma/client";
import { ITEM_ERROR_CODE } from "@erp/shared/inventory/item/item.schema";
import { BadRequestError, ConflictError, ValidationError } from "./errors.js";
import { lockItems, type LockedItem } from "./item-lock.js";

// Condition-aware stock posting primitive (contract §4). The caller owns the transaction,
// the business document, and the audit; this helper only locks, guards, and writes balances.
// Balances live in item_stocks, one per item, location, condition, and period (item-master IM8).

export type StockPostingEntry = {
    // The view that posts (FG or RM menu); stored on the movement as history. One item has one balance
    // whatever the view, so an FG and an RM entry of the same item move the same item_stocks row.
    entity_type: MovementEntityType;
    // The item id (items.id).
    entity_id: string;
    location_id: string;
    stock_condition: StockCondition;
    period_month: Date;
    // Signed change of the condition balance; never zero.
    delta: Prisma.Decimal.Value;
    // Movement idempotency key of this entry; requires context.idempotency_scope.
    idempotency_key?: string;
};

// "allow" lets only a GOOD balance go negative (integration stock documents, BR11, item-master IM11).
export type StockNegativeBalance = "reject" | "allow";

export type StockPostingContext = {
    posting_group_id: string;
    actor: string;
    reason: string;
    condition_document_id?: string;
    correction_of_id?: number;
    // Only for a single-entry posting without a document header (RM/FG adjustment).
    idempotency?: { scope: string; key: string; request_hash: string };
    // Scope of the per-entry keys of a posting with a document header; every entry carries a key.
    idempotency_scope?: string;
    negativeBalance?: StockNegativeBalance;
};

export type StockPostingResult = {
    entry: StockPostingEntry;
    qty_before: Prisma.Decimal;
    qty_after: Prisma.Decimal;
    movement_id: number;
};

type BalanceRow = { id: number; item_id: string; location_id: string; stock_condition: StockCondition; period_month: Date; qty: Prisma.Decimal | number };

const ZERO = new Prisma.Decimal(0);

/*
 * Lock order for every stock posting (contract §4). Every path takes the locks in this order:
 *   1. domain and document locks (PO, condition document row, document-number advisory lock, the stock-document
 *      key lock, the integration client row FOR NO KEY UPDATE of a client save);
 *   2. the warehouse row: FOR SHARE by each writer that checks stock_role (lockStockWarehouse),
 *      FOR UPDATE by a stock_role change (warehouse.service update); the outlet row: FOR SHARE by each
 *      writer that checks the integration client of the outlet (lockOutletsForStockWrite), FOR UPDATE by a
 *      client save that changes it, by an outlet delete, and by an outlet update (the code lock, BR20);
 *   3. the item rows FOR UPDATE, every item id of the operation sorted, in one statement (lockItems in
 *      item-lock.ts; lockStockItem, postStockEntries); the roles are read after this lock (IM4);
 *   4. item_stocks rows in item_id/location_id/condition/period_month order (postStockEntries).
 * A writer reads stock_role only after its share lock; the role change checks stock history only after its
 * update lock. So a role change and a posting to the same warehouse never both commit (review r1 F2).
 * postStockEntries takes the warehouse share lock of each HOLD entry itself (level 2) before the item lock.
 */

/** Takes the shared warehouse lock and returns the committed stock_role; null when the location is not a warehouse. */
export async function lockStockWarehouse(tx: Prisma.TransactionClient, locationId: string): Promise<WarehouseStockRole | null> {
    const [row] = await tx.$queryRaw<Array<{ stock_role: WarehouseStockRole }>>`
        SELECT stock_role FROM warehouses WHERE id = ${locationId} FOR SHARE
    `;
    return row?.stock_role ?? null;
}

// Outlets that an integration client writes stock at (docs/modules/integration/stock-document BR4, BR6, BR20).
// The outlet lock is level 2 of the lock order above, like the warehouse lock: call it before any FG row lock.

// BR6: ERP FG adjust and reject refuse an outlet that an integration client writes.
export const integrationManagedLocationError = () =>
    new ConflictError("Stok outlet ini dikelola client integrasi. Ubah stok lewat dokumen stok client.", "STOCK_LOCATION_INTEGRATION_MANAGED");

/**
 * Locks the outlet rows FOR SHARE in id order, then answers the active client id per outlet (null = free).
 * An id that is not an outlet (a warehouse) is absent from the map.
 * Two statements on purpose: under READ COMMITTED a statement that waited on a row lock still reads other
 * tables from its start snapshot, so a joined read would miss an assignment that a save ended meanwhile.
 */
export async function lockOutletsForStockWrite(tx: Prisma.TransactionClient, outletIds: string[]): Promise<Map<string, string | null>> {
    const ids = [...new Set(outletIds)].sort();
    if (ids.length === 0) return new Map();
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM outlets WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR SHARE
    `;
    if (locked.length === 0) return new Map();
    const active = await tx.$queryRaw<Array<{ outlet_id: string; client_id: string }>>`
        SELECT outlet_id, client_id FROM integration_stock_locations
        WHERE outlet_id IN (${Prisma.join(locked.map((row) => row.id))}) AND removed_at IS NULL
    `;
    const clientByOutlet = new Map(active.map((row) => [row.outlet_id, row.client_id]));
    return new Map(locked.map((row) => [row.id, clientByOutlet.get(row.id) ?? null]));
}

/**
 * Locks the item row (level 3, through lockItems); callers use it to serialize identical requests before a
 * replay check (review r1 F3). entityType is kept for the callers' signature; one item has one row.
 */
export async function lockStockItem(tx: Prisma.TransactionClient, _entityType: MovementEntityType, entityId: string): Promise<void> {
    await lockItems(tx, [entityId]);
}

const balanceKey = (itemId: string, locationId: string, condition: StockCondition) => `${itemId}|${locationId}|${condition}`;

const compareText = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0);

// Stable lock order: item_id/location_id/condition/period_month (flow.md#locks step 4); entity_type last.
const compareEntries = (left: StockPostingEntry, right: StockPostingEntry) =>
    compareText(left.entity_id, right.entity_id)
    || compareText(left.location_id, right.location_id)
    || compareText(left.stock_condition, right.stock_condition)
    || left.period_month.getTime() - right.period_month.getTime()
    || compareText(left.entity_type, right.entity_type);

// item_stocks.qty is Decimal(18,2) (D07): two places at most for any item; IM9 narrows it for the FG role.
function normalizeDelta(entry: StockPostingEntry): Prisma.Decimal {
    const delta = new Prisma.Decimal(entry.delta);
    if (!delta.isFinite() || delta.isZero()) throw new RangeError("Stock posting delta must be a nonzero finite number");
    if (delta.decimalPlaces() > 2) throw new RangeError("Stock posting delta allows at most 2 decimal places");
    return delta;
}

const insufficient = () => new BadRequestError("Saldo kondisi stok tidak mencukupi", "STOCK_INSUFFICIENT");

// item_stocks.qty is Decimal(18,2): a balance outside it is refused, not left to fail in SQL (security review F1).
const QTY_MAX = new Prisma.Decimal("9999999999999999.99");
const outOfRange = () => new BadRequestError("Saldo stok melebihi batas", "STOCK_QTY_OUT_OF_RANGE");

function assertBalance(qty: Prisma.Decimal, negativeAllowed: boolean): void {
    if (qty.isNegative() && !negativeAllowed) throw insufficient();
    if (qty.abs().greaterThan(QTY_MAX)) throw outOfRange();
}

// IM11: a negative GOOD balance only for an integration stock document posting.
const mayGoNegative = (entry: StockPostingEntry, context: StockPostingContext) =>
    context.negativeBalance === "allow" && entry.stock_condition === "GOOD";

const qtyNotWhole = () =>
    new ValidationError("Kuantitas barang dengan peran FG harus bilangan bulat", undefined, 422, ITEM_ERROR_CODE.STOCK_QTY_NOT_WHOLE);
const holdNotAllowed = () =>
    new ValidationError("Kondisi HOLD hanya untuk barang dengan peran RM, atau di gudang QC Incoming", undefined, 422, ITEM_ERROR_CODE.STOCK_HOLD_NOT_ALLOWED);

/** Level 2 for HOLD entries: the share lock on each warehouse, then its committed stock_role (null = not a warehouse). */
async function lockHoldLocations(tx: Prisma.TransactionClient, entries: StockPostingEntry[]): Promise<Map<string, WarehouseStockRole>> {
    const locationIds = [...new Set(entries.filter((entry) => entry.stock_condition === "HOLD").map((entry) => entry.location_id))].sort(compareText);
    if (locationIds.length === 0) return new Map();
    const rows = await tx.$queryRaw<Array<{ id: string; stock_role: WarehouseStockRole }>>`
        SELECT id, stock_role FROM warehouses WHERE id IN (${Prisma.join(locationIds)}) ORDER BY id FOR SHARE
    `;
    return new Map(rows.map((row) => [row.id, row.stock_role]));
}

/**
 * Role guards after the item lock (IM4). IM9: an item with the FG role takes whole quantities.
 * IM10: HOLD for an item with the RM role anywhere, and for any role item in a QC_INCOMING warehouse.
 */
function assertItemRules(
    entries: StockPostingEntry[],
    deltas: Map<StockPostingEntry, Prisma.Decimal>,
    items: Map<string, LockedItem>,
    stockRoles: Map<string, WarehouseStockRole>,
): void {
    for (const entry of entries) {
        const item = items.get(entry.entity_id);
        if (!item) throw new RangeError("Stock posting entity does not exist");
        if (item.fg_role && !deltas.get(entry)!.isInteger()) throw qtyNotWhole();
        if (entry.stock_condition !== "HOLD") continue;
        if (!item.rm_role && (!item.fg_role || stockRoles.get(entry.location_id) !== "QC_INCOMING")) throw holdNotAllowed();
        // CHECK stock_movements_fg_condition_check: the FG view never posts HOLD; QC posts HOLD through the RM view.
        if (entry.entity_type === "FG") throw new BadRequestError("Kondisi HOLD tidak diposting dari menu FG", "STOCK_CONDITION_INVALID");
    }
}

function assertIdempotency(entries: StockPostingEntry[], context: StockPostingContext): void {
    if (context.idempotency && entries.length !== 1) throw new RangeError("Movement idempotency applies to a single-entry posting");
    const keyed = entries.filter((entry) => entry.idempotency_key !== undefined).length;
    if (context.idempotency_scope === undefined) {
        if (keyed > 0) throw new RangeError("An entry idempotency key requires context.idempotency_scope");
        return;
    }
    if (context.idempotency) throw new RangeError("Use either context.idempotency or per-entry keys, not both");
    if (keyed !== entries.length) throw new RangeError("Every entry needs an idempotency key when context.idempotency_scope is set");
}

// Level 4. The item lock (level 3) comes first: it serializes creation of the first balance row for a new key.
async function lockBalances(tx: Prisma.TransactionClient, entries: StockPostingEntry[]): Promise<BalanceRow[]> {
    const keys = [...new Map(entries.map((entry) => [
        balanceKey(entry.entity_id, entry.location_id, entry.stock_condition),
        Prisma.sql`(${entry.entity_id}, ${entry.location_id}, ${entry.stock_condition}::"StockCondition")`,
    ])).values()];
    return tx.$queryRaw<BalanceRow[]>`
        SELECT id, item_id, location_id, stock_condition, period_month, qty
        FROM item_stocks
        WHERE (item_id, location_id, stock_condition) IN (${Prisma.join(keys)})
        ORDER BY item_id, location_id, stock_condition, period_month
        FOR UPDATE
    `;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

// A raw insert reports a unique violation as P2002, or as P2010 whose driver adapter cause has PostgreSQL code 23505.
function isUniqueViolation(err: unknown): boolean {
    if (!(err instanceof Prisma.PrismaClientKnownRequestError)) return false;
    if (err.code === "P2002") return true;
    if (err.code !== "P2010") return false;
    const adapterError = err.meta?.["driverAdapterError"];
    const cause = isRecord(adapterError) ? adapterError["cause"] : undefined;
    return isRecord(cause) && cause["originalCode"] === "23505";
}

type MutableRow = { id: number | null; period_month: Date; qty: Prisma.Decimal; qty_before: Prisma.Decimal; changed: boolean };

async function writeBalances(tx: Prisma.TransactionClient, rows: Map<string, MutableRow[]>, actor: string): Promise<void> {
    const updates: Prisma.Sql[] = [];
    const inserts: Prisma.Sql[] = [];
    for (const [key, keyRows] of rows) {
        const [itemId, locationId, condition] = key.split("|") as [string, string, StockCondition];
        for (const row of keyRows) {
            if (!row.changed) continue;
            if (row.id === null) {
                inserts.push(Prisma.sql`(${itemId}, ${locationId}, ${condition}::"StockCondition", ${row.period_month}::date, ${row.qty.toFixed(2)}::numeric, ${row.qty_before.toFixed(2)}::numeric, ${actor}, NOW() AT TIME ZONE 'UTC')`);
            } else {
                updates.push(Prisma.sql`(${row.id}::int, ${row.qty.toFixed(2)}::numeric, ${row.qty_before.toFixed(2)}::numeric)`);
            }
        }
    }
    if (updates.length > 0) {
        await tx.$executeRaw`
            UPDATE item_stocks AS stock
            SET qty = changed.qty, qty_before = changed.qty_before, updated_by = ${actor}, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(updates)}) AS changed(id, qty, qty_before)
            WHERE stock.id = changed.id
        `;
    }
    if (inserts.length > 0) {
        // No ON CONFLICT: a row created outside the item lock fails the unique key and rolls back the posting.
        try {
            await tx.$executeRaw`
                INSERT INTO item_stocks (item_id, location_id, stock_condition, period_month, qty, qty_before, updated_by, updated_at)
                VALUES ${Prisma.join(inserts)}
            `;
        } catch (err) {
            if (isUniqueViolation(err)) {
                throw new ConflictError("Saldo stok berubah bersamaan, coba lagi", "STOCK_POSTING_CONFLICT");
            }
            throw err;
        }
    }
}

/**
 * Posts signed condition deltas in the caller's transaction.
 * A month without its own row opens at the latest earlier balance of the same condition,
 * and every later row of that condition moves by the same delta. The current and every later
 * balance must stay nonnegative; otherwise the whole posting fails with STOCK_INSUFFICIENT.
 * negativeBalance "allow" lifts that guard for GOOD only (IM11).
 * Locks: the warehouse of each HOLD entry FOR SHARE (level 2), every item of the posting in one sorted
 * statement (level 3, IM4), then the balance rows (level 4). The role guards (IM9, IM10) run after the item lock.
 * All movements of the posting are inserted in one statement; a reused key fails it with P2002.
 */
export async function postStockEntries(
    tx: Prisma.TransactionClient,
    entries: StockPostingEntry[],
    context: StockPostingContext,
): Promise<StockPostingResult[]> {
    if (entries.length === 0) throw new RangeError("Stock posting requires at least one entry");
    assertIdempotency(entries, context);
    const deltas = new Map(entries.map((entry) => [entry, normalizeDelta(entry)]));
    const ordered = [...entries].sort(compareEntries);

    const stockRoles = await lockHoldLocations(tx, ordered);
    const items = await lockItems(tx, ordered.map((entry) => entry.entity_id));
    assertItemRules(ordered, deltas, items, stockRoles);

    const rowsByKey = new Map<string, MutableRow[]>();
    for (const entry of ordered) rowsByKey.set(balanceKey(entry.entity_id, entry.location_id, entry.stock_condition), []);
    for (const row of await lockBalances(tx, ordered)) {
        rowsByKey.get(balanceKey(row.item_id, row.location_id, row.stock_condition))?.push({
            id: row.id, period_month: row.period_month, qty: new Prisma.Decimal(row.qty), qty_before: ZERO, changed: false,
        });
    }

    const balances = new Map<StockPostingEntry, { before: Prisma.Decimal; after: Prisma.Decimal }>();
    for (const entry of ordered) {
        const delta = deltas.get(entry)!;
        const rows = rowsByKey.get(balanceKey(entry.entity_id, entry.location_id, entry.stock_condition))!;
        const period = entry.period_month.getTime();
        let exact = rows.find((row) => row.period_month.getTime() === period);
        const earlier = rows.filter((row) => row.period_month.getTime() < period).at(-1);
        const before = exact?.qty ?? earlier?.qty ?? ZERO;
        const after = before.plus(delta);
        const negativeAllowed = mayGoNegative(entry, context);
        assertBalance(after, negativeAllowed);
        if (exact) {
            exact.qty_before = exact.qty;
            exact.qty = after;
            exact.changed = true;
        } else {
            exact = { id: null, period_month: entry.period_month, qty: after, qty_before: before, changed: true };
            rows.splice(rows.indexOf(earlier!) + 1, 0, exact);
        }
        for (const later of rows.filter((row) => row.period_month.getTime() > period)) {
            const next = later.qty.plus(delta);
            assertBalance(next, negativeAllowed);
            later.qty_before = later.qty;
            later.qty = next;
            later.changed = true;
        }
        balances.set(entry, { before, after });
    }

    await writeBalances(tx, rowsByKey, context.actor);

    const movementIds = await insertMovements(tx, entries, deltas, balances, context);
    return entries.map((entry) => {
        const { before, after } = balances.get(entry)!;
        return { entry, qty_before: before, qty_after: after, movement_id: movementIds.get(entry)! };
    });
}

// One INSERT for every movement of the posting (D09). Keyed entries go in key order: two postings with the
// same keys then take the unique index locks in one order and cannot deadlock; the loser gets P2002.
async function insertMovements(
    tx: Prisma.TransactionClient,
    entries: StockPostingEntry[],
    deltas: Map<StockPostingEntry, Prisma.Decimal>,
    balances: Map<StockPostingEntry, { before: Prisma.Decimal; after: Prisma.Decimal }>,
    context: StockPostingContext,
): Promise<Map<StockPostingEntry, number>> {
    // PostgreSQL stores and returns a uuid in lowercase: keys are compared and sorted in that form.
    const keyOf = (entry: StockPostingEntry) => (entry.idempotency_key ?? context.idempotency?.key)?.toLowerCase() ?? null;
    const ordered = context.idempotency_scope === undefined
        ? entries
        : [...entries].sort((left, right) => compareText(keyOf(left)!, keyOf(right)!));
    const created = await tx.stockMovement.createManyAndReturn({
        data: ordered.map((entry) => {
            const delta = deltas.get(entry)!;
            const { before, after } = balances.get(entry)!;
            return {
                entity_type: entry.entity_type,
                entity_id: entry.entity_id,
                item_id: entry.entity_id,
                location_id: entry.location_id,
                period_month: entry.period_month,
                stock_condition: entry.stock_condition,
                type: delta.isNegative() ? "OUT" : "IN",
                qty: delta.abs(),
                qty_before: before,
                qty_after: after,
                reason: context.reason,
                posting_group_id: context.posting_group_id,
                condition_document_id: context.condition_document_id ?? null,
                correction_of_id: context.correction_of_id ?? null,
                idempotency_scope: context.idempotency_scope ?? context.idempotency?.scope ?? null,
                idempotency_key: keyOf(entry),
                request_hash: context.idempotency?.request_hash ?? null,
                created_by: context.actor,
            } satisfies Prisma.StockMovementCreateManyInput;
        }),
        select: {
            id: true, entity_id: true, location_id: true, stock_condition: true, period_month: true,
            idempotency_key: true, qty_before: true, qty_after: true,
        },
    });
    // RETURNING follows the VALUES order in PostgreSQL; check it, so a mismatch fails instead of misreporting ids.
    const ids = new Map<StockPostingEntry, number>();
    ordered.forEach((entry, index) => {
        const row = created[index];
        const { before, after } = balances.get(entry)!;
        const matches = row !== undefined
            && row.entity_id === entry.entity_id && row.location_id === entry.location_id
            && row.stock_condition === entry.stock_condition && row.period_month.getTime() === entry.period_month.getTime()
            && row.idempotency_key === keyOf(entry) && row.qty_before.equals(before) && row.qty_after.equals(after);
        if (!matches) throw new Error("Stock movement insert returned rows out of input order");
        ids.set(entry, row.id);
    });
    return ids;
}

// SHA-256 of a canonical payload (keys sorted) for idempotency request_hash columns.
export function stockRequestHash(payload: Record<string, string | number | boolean | null>): string {
    const canonical = JSON.stringify(Object.keys(payload).sort().map((key) => [key, payload[key]]));
    return createHash("sha256").update(canonical).digest("hex");
}
