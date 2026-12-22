import type { Prisma } from "@prisma/client";

/**
 * One control total (BR13): a count or a quantity sum, read from the legacy source and from the target.
 * Values are strings so a decimal sum keeps its scale and compares exactly.
 */
export type ControlTotal = { name: string; source: string; target: string };

/**
 * md5 of the sorted lines of one subquery (N2: as `stock_key_hash`, sorted tuples as text, md5). `lines` is a set-based subquery with one text
 * column `line`; the sort is by code unit (`COLLATE "C"`), so both sides of a total sort the same way. An empty set hashes the empty text.
 */
export async function hashLines(db: Pick<Prisma.TransactionClient, "$queryRaw">, lines: Prisma.Sql): Promise<string> {
    const [row] = await db.$queryRaw<Array<{ hash: string }>>`
        SELECT md5(COALESCE(string_agg(t.line, E'\n' ORDER BY t.line COLLATE "C"), '')) AS hash FROM (${lines}) t`;
    return row!.hash;
}

/** The totals whose source and target differ. A non-empty list rolls the transaction back (AB5). */
export function findMismatches(totals: readonly ControlTotal[]): ControlTotal[] {
    return totals.filter((total) => total.source !== total.target);
}

export class ControlTotalMismatch extends Error {
    constructor(readonly mismatches: readonly ControlTotal[]) {
        super(`Total kontrol tidak sama: ${mismatches.map((total) => total.name).join(", ")}`);
        this.name = "ControlTotalMismatch";
    }
}

/** One line per total for the printed report. */
export function formatTotals(totals: readonly ControlTotal[]): string[] {
    return [
        "Total kontrol (sumber = target):",
        ...totals.map((total) => `  ${total.source === total.target ? "OK  " : "BEDA"} ${total.name}: sumber ${total.source}, target ${total.target}`),
    ];
}
