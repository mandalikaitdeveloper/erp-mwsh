import { createHash } from "node:crypto";
import { Prisma, type MovementEntityType, type StockCondition, type WarehouseStockRole } from "@prisma/client";
import { BadRequestError, ConflictError } from "./errors.js";

// Condition-aware stock posting primitive (contract §4). The caller owns the transaction,
// the business document, and the audit; this helper only locks, guards, and writes balances.

export type StockPostingEntry = {
    entity_type: MovementEntityType;
    entity_id: string;
    location_id: string;
    stock_condition: StockCondition;
    period_month: Date;
    // Signed change of the condition balance; never zero.
    delta: Prisma.Decimal.Value;
    // Movement idempotency key of this entry; requires context.idempotency_scope.
    idempotency_key?: string;
    // One posting can write several documents: this entry then has the group and the reason of its own document.
    document?: { posting_group_id: string; reason: string };
};

// "allow" lets only an FG GOOD balance go negative (integration stock documents, BR11).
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
    // The opname that posts: the only posting that passes the freeze guard of its own Warehouse (BR9).
    stock_opname_id?: string;
};

export type StockPostingResult = {
    entry: StockPostingEntry;
    qty_before: Prisma.Decimal;
    qty_after: Prisma.Decimal;
    movement_id: number;
};

type BalanceRow = { id: number; entity_id: string; location_id: string; stock_condition: StockCondition; period_month: Date; qty: Prisma.Decimal | number };

// Identifier whitelist: the entity type selects constant table names, never caller input.
const TABLES = {
    FG: { stock: Prisma.raw("fg_stocks"), column: Prisma.raw("fg_id"), entity: Prisma.raw("finish_goods") },
    RM: { stock: Prisma.raw("rm_stocks"), column: Prisma.raw("rm_id"), entity: Prisma.raw("raw_materials") },
} as const satisfies Record<MovementEntityType, { stock: Prisma.Sql; column: Prisma.Sql; entity: Prisma.Sql }>;

const ZERO = new Prisma.Decimal(0);

/*
 * Lock order for every stock posting (contract §4). Every path takes the locks in this order:
 *   1. domain and document locks (PO, condition document row, document-number advisory lock, the stock-document
 *      key lock, the integration client row FOR NO KEY UPDATE of a client save);
 *   2. the warehouse row: FOR SHARE by each writer that checks stock_role (lockStockWarehouse),
 *      FOR UPDATE by a stock_role change (warehouse.service update); the outlet row: FOR SHARE by each
 *      writer that checks the integration client of the outlet (lockOutletsForStockWrite), FOR UPDATE by a
 *      client save that changes it, by an outlet delete, and by an outlet update (the code lock, BR20);
 *   3. the item parent row (raw_materials / finish_goods) FOR UPDATE (lockStockItem, postStockEntries);
 *   4. balance rows in entity_type/entity_id/location_id/condition/period_month order (postStockEntries).
 * A writer reads stock_role only after its share lock; the role change checks stock history only after its
 * update lock. So a role change and a posting to the same warehouse never both commit (review r1 F2).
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

/** Locks the item parent row; callers use it to serialize identical requests before a replay check (review r1 F3). */
export async function lockStockItem(tx: Prisma.TransactionClient, entityType: MovementEntityType, entityId: string): Promise<void> {
    await tx.$queryRaw`SELECT id FROM ${TABLES[entityType].entity} WHERE id = ${entityId} FOR UPDATE`;
}

const balanceKey = (entityId: string, locationId: string, condition: StockCondition) => `${entityId}|${locationId}|${condition}`;

const compareText = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0);

// Stable lock order: entity_type/entity_id/location_id/condition/period_month (contract §4).
const compareEntries = (left: StockPostingEntry, right: StockPostingEntry) =>
    compareText(left.entity_type, right.entity_type)
    || compareText(left.entity_id, right.entity_id)
    || compareText(left.location_id, right.location_id)
    || compareText(left.stock_condition, right.stock_condition)
    || left.period_month.getTime() - right.period_month.getTime();

