import { lockItemStockItems, lockItemStockOutlets, lockItemStockWarehouse, postItemStockEntries, type ItemStockEntry } from "../../src/lib/item-stock-ledger.js";
import { Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import { carriedFgStock, carriedRmStock, loadSkippedTrashStock, rmItemIsLive } from "./carried-stock.js";
import type { ControlTotal } from "./control-totals.js";
import { asTotal, chunksOf, SCRIPT_ACTOR, type ItemMapEntry, type Stage, type StageContext } from "./stage.js";
import { pairedFgSql } from "./pair-sql.js";

/** The reason of every opening movement (BR9). */
export const OPENING_STOCK_REASON = "Migrasi saldo";

type Tx = StageContext["tx"];
type OpeningBalance = {
    item_id: string;
    item_type: "FG" | "RM";
    location_id: string;
    is_warehouse: boolean;
    stock_condition: "GOOD" | "HOLD" | "REJECT" | "RETURN";
    qty: string;
};
type LocationSum = { location_id: string; stock_condition: string; qty: string };

type LegacyKey = { source: "FG" | "RM"; old_id: string; location_id: string; stock_condition: string; qty: string };
type KeyLine = { item_id: string; location_id: string; stock_condition: string; qty: string };

const compareText = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0);

/**
 * The carried balance per item, location, and condition (BR9). A paired RM row lands on its FG item, so its qty adds to the FG row
 * on the same key. The carried row of a key is the latest month up to the cutover month (`carried-stock.ts`). A zero sum is not posted. One set-based query over both legacy stock tables (D09).
 * The ledger refuses stock on an item in Trash, so a key of such an item is not posted (Q40): `inTrash` false reads the keys to post, true reads the keys that are skipped.
 */
async function readOpeningBalances(tx: Tx, month: string, itemMap: readonly ItemMapEntry[], inTrash = false): Promise<OpeningBalance[]> {
    const mapped = itemMap.map((entry) => ({ source: entry.source, old_id: entry.old_id, item_id: entry.item_id }));
    return tx.$queryRaw<OpeningBalance[]>`
        SELECT m.item_id, i.type::text AS item_type, s.location_id,
               EXISTS (SELECT 1 FROM warehouses w WHERE w.id = s.location_id) AS is_warehouse,
               s.stock_condition::text AS stock_condition,
               sum(s.qty)::numeric(30, 2)::text AS qty
        FROM (
            SELECT 'FG' AS source, fg_id AS old_id, location_id, stock_condition, qty::numeric AS qty
            FROM ${carriedFgStock(month)} fg_carried WHERE qty <> 0
            UNION ALL
            SELECT 'RM', rm_id, location_id, stock_condition, qty
            FROM ${carriedRmStock(month)} rm_carried WHERE qty <> 0
        ) s
        JOIN unnest(${mapped.map((entry) => entry.source)}::text[], ${mapped.map((entry) => entry.old_id)}::text[], ${mapped.map((entry) => entry.item_id)}::text[])
            AS m(source, old_id, item_id) ON m.source = s.source AND m.old_id = s.old_id
        JOIN items i ON i.id = m.item_id
        WHERE (i.deleted_at IS NOT NULL) = ${inTrash}
        GROUP BY m.item_id, i.type, s.location_id, s.stock_condition
        HAVING sum(s.qty) <> 0
        ORDER BY m.item_id, s.location_id, s.stock_condition`;
}

/**
 * The nonzero carried balances by legacy id (`inTrash` false: items to post, true: items in Trash), before the item map. The item filter reads the legacy
 * tables, not the items, so this side does not depend on the stage that wrote them. One set-based query (D09).
 */
