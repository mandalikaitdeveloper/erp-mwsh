export interface YearMonth {
    year: number;
    month: number;
}

/** The months of every member, each once, oldest first. The columns of a member-by-month table. */
export function mergeMonths<Month extends YearMonth>(lists: ReadonlyArray<ReadonlyArray<Month>>): YearMonth[] {
    const byKey = new Map<number, YearMonth>();
    for (const list of lists) {
        for (const { year, month } of list) byKey.set(year * 12 + month, { year, month });
    }
    return [...byKey.entries()].sort(([a], [b]) => a - b).map(([, value]) => value);
}
