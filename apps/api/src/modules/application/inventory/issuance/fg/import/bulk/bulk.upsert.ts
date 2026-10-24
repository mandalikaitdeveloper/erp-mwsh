import { Prisma } from "@prisma/client";
import prisma from "../../../../../../../config/prisma.js";

const IMPORT_CHUNK_SIZE = 500;
const TRANSACTION_MAX_WAIT_MS = 10_000;
const TRANSACTION_TIMEOUT_MS = 60_000;

export type BulkFGIssuanceRow = {
    fg_id: string;
    channel_id: number;
    year: number;
    month: number;
    qty: number;
};

export type FGIssuanceBulkResult = {
    applied: number;
    skipped: number;
    warnings: string[];
};

export const chunkArray = <T>(rows: T[], size: number): T[][] => {
    const chunks: T[][] = [];
    for (let index = 0; index < rows.length; index += size) chunks.push(rows.slice(index, index + size));
    return chunks;
};

export const applyFGIssuanceImport = async (
    rows: BulkFGIssuanceRow[],
    actorEmail: string,
): Promise<FGIssuanceBulkResult> => {
    if (rows.length === 0) return { applied: 0, skipped: 0, warnings: [] };

    let applied = 0;
    let skipped = 0;
    const warnings: string[] = [];
    let noOpZeros = 0;
    for (const chunk of chunkArray(rows, IMPORT_CHUNK_SIZE)) {
        const existing = await prisma.fGIssuance.findMany({
            where: {
                OR: chunk.map((row) => ({
                    fg_id: row.fg_id,
                    channel_id: row.channel_id,
                    year: row.year,
                    month: row.month,
                })),
            },
            select: { fg_id: true, channel_id: true, year: true, month: true, qty: true, locked_at: true },
        });
        const existingByKey = new Map(existing.map((row) => [`${row.fg_id}:${row.channel_id}:${row.year}:${row.month}`, row]));
        const writable = chunk.filter((row) => {
            const current = existingByKey.get(`${row.fg_id}:${row.channel_id}:${row.year}:${row.month}`);
            if (current?.locked_at) {
                skipped++;
                warnings.push(`FG ${row.fg_id} periode ${row.month}/${row.year} dilewati karena terkunci`);
                return false;
            }
            // QTY 0 only matters when it overwrites a non-zero issuance; otherwise skip the write.
            if (row.qty === 0 && (!current || Number(current.qty) === 0)) {
                noOpZeros++;
                return false;
            }
            return true;
        });
        if (writable.length === 0) continue;

        const values = Prisma.join(writable.map((row) => Prisma.sql`(
            ${row.fg_id}, ${row.channel_id}, ${row.year}, ${row.month}, ${row.qty},
            ${actorEmail}, ${actorEmail}, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
        )`));
        const affected = await prisma.$transaction(async (tx) => {
            return tx.$executeRaw`
                INSERT INTO fg_issuances
                    (fg_id, channel_id, year, month, qty, created_by, updated_by, created_at, updated_at)
                VALUES ${values}
                ON CONFLICT (fg_id, channel_id, year, month)
                DO UPDATE SET
                    qty = EXCLUDED.qty,
                    updated_by = EXCLUDED.updated_by,
                    updated_at = NOW() AT TIME ZONE 'UTC'
                WHERE fg_issuances.locked_at IS NULL
            `;
        }, { maxWait: TRANSACTION_MAX_WAIT_MS, timeout: TRANSACTION_TIMEOUT_MS });
        applied += affected;
        const racedLocks = writable.length - affected;
        if (racedLocks > 0) {
            skipped += racedLocks;
            warnings.push(`${racedLocks} baris dilewati karena terkunci saat import diproses`);
        }
    }
    if (noOpZeros > 0) {
        skipped += noOpZeros;
        warnings.push(`${noOpZeros} baris QTY 0 dilewati karena tidak mengubah data`);
    }
    return { applied, skipped, warnings };
};
