import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { type ItemMenuSource } from "../../shared/item-resolve.shared.js";
import { lockMenuItems } from "./issuance-item.shared.js";

/*
 * One bulk writer for both issuance imports (plan T8; import-pipeline "bulk/bulk.upsert.ts"): one
 * INSERT ... ON CONFLICT per chunk of 500 rows into item_issuances. Each chunk runs in one transaction that
 * first locks every item of the chunk in one sorted statement (IM4, D14, N3), then checks the roles of the
 * locked rows. A row whose item lost the menu role or went to Trash since the preview, an RM item that is
 * no longer `is_others`, or a fractional quantity for an item with the FG role (IM9, AB8) is skipped
 * with a warning; the other rows save.
 */

const IMPORT_CHUNK_SIZE = 500;
const TRANSACTION_MAX_WAIT_MS = 10_000;
const TRANSACTION_TIMEOUT_MS = 60_000;

export type BulkIssuanceRow = {
    item_id: string;
    sku: string;
    channel_id: number;
    year: number;
    month: number;
    qty: number;
};

export type IssuanceBulkResult = {
    applied: number;
    skipped: number;
    warnings: string[];
};

export const chunkArray = <T>(rows: T[], size: number): T[][] => {
    const chunks: T[][] = [];
    for (let index = 0; index < rows.length; index += size) chunks.push(rows.slice(index, index + size));
    return chunks;
};

const keyOf = (row: Pick<BulkIssuanceRow, "item_id" | "channel_id" | "year" | "month">) => `${row.item_id}:${row.channel_id}:${row.year}:${row.month}`;

export const applyIssuanceImport = async (
    rows: BulkIssuanceRow[],
    actorEmail: string,
    source: ItemMenuSource,
): Promise<IssuanceBulkResult> => {
    if (rows.length === 0) return { applied: 0, skipped: 0, warnings: [] };

    let applied = 0;
    let skipped = 0;
    const warnings: string[] = [];
    let noOpZeros = 0;
    for (const chunk of chunkArray(rows, IMPORT_CHUNK_SIZE)) {
        const chunkResult = await prisma.$transaction(async (tx) => {
            const items = await lockMenuItems(tx, chunk.map((row) => row.item_id), source);
            const local = { skipped: 0, noOpZeros: 0, applied: 0, racedLocks: 0, warnings: [] as string[] };
            const eligible = chunk.filter((row) => {
                const item = items.get(row.item_id);
                if (!item || (source === "RM" && !item.is_others)) {
                    local.skipped++;
                    local.warnings.push(`SKU ${row.sku} dilewati karena barang hilang atau tidak eligible setelah preview`);
                    return false;
                }
                if (item.fg_role && !Number.isInteger(row.qty)) {
                    local.skipped++;
                    local.warnings.push(`SKU ${row.sku} dilewati karena barang berperan FG hanya menerima bilangan bulat`);
                    return false;
                }
                return true;
            });
            if (eligible.length === 0) return local;

            const existing = await tx.itemIssuance.findMany({
                where: { OR: eligible.map((row) => ({ item_id: row.item_id, channel_id: row.channel_id, year: row.year, month: row.month })) },
                select: { item_id: true, channel_id: true, year: true, month: true, qty: true, locked_at: true },
            });
            const existingByKey = new Map(existing.map((row) => [keyOf(row), row]));
            const writable = eligible.filter((row) => {
                const current = existingByKey.get(keyOf(row));
                if (current?.locked_at) {
                    local.skipped++;
                    local.warnings.push(`SKU ${row.sku} periode ${row.month}/${row.year} dilewati karena terkunci`);
                    return false;
                }
                // QTY 0 only matters when it overwrites a non-zero issuance; otherwise skip the write.
                if (row.qty === 0 && (!current || Number(current.qty) === 0)) {
                    local.noOpZeros++;
                    return false;
                }
                return true;
            });
            if (writable.length === 0) return local;

            const values = Prisma.join(writable.map((row) => Prisma.sql`(
                ${row.item_id}, ${row.channel_id}, ${row.year}, ${row.month}, ${row.qty},
                ${actorEmail}, ${actorEmail}, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
            )`));
            local.applied = await tx.$executeRaw`
                INSERT INTO item_issuances
                    (item_id, channel_id, year, month, qty, created_by, updated_by, created_at, updated_at)
                VALUES ${values}
                ON CONFLICT (item_id, channel_id, year, month)
                DO UPDATE SET
                    qty = EXCLUDED.qty,
                    updated_by = EXCLUDED.updated_by,
                    updated_at = NOW() AT TIME ZONE 'UTC'
                WHERE item_issuances.locked_at IS NULL
            `;
            local.racedLocks = writable.length - local.applied;
            return local;
        }, { maxWait: TRANSACTION_MAX_WAIT_MS, timeout: TRANSACTION_TIMEOUT_MS });
        applied += chunkResult.applied;
        skipped += chunkResult.skipped + chunkResult.racedLocks;
        noOpZeros += chunkResult.noOpZeros;
        warnings.push(...chunkResult.warnings);
        if (chunkResult.racedLocks > 0) warnings.push(`${chunkResult.racedLocks} baris dilewati karena terkunci saat import diproses`);
    }
    if (noOpZeros > 0) {
        skipped += noOpZeros;
        warnings.push(`${noOpZeros} baris QTY 0 dilewati karena tidak mengubah data`);
    }
    return { applied, skipped, warnings };
};
