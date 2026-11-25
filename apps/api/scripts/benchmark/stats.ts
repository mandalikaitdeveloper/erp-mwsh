/** Latency statistics of the large-data benchmark (BR11). Percentiles use the nearest-rank method. */

/** Nearest-rank percentile of an ascending sample: the value at rank `ceil(p / 100 × n)`. */
export function nearestRank(sortedAscending: readonly number[], percentile: number): number {
    if (sortedAscending.length === 0) return 0;
    const rank = Math.max(1, Math.ceil((percentile / 100) * sortedAscending.length));
    return sortedAscending[Math.min(rank, sortedAscending.length) - 1] ?? 0;
}

export type LatencySummary = {
    count: number;
    min: number;
    max: number;
    mean: number;
    p50: number;
    p95: number;
    p99: number;
};

/** Sorts a copy of the sample; the caller's array stays unchanged. */
export function summarizeLatencies(values: readonly number[]): LatencySummary {
    if (values.length === 0) return { count: 0, min: 0, max: 0, mean: 0, p50: 0, p95: 0, p99: 0 };
    const sorted = [...values].sort((a, b) => a - b);
    const sum = sorted.reduce((total, value) => total + value, 0);
    return {
        count: sorted.length,
        min: sorted[0] ?? 0,
        max: sorted[sorted.length - 1] ?? 0,
        mean: sum / sorted.length,
        p50: nearestRank(sorted, 50),
        p95: nearestRank(sorted, 95),
        p99: nearestRank(sorted, 99),
    };
}
