import { Prisma } from "@prisma/client";
import { ITEM_KEY_TABLES } from "./item-key-tables.js";
import { carriedFgStock, carriedRmStock, rmItemIsLive } from "./carried-stock.js";
import { rmLabelSql } from "./item-label.js";
import { pairedFgSql } from "./pair-sql.js";

type Db = Pick<Prisma.TransactionClient, "$queryRaw">;

export type PreconditionKind = "ITEM_TABLE_NOT_EMPTY" | "TRANSFER_OPEN" | "OPNAME_OPEN" |"NEGATIVE_BALANCE" | "LOCK_TIMEOUT";
export type Refusal = { kind: PreconditionKind; message: string };

/** Item-world tables that must hold no row before the script runs (data.md §4). */
export const ITEM_WORLD_TABLES = [
    "items", "item_stock_movements", "item_issuances", "production_recipes", "item_suppliers",
    // S12f: the history stages fill these; a second run is refused by them too (AB1).
    "item_stock_history_movements", "item_stock_history_snapshots", "item_stock_condition_documents",
] as const;

/**
 * The month the script reads from `fg_stocks` and `rm_stocks`: the month of the database time in Asia/Jakarta
 * (data.md, ASSUMPTION A2), as `YYYY-MM-01`.
 */
export async function readCutoverMonth(db: Db): Promise<string> {
    const [row] = await db.$queryRaw<Array<{ month: string }>>`
        SELECT (date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta'))::date::text AS month`;
    return row!.month;
}

/**
 * BR12: every refusal of data.md §4, in one list. Read-only; run it inside the transaction of the run (D14).
 * It stops nothing itself: the caller exits with code 1 when the list is not empty.
 */
export async function checkPreconditions(db: Db): Promise<Refusal[]> {
    const month = await readCutoverMonth(db);
    return [
        ...(await checkItemTables(db)),
        ...(await checkLegacyTransfers(db)),
        ...(await checkLegacyOpnames(db)),
        ...(await checkNegativeBalances(db, month)),
    ];
}

async function checkItemTables(db: Db): Promise<Refusal[]> {
    // Table names come from the two constant lists above, never from input: `Prisma.raw` is safe here.
    const probes = [
        ...ITEM_WORLD_TABLES.map((table) => ({ table, filter: "" })),
        ...ITEM_KEY_TABLES.map((table) => ({ table, filter: ' WHERE "item_id" IS NOT NULL' })),
    ];
    const queries = probes.map(({ table, filter }) =>
        Prisma.sql`SELECT ${table}::text AS table_name WHERE EXISTS (SELECT 1 FROM ${Prisma.raw(`"${table}"`)}${Prisma.raw(filter)})`);
    const rows = await db.$queryRaw<Array<{ table_name: string }>>(Prisma.sql`${Prisma.join(queries, " UNION ALL ")}`);
    const filled = new Set(rows.map((row) => row.table_name));
    return probes
        .filter(({ table }) => filled.has(table))
        .map(({ table }): Refusal => ({ kind: "ITEM_TABLE_NOT_EMPTY", message: `Tabel item sudah berisi: ${table}` }));
}

export async function checkLegacyTransfers(db: Db): Promise<Refusal[]> {
    const rows = await db.$queryRaw<Array<{ document_number: string }>>`
        SELECT document_number FROM stock_transfers
        WHERE stock_domain = 'LEGACY' AND status NOT IN ('COMPLETED', 'CANCELLED')
        ORDER BY document_number`;
    return rows.map((row): Refusal => ({ kind: "TRANSFER_OPEN", message: `Transfer lama masih terbuka: ${row.document_number}` }));
}

export async function checkLegacyOpnames(db: Db): Promise<Refusal[]> {
    const rows = await db.$queryRaw<Array<{ document_number: string }>>`
        SELECT document_number FROM stock_opnames
        WHERE stock_domain = 'LEGACY' AND status NOT IN ('POSTED', 'CANCELLED')
        ORDER BY document_number`;
    return rows.map((row): Refusal => ({ kind: "OPNAME_OPEN", message: `Opname lama masih terbuka: ${row.document_number}` }));
}

/** BR9: a negative carried balance (the latest row up to the cutover month, Q38). A balance of an item in Trash is skipped, not refused (Q40). Set-based: one query over both stock tables. */
export async function checkNegativeBalances(db: Db, month: string): Promise<Refusal[]> {
    const rows = await db.$queryRaw<Array<{ sku: string; location_id: string; stock_condition: string }>>`
        SELECT ${rmLabelSql({ paired: true })} AS sku, s.location_id, s.stock_condition::text AS stock_condition
        FROM ${carriedRmStock(month)} s
        JOIN raw_materials rm ON rm.id = s.rm_id
        LEFT JOIN finish_goods pfg ON pfg.id = ${pairedFgSql()}
        WHERE s.qty < 0 AND ${rmItemIsLive}
        UNION ALL
        SELECT fg.code, s.location_id, s.stock_condition::text
        FROM ${carriedFgStock(month)} s
        JOIN finish_goods fg ON fg.id = s.fg_id
        WHERE s.qty < 0 AND fg.deleted_at IS NULL
        ORDER BY 1, 2, 3`;
    return rows.map((row): Refusal => ({ kind: "NEGATIVE_BALANCE", message: `Saldo negatif: ${row.sku} ${row.location_id} ${row.stock_condition}` }));
}