async function readLegacyKeys(tx: Tx, month: string, inTrash: boolean): Promise<LegacyKey[]> {
    return tx.$queryRaw<LegacyKey[]>`
        SELECT s.source, s.old_id, s.location_id, s.stock_condition, s.qty::text AS qty FROM (
            SELECT 'FG' AS source, s.fg_id::text AS old_id, s.location_id, s.stock_condition::text AS stock_condition, s.qty::numeric AS qty,
                   (fg.deleted_at IS NOT NULL) AS in_trash
            FROM ${carriedFgStock(month)} s JOIN finish_goods fg ON fg.id = s.fg_id
            UNION ALL
            SELECT 'RM', s.rm_id::text, s.location_id, s.stock_condition::text, s.qty, NOT ${rmItemIsLive}
            FROM ${carriedRmStock(month)} s JOIN raw_materials rm ON rm.id = s.rm_id LEFT JOIN finish_goods pfg ON pfg.id = ${pairedFgSql()}
        ) s WHERE s.qty <> 0 AND s.in_trash = ${inTrash}`;
}

/** The legacy keys after the item map: a paired RM adds to its FG item. A key with no map entry gets an `unmapped:` id, so the hash shows it. Zero sums drop out. */
function keyLinesThroughMap(keys: readonly LegacyKey[], itemMap: readonly ItemMapEntry[]): KeyLine[] {
    const itemIdByRef = new Map(itemMap.map((entry) => [`${entry.source}:${entry.old_id}`, entry.item_id] as const));
    const sums = new Map<string, KeyLine>();
    for (const key of keys) {
        const itemId = itemIdByRef.get(`${key.source}:${key.old_id}`) ?? `unmapped:${key.source}:${key.old_id}`;
        const name = `${itemId}|${key.location_id}|${key.stock_condition}`;
        const line = sums.get(name);
        if (line) line.qty = new Prisma.Decimal(line.qty).plus(key.qty).toFixed(2);
        else sums.set(name, { item_id: itemId, location_id: key.location_id, stock_condition: key.stock_condition, qty: new Prisma.Decimal(key.qty).toFixed(2) });
    }
    return [...sums.values()].filter((line) => !new Prisma.Decimal(line.qty).isZero());
}

/** md5 of the `item_id|location|condition|qty` lines in code-unit order: one value that names every key, so a swap of two balances changes it. */
function keyHash(lines: readonly KeyLine[]): string {
    const text = lines.map((line) => `${line.item_id}|${line.location_id}|${line.stock_condition}|${new Prisma.Decimal(line.qty).toFixed(2)}`).sort(compareText).join("\n");
    return createHash("md5").update(text).digest("hex");
}

/**
 * Stage 5 (data.md §2, BR9, flow.md §2 step 4): one IN movement per nonzero carried balance up to the cutover month, through `postItemStockEntries`,
 * the only writer of the item stock tables. The movements take the database time of the run. Lock order of `lib/item-stock-ledger.ts`:
 * every Warehouse by id (FOR SHARE), then the outlets, then the items (FOR UPDATE), once before the first chunk; the locks hold until the commit.
 * The entries carry no idempotency key: BR12 refuses a second run while `items` holds a row, and the advisory lock of `apply.ts` serializes runs.
 * No item opname can freeze a Warehouse here: no item exists before the run, and BR12 refuses an open legacy opname.
 */
