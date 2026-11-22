import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { serverPeriod } from "../internal/transfer.shared.js";

// Month carry of the system Warehouse "Dalam Perjalanan" (BR27, AC37, ADR 0009, flow.md → Jobs).
// Every stock read uses the rows of its exact month, and the ledger opens a month only at a posting.
// Without this carry the stock in transit would read 0 from the first day of a month until the next posting.

export const CARRY_CHUNK_SIZE = 500;
const TX_OPTIONS = { maxWait: 10_000, timeout: 60_000 } as const;

type Pass = {
    // Identifier whitelist: the pass selects constant table and column names, never caller input (D04).
    stock: Prisma.Sql; column: Prisma.Sql; parent: Prisma.Sql;
};
const PASSES = {
    rm: { stock: Prisma.raw("rm_stocks"), column: Prisma.raw("rm_id"), parent: Prisma.raw("raw_materials") },
    fg: { stock: Prisma.raw("fg_stocks"), column: Prisma.raw("fg_id"), parent: Prisma.raw("finish_goods") },
} as const satisfies Record<"rm" | "fg", Pass>;

/**
 * The next page of item ids that still need a row: a (item, condition) whose latest balance before this month is above 0
 * and that has no row yet for this month. This keeps the daily run from locking items it cannot change (B3-F2, S22);
 * the authoritative check stays inside carryChunk, under the parent lock.
 */
async function nextItemIds(pass: Pass, transitId: string, month: Date, after: string | null, limit: number): Promise<string[]> {
    const rows = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT DISTINCT latest.item_id AS id FROM (
            SELECT DISTINCT ON (${pass.column}, stock_condition) ${pass.column} AS item_id, stock_condition, qty
            FROM ${pass.stock}
            WHERE location_id = ${transitId} AND period_month < ${month}::date
            ORDER BY ${pass.column}, stock_condition, period_month DESC
        ) AS latest
        WHERE latest.qty > 0
          AND (${after}::text IS NULL OR latest.item_id > ${after})
          AND NOT EXISTS (
              SELECT 1 FROM ${pass.stock} AS current
              WHERE current.${pass.column} = latest.item_id AND current.location_id = ${transitId}
                AND current.stock_condition = latest.stock_condition AND current.period_month = ${month}::date
          )
        ORDER BY id ASC LIMIT ${limit}
    `;
    return rows.map((row) => row.id);
}

/**
 * One transaction per chunk. The item parent rows are locked FOR UPDATE in sorted id order first: that is the
 * lock of postStockEntries (level 3), so a posting and the carry never both write the month row of one item,
 * and the carry never reads a balance that a posting in flight changes. One insert per chunk with
 * ON CONFLICT DO NOTHING keeps the run idempotent (D09, J03). No stock movement is written.
 */
async function carryChunk(pass: Pass, transitId: string, month: Date, ids: readonly string[]): Promise<number> {
    return prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM ${pass.parent} WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
        return tx.$executeRaw`
            INSERT INTO ${pass.stock} (${pass.column}, location_id, stock_condition, period_month, qty, qty_before, updated_by, updated_at)
            SELECT latest.item_id, latest.location_id, latest.stock_condition, ${month}::date, latest.qty, latest.qty,
                   'SYSTEM_CARRY', NOW() AT TIME ZONE 'UTC'
            FROM (
                SELECT DISTINCT ON (${pass.column}, stock_condition)
                       ${pass.column} AS item_id, location_id, stock_condition, qty
                FROM ${pass.stock}
                WHERE location_id = ${transitId} AND ${pass.column} IN (${Prisma.join(ids)}) AND period_month < ${month}::date
                ORDER BY ${pass.column}, stock_condition, period_month DESC
            ) AS latest
            WHERE latest.qty > 0
            ON CONFLICT (${pass.column}, location_id, stock_condition, period_month) DO NOTHING
        `;
    }, TX_OPTIONS);
}

async function runPass(pass: Pass, transitId: string, month: Date, chunkSize: number, afterChunk?: () => Promise<void>): Promise<number> {
    let written = 0;
    let after: string | null = null;
    for (;;) {
        const ids = await nextItemIds(pass, transitId, month, after, chunkSize);
        if (ids.length === 0) return written;
        written += await carryChunk(pass, transitId, month, ids);
        // The caller renews its lock here (N10); a throw stops the run before the next chunk. The service imports no Redis (A02).
        await afterChunk?.();
        after = ids[ids.length - 1] ?? null;
        if (ids.length < chunkSize) return written;
    }
}

/**
 * Writes the balance row of the current Jakarta month for each item with an open balance at the system
 * Warehouse. Two passes (RM, FG) in chunks of at most 500 items. A balance of 0 gets no row; a month that
 * already has a row is left as it is. `afterChunk` runs after each committed chunk. Returns the rows written per pass.
 */
export async function runMonthCarry(options: { now?: Date; chunkSize?: number; afterChunk?: () => Promise<void> } = {}): Promise<{ rm: number; fg: number }> {
    const chunkSize = Math.min(Math.max(1, options.chunkSize ?? CARRY_CHUNK_SIZE), CARRY_CHUNK_SIZE);
    const { period } = serverPeriod(options.now);
    const transit = await prisma.warehouse.findFirst({ where: { stock_role: "IN_TRANSIT" }, select: { id: true } });
    if (!transit) return { rm: 0, fg: 0 };
    const rm = await runPass(PASSES.rm, transit.id, period, chunkSize, options.afterChunk);
    const fg = await runPass(PASSES.fg, transit.id, period, chunkSize, options.afterChunk);
    return { rm, fg };
}
