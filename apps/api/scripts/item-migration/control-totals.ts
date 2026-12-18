/**
 * One control total (BR13): a count or a quantity sum, read from the legacy source and from the target.
 * Values are strings so a decimal sum keeps its scale and compares exactly.
 */
export type ControlTotal = { name: string; source: string; target: string };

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