export const stockStage: Stage = {
    name: "stock",

    async run({ tx, month, itemMap }) {
        const balances = await readOpeningBalances(tx, month, itemMap);
        if (balances.length === 0) return;

        const warehouseIds = [...new Set(balances.filter((row) => row.is_warehouse).map((row) => row.location_id))].sort(compareText);
        const outletIds = [...new Set(balances.filter((row) => !row.is_warehouse).map((row) => row.location_id))].sort(compareText);
        // One call per Warehouse: the ledger offers no list lock for Warehouses. The count of Warehouses is small.
        for (const warehouseId of warehouseIds) await lockItemStockWarehouse(tx, warehouseId);
        await lockItemStockOutlets(tx, outletIds);
        await lockItemStockItems(tx, balances.map((row) => row.item_id));

        const entries: ItemStockEntry[] = balances.map((row) => ({
            item_id: row.item_id,
            item_type: row.item_type,
            ...(row.is_warehouse ? { warehouse_id: row.location_id } : { outlet_id: row.location_id }),
            stock_condition: row.stock_condition,
            delta: row.qty,
        }));
        const context = { posting_group_id: crypto.randomUUID(), actor: SCRIPT_ACTOR, reason: OPENING_STOCK_REASON };
        // Chunks follow one another on one connection; the next chunk needs the transaction state of the previous one.
        for (const chunk of chunksOf(entries)) await postItemStockEntries(tx, chunk, context);
    },

    async totals({ tx, month, itemMap }) {
        // Rows: the distinct keys after the item map. Quantity: the legacy carried sum per location and condition of the keys to post, so a row that the map drops shows as a mismatch (AB5).
        // The keys of items in Trash are not posted (Q40); `stock_skipped_trash_*` counts them on the legacy side and through the item map, so source = posted + skipped stays visible.
        const keys = await readOpeningBalances(tx, month, itemMap);
        const skippedTarget = await readOpeningBalances(tx, month, itemMap, true);
        const skippedSource = await loadSkippedTrashStock(tx, month);
        const [target] = await tx.$queryRaw<Array<{ rows: number }>>`SELECT count(*)::int AS rows FROM item_stock_balances`;
        const source = await tx.$queryRaw<LocationSum[]>`
            SELECT location_id, stock_condition, sum(qty)::numeric(30, 2)::text AS qty FROM (
                SELECT s.location_id, s.stock_condition::text AS stock_condition, s.qty::numeric AS qty
                FROM ${carriedFgStock(month)} s JOIN finish_goods fg ON fg.id = s.fg_id WHERE fg.deleted_at IS NULL
                UNION ALL
                SELECT s.location_id, s.stock_condition::text, s.qty
                FROM ${carriedRmStock(month)} s JOIN raw_materials rm ON rm.id = s.rm_id LEFT JOIN finish_goods pfg ON pfg.id = ${pairedFgSql()}
                WHERE ${rmItemIsLive}
            ) legacy GROUP BY location_id, stock_condition`;
        const postedBalances = await tx.$queryRaw<KeyLine[]>`
            SELECT item_id::text AS item_id, COALESCE(warehouse_id, outlet_id) AS location_id, stock_condition::text AS stock_condition, qty::numeric(30, 2)::text AS qty
            FROM item_stock_balances WHERE qty <> 0`;
        const landed = await tx.$queryRaw<LocationSum[]>`
            SELECT COALESCE(warehouse_id, outlet_id) AS location_id, stock_condition::text AS stock_condition, sum(qty)::numeric(30, 2)::text AS qty
            FROM item_stock_balances GROUP BY 1, 2`;

        const keyOf = (row: LocationSum) => `${row.location_id}:${row.stock_condition}`;
        const sourceByKey = new Map(source.map((row) => [keyOf(row), row.qty] as const));
        const targetByKey = new Map(landed.map((row) => [keyOf(row), row.qty] as const));
        const names = [...new Set([...sourceByKey.keys(), ...targetByKey.keys()])].sort(compareText);
        const sumOf = (rows: ReadonlyArray<{ qty: string }>) => rows.reduce((total, row) => total.plus(row.qty), new Prisma.Decimal(0)).toFixed(2);
        return [
            { name: "stock_rows", source: asTotal(keys.length), target: asTotal(target!.rows) },
            ...names.map((name): ControlTotal => ({ name: `stock_qty:${name}`, source: sourceByKey.get(name) ?? "0.00", target: targetByKey.get(name) ?? "0.00" })),
            { name: "stock_skipped_trash_rows", source: asTotal(skippedSource.length), target: asTotal(skippedTarget.length) },
            { name: "stock_skipped_trash_qty", source: sumOf(skippedSource), target: sumOf(skippedTarget) },
            // Per key (item, location, condition, qty): the source is the legacy keys through the map, the target is what the items hold. A swap of two balances passes the sums above.
            { name: "stock_key_hash", source: keyHash(keyLinesThroughMap(await readLegacyKeys(tx, month, false), itemMap)), target: keyHash(postedBalances) },
            { name: "stock_skipped_trash_key_hash", source: keyHash(keyLinesThroughMap(await readLegacyKeys(tx, month, true), itemMap)), target: keyHash(skippedTarget) },
        ];
    },
};