function normalizeDelta(entry: StockPostingEntry): Prisma.Decimal {
    if (entry.entity_type === "FG" && entry.stock_condition === "HOLD") {
        throw new BadRequestError("Kondisi HOLD tidak berlaku untuk FG", "STOCK_CONDITION_INVALID");
    }
    const delta = new Prisma.Decimal(entry.delta);
    if (!delta.isFinite() || delta.isZero()) throw new RangeError("Stock posting delta must be a nonzero finite number");
    const places = entry.entity_type === "FG" ? 0 : 2;
    if (delta.decimalPlaces() > places) throw new RangeError(`Stock posting delta allows at most ${places} decimal places`);
    return delta;
}

const insufficient = () => new BadRequestError("Saldo kondisi stok tidak mencukupi", "STOCK_INSUFFICIENT");

// fg_stocks.qty is a 32-bit integer: a balance outside it is refused, not left to fail in SQL (security review F1).
const FG_QTY_MIN = new Prisma.Decimal(-2_147_483_648);
const FG_QTY_MAX = new Prisma.Decimal(2_147_483_647);
const outOfRange = () => new BadRequestError("Saldo stok melebihi batas", "STOCK_QTY_OUT_OF_RANGE");

function assertBalance(entry: StockPostingEntry, qty: Prisma.Decimal, negativeAllowed: boolean): void {
    if (qty.isNegative() && !negativeAllowed) throw insufficient();
    if (entry.entity_type === "FG" && (qty.lessThan(FG_QTY_MIN) || qty.greaterThan(FG_QTY_MAX))) throw outOfRange();
}

const mayGoNegative = (entry: StockPostingEntry, context: StockPostingContext) =>
    context.negativeBalance === "allow" && entry.entity_type === "FG" && entry.stock_condition === "GOOD";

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

