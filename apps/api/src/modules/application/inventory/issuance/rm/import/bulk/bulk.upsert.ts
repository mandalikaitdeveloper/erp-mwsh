import { Prisma } from "@prisma/client";
import prisma from "../../../../../../../config/prisma.js";
import { assertRmIssuanceEnabled } from "../../../internal/rm-issuance-mode.shared.js";

const IMPORT_CHUNK_SIZE = 500;
const TRANSACTION_MAX_WAIT_MS = 10_000;
// One transaction holds every chunk of one import: at most 5,000 rows, which is 10 chunks.
const TRANSACTION_TIMEOUT_MS = 120_000;

export type BulkRMIssuanceRow = {
    rm_id: string;
    channel_id: number;
    year: number;
    month: number;
    qty: number;
};

export type RMIssuanceBulkResult = {
    applied: number;
    skipped: number;
    warnings: string[];
};

export const chunkArray = <T>(rows: T[], size: number): T[][] => {
    const chunks: T[][] = [];
    for (let index = 0; index < rows.length; index += size) chunks.push(rows.slice(index, index + size));
    return chunks;
};

// All rows or none: the mode lock comes first, and a rejection rolls back every chunk (BR3, AB3).
export const applyRMIssuanceImport = async (
    rows: BulkRMIssuanceRow[],
    actorEmail: string,
): Promise<RMIssuanceBulkResult> => {
    return prisma.$transaction(async (tx) => {
        await assertRmIssuanceEnabled(tx);
        if (rows.length === 0) return { applied: 0, skipped: 0, warnings: [] };

        let applied = 0;
        let skipped = 0;
        const warnings: string[] = [];
        let noOpZeros = 0;
        for (const chunk of chunkArray(rows, IMPORT_CHUNK_SIZE)) {
            const existing = await tx.rMIssuance.findMany({
                where: {
                    OR: chunk.map((row) => ({
                        rm_id: row.rm_id,
                        channel_id: row.channel_id,
                        year: row.year,
                        month: row.month,
                    })),
                },
                select: { rm_id: true, channel_id: true, year: true, month: true, qty: true, locked_at: true },
            });
            const existingByKey = new Map(existing.map((row) => [`${row.rm_id}:${row.channel_id}:${row.year}:${row.month}`, row]));
            const writable = chunk.filter((row) => {
                const current = existingByKey.get(`${row.rm_id}:${row.channel_id}:${row.year}:${row.month}`);
                if (current?.locked_at) {
                    skipped++;
                    warnings.push(`RM ${row.rm_id} periode ${row.month}/${row.year} dilewati karena terkunci`);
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
                ${row.rm_id}, ${row.channel_id}, ${row.year}, ${row.month}, ${row.qty},
                ${actorEmail}, ${actorEmail}, NOW() AT TIME ZONE 'UTC', NOW() AT TIME ZONE 'UTC'
            )`));
            const affected = await tx.$executeRaw`
                INSERT INTO rm_issuances
                    (rm_id, channel_id, year, month, qty, created_by, updated_by, created_at, updated_at)
                VALUES ${values}
                ON CONFLICT (rm_id, channel_id, year, month)
                DO UPDATE SET
                    qty = EXCLUDED.qty,
                    updated_by = EXCLUDED.updated_by,
                    updated_at = NOW() AT TIME ZONE 'UTC'
                WHERE rm_issuances.locked_at IS NULL
            `;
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
    }, { maxWait: TRANSACTION_MAX_WAIT_MS, timeout: TRANSACTION_TIMEOUT_MS });
};
