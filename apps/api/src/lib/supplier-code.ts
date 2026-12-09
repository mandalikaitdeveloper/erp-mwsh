import type { Prisma, PrismaClient } from "@prisma/client";

type SupplierCodeDb = Pick<PrismaClient, "supplier"> | Prisma.TransactionClient;

const supplierCodePrefix = (name: string): string =>
    name
        .replace(/[^A-Za-z0-9]/g, "")
        .slice(0, 5)
        .padEnd(5, "X")
        .toUpperCase();

const nextSequence = (codes: ReadonlyArray<{ code: string }>): number =>
    codes.reduce((max, supplier) => {
        const seq = parseInt(supplier.code.slice(-4), 10);
        return Number.isNaN(seq) ? max : Math.max(max, seq);
    }, 0);

export const buildSupplierCode = async (
    name: string,
    client: SupplierCodeDb,
): Promise<string> => {
    const prefix = supplierCodePrefix(name);
    const existing = await client.supplier.findMany({
        where: { code: { startsWith: `SUP-${prefix}-` } },
        select: { code: true },
    });
    return `SUP-${prefix}-${String(nextSequence(existing) + 1).padStart(4, "0")}`;
};

/**
 * Gives a code `SUP-<PREFIX>-<seq>` to each row without one. The rows of one prefix continue after the highest
 * sequence that exists. One read for all prefixes, never one per prefix (D09).
 */
export const assignSupplierCodes = async (
    rows: ReadonlyArray<{ name: string; code?: string | null }>,
    client: SupplierCodeDb,
): Promise<void> => {
    const prefixGroups = new Map<string, Array<{ name: string; code?: string | null }>>();
    for (const row of rows.filter((entry) => !entry.code)) {
        const prefix = supplierCodePrefix(row.name);
        if (!prefixGroups.has(prefix)) prefixGroups.set(prefix, []);
        prefixGroups.get(prefix)!.push(row);
    }
    if (prefixGroups.size === 0) return;
    const existing = await client.supplier.findMany({
        where: { OR: [...prefixGroups.keys()].map((prefix) => ({ code: { startsWith: `SUP-${prefix}-` } })) },
        select: { code: true },
    });
    for (const [prefix, group] of prefixGroups) {
        let seq = nextSequence(existing.filter((supplier) => supplier.code.startsWith(`SUP-${prefix}-`)));
        for (const row of group) {
            seq += 1;
            row.code = `SUP-${prefix}-${String(seq).padStart(4, "0")}`;
        }
    }
};