async function lockBalances(tx: Prisma.TransactionClient, entityType: MovementEntityType, entries: StockPostingEntry[]): Promise<BalanceRow[]> {
    const table = TABLES[entityType];
    const entityIds = [...new Set(entries.map((entry) => entry.entity_id))].sort(compareText);
    // Parent lock first: it serializes creation of the first balance row for a new key.
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM ${table.entity} WHERE id IN (${Prisma.join(entityIds)}) ORDER BY id FOR UPDATE
    `;
    if (locked.length !== entityIds.length) throw new RangeError("Stock posting entity does not exist");

    const keys = [...new Map(entries.map((entry) => [
        balanceKey(entry.entity_id, entry.location_id, entry.stock_condition),
        Prisma.sql`(${entry.entity_id}, ${entry.location_id}, ${entry.stock_condition}::"StockCondition")`,
    ])).values()];
    return tx.$queryRaw<BalanceRow[]>`
        SELECT id, ${table.column} AS entity_id, location_id, stock_condition, period_month, qty
        FROM ${table.stock}
        WHERE (${table.column}, location_id, stock_condition) IN (${Prisma.join(keys)})
        ORDER BY ${table.column}, location_id, stock_condition, period_month
        FOR UPDATE
    `;
}

/**
 * Freeze guard (BR9): a Warehouse with an active stock opname refuses every posting except the opname's own.
 * One read for the distinct locations (D09). Call it after the Warehouse lock of the writer: "Mulai hitung"
 * holds a stronger lock while it inserts the active row, so a writer either committed before the snapshot
 * or sees the row here. An outlet id matches no opname row and passes.
 */
export async function assertWarehouseNotFrozen(tx: Prisma.TransactionClient, locationIds: string[], ownOpnameId?: string): Promise<void> {
    const [message] = (await frozenWarehouses(tx, locationIds, ownOpnameId)).values();
    if (message) throw new ConflictError(message, "STOCK_WAREHOUSE_FROZEN");
}

/** The refusal message per Warehouse with an active stock opname, in one read and in the order of the opname number. */
export async function frozenWarehouses(tx: Pick<Prisma.TransactionClient, "$queryRaw">, locationIds: readonly string[], ownOpnameId?: string): Promise<Map<string, string>> {
    const locations = [...new Set(locationIds)].sort(compareText);
    if (locations.length === 0) return new Map();
    const own = ownOpnameId === undefined ? Prisma.empty : Prisma.sql`AND so.id <>${ownOpnameId}::uuid`;
    const rows = await tx.$queryRaw<Array<{ warehouse_id: string; document_number: string; warehouse_name: string }>>`
        SELECT so.warehouse_id, so.document_number, w.name AS warehouse_name
        FROM stock_opnames so
        JOIN warehouses w ON w.id = so.warehouse_id
        WHERE so.warehouse_id IN (${Prisma.join(locations)})
          AND so.status IN ('COUNTING'::"StockOpnameStatus", 'COUNTED'::"StockOpnameStatus", 'WAITING_APPROVAL'::"StockOpnameStatus")
          ${own}
        ORDER BY so.document_number
    `;
    const messages = new Map<string, string>();
    for (const row of rows) {
        if (messages.has(row.warehouse_id)) continue;
        messages.set(row.warehouse_id, `${row.warehouse_name} sedang stock opname ${row.document_number}. Posting stok ditolak sampai opname diposting atau dibatalkan.`);
    }
    return messages;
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

async function writeBalances(tx: Prisma.TransactionClient, entityType: MovementEntityType, rows: Map<string, MutableRow[]>, actor: string): Promise<void> {
    const table = TABLES[entityType];
    const updates: Prisma.Sql[] = [];
    const inserts: Prisma.Sql[] = [];
    for (const [key, keyRows] of rows) {
        const [entityId, locationId, condition] = key.split("|") as [string, string, StockCondition];
        for (const row of keyRows) {
            if (!row.changed) continue;
            if (row.id === null) {
                inserts.push(Prisma.sql`(${entityId}, ${locationId}, ${condition}::"StockCondition", ${row.period_month}::date, ${row.qty.toFixed(2)}::numeric, ${row.qty_before.toFixed(2)}::numeric, ${actor}, NOW() AT TIME ZONE 'UTC')`);
            } else {
                updates.push(Prisma.sql`(${row.id}::int, ${row.qty.toFixed(2)}::numeric, ${row.qty_before.toFixed(2)}::numeric)`);
            }
        }
    }
    if (updates.length > 0) {
        await tx.$executeRaw`
            UPDATE ${table.stock} AS stock
            SET qty = changed.qty, qty_before = changed.qty_before, updated_by = ${actor}, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(updates)}) AS changed(id, qty, qty_before)
            WHERE stock.id = changed.id
        `;
    }
    if (inserts.length > 0) {
        // No ON CONFLICT: a row created outside the parent lock fails the unique key and rolls back the posting.
        try {
            await tx.$executeRaw`
                INSERT INTO ${table.stock} (${table.column}, location_id, stock_condition, period_month, qty, qty_before, updated_by, updated_at)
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
 * negativeBalance "allow" lifts that guard for FG GOOD only.
 * All movements of the posting are inserted in one statement; a reused key fails it with P2002.
 */
