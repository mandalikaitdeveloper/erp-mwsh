import type { Prisma, PrismaClient } from "@prisma/client";

type SupplierCodeDb = Pick<PrismaClient, "supplier"> | Prisma.TransactionClient;

export const buildSupplierCode = async (
    name: string,
    client: SupplierCodeDb,
): Promise<string> => {
    const prefix = name
        .replace(/[^A-Za-z0-9]/g, "")
        .slice(0, 5)
        .padEnd(5, "X")
        .toUpperCase();
    const existing = await client.supplier.findMany({
        where: { code: { startsWith: `SUP-${prefix}-` } },
        select: { code: true },
    });
    const maxSeq = existing.reduce((max, supplier) => {
        const seq = parseInt(supplier.code.slice(-4), 10);
        return Number.isNaN(seq) ? max : Math.max(max, seq);
    }, 0);
    return `SUP-${prefix}-${String(maxSeq + 1).padStart(4, "0")}`;
};