export async function postStockEntries(
    tx: Prisma.TransactionClient,
    entries: StockPostingEntry[],
    context: StockPostingContext,
): Promise<StockPostingResult[]> {
    if (entries.length === 0) throw new RangeError("Stock posting requires at least one entry");
    assertIdempotency(entries, context);
    await assertWarehouseNotFrozen(tx, entries.map((entry) => entry.location_id), context.stock_opname_id);
    const deltas = new Map(entries.map((entry) => [entry, normalizeDelta(entry)]));
    const ordered = [...entries].sort(compareEntries);

    const rowsByType = new Map<MovementEntityType, Map<string, MutableRow[]>>();
    for (const entityType of ["FG", "RM"] as const) {
        const typed = ordered.filter((entry) => entry.entity_type === entityType);
        if (typed.length === 0) continue;
        const locked = await lockBalances(tx, entityType, typed);
        const byKey = new Map<string, MutableRow[]>();
        for (const entry of typed) byKey.set(balanceKey(entry.entity_id, entry.location_id, entry.stock_condition), []);
        for (const row of locked) {
            byKey.get(balanceKey(row.entity_id, row.location_id, row.stock_condition))?.push({
                id: row.id, period_month: row.period_month, qty: new Prisma.Decimal(row.qty), qty_before: ZERO, changed: false,
            });
        }
        rowsByType.set(entityType, byKey);
    }

    const balances = new Map<StockPostingEntry, { before: Prisma.Decimal; after: Prisma.Decimal }>();
    for (const entry of ordered) {
        const delta = deltas.get(entry)!;
        const rows = rowsByType.get(entry.entity_type)!.get(balanceKey(entry.entity_id, entry.location_id, entry.stock_condition))!;
        const period = entry.period_month.getTime();
        let exact = rows.find((row) => row.period_month.getTime() === period);
        const earlier = rows.filter((row) => row.period_month.getTime() < period).at(-1);
        const before = exact?.qty ?? earlier?.qty ?? ZERO;
        const after = before.plus(delta);
        const negativeAllowed = mayGoNegative(entry, context);
        assertBalance(entry, after, negativeAllowed);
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
            assertBalance(entry, next, negativeAllowed);
            later.qty_before = later.qty;
            later.qty = next;
            later.changed = true;
        }
        balances.set(entry, { before, after });
    }

    for (const [entityType, rows] of rowsByType) await writeBalances(tx, entityType, rows, context.actor);

    const movementIds = await insertMovements(tx, entries, deltas, balances, context);
    return entries.map((entry) => {
        const { before, after } = balances.get(entry)!;
        return { entry, qty_before: before, qty_after: after, movement_id: movementIds.get(entry)! };
    });
}

export type StockPeriodItem = { entity_type: MovementEntityType; entity_id: string; location_id: string };

/**
 * Opens the GOOD balance row of each item for each month that has none, at the ledger balance of that month
 * (the latest earlier row, else 0), with no movement. Takes the parent and balance locks like postStockEntries,
 * so call it after the Warehouse lock. Returns the number of rows it inserted.
 */
export async function openStockPeriods(
    tx: Prisma.TransactionClient,
    items: StockPeriodItem[],
    months: Date[],
    actor: string,
): Promise<number> {
    if (items.length === 0) throw new RangeError("openStockPeriods requires at least one item");
    if (months.length === 0) throw new RangeError("openStockPeriods requires at least one month");
    const periods = [...new Map(months.map((month) => [month.getTime(), month])).values()].sort((a, b) => a.getTime() - b.getTime());
    const stockCondition: StockCondition = "GOOD";

    let opened = 0;
    for (const entityType of ["FG", "RM"] as const) {
        const typed = [...new Map(items.filter((item) => item.entity_type === entityType)
            .map((item) => [balanceKey(item.entity_id, item.location_id, stockCondition), item])).values()];
        if (typed.length === 0) continue;
        const locked = await lockBalances(tx, entityType, typed.map((item) => ({ ...item, stock_condition: stockCondition, period_month: periods[0]!, delta: 0 })));
        const byKey = new Map<string, MutableRow[]>(typed.map((item) => [balanceKey(item.entity_id, item.location_id, stockCondition), []]));
        for (const row of locked) {
            byKey.get(balanceKey(row.entity_id, row.location_id, row.stock_condition))?.push({
                id: row.id, period_month: row.period_month, qty: new Prisma.Decimal(row.qty), qty_before: ZERO, changed: false,
            });
        }
        for (const rows of byKey.values()) {
            for (const period of periods) {
                if (rows.some((row) => row.period_month.getTime() === period.getTime())) continue;
                const earlier = rows.filter((row) => row.period_month.getTime() < period.getTime()).at(-1);
                const before = earlier?.qty ?? ZERO;
                rows.splice(earlier ? rows.indexOf(earlier) + 1 : 0, 0, { id: null, period_month: period, qty: before, qty_before: before, changed: true });
                opened += 1;
            }
        }
        await writeBalances(tx, entityType, byKey, actor);
    }
    return opened;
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
                location_id: entry.location_id,
                period_month: entry.period_month,
                stock_condition: entry.stock_condition,
                type: delta.isNegative() ? "OUT" : "IN",
                qty: delta.abs(),
                qty_before: before,
                qty_after: after,
                reason: entry.document?.reason ?? context.reason,
                posting_group_id: entry.document?.posting_group_id ?? context.posting_group_id,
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
