import type { SupplierCurrencyDTO } from "@erp/shared";
import { formatCurrencyAmount, formatUnitPrice } from "@/lib/utils";
import type { ResponseExchangeRateDTO } from "@erp/shared/master/exchange-rate/exchange-rate.schema";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";

/** "live-unlocked" = APPROVED row with no usable snapshot (fallback to the live rate, labelled "belum terkunci"). */
export type CandidateRateSource = "locked" | "live" | "live-unlocked";
/** `stale` is set only for live snapshots flagged stale by the master; a locked snapshot is fixed by design. */
export type CandidateRowRate = { rate: number; source: CandidateRateSource; fetched_at: Date; stale?: true };
export type CandidateRateUsed = CandidateRowRate & { currency: SupplierCurrencyDTO };
export type CandidateRateInput = Pick<ResponsePurchaseRmCandidateBucketDTO, "currency" | "work_order_status" | "locked_rate">;

export type CandidateTotalsSummary = {
    /** One bucket per currency, IDR first, then in order of first appearance. */
    byCurrency: Array<{ currency: SupplierCurrencyDTO; amount: number }>;
    /** Sum in IDR (each row with its own rate); null when any foreign row has no usable rate. */
    idrTotal: number | null;
    missingRates: SupplierCurrencyDTO[];
    hasForeign: boolean;
    /** Every (currency, source, date) actually used, in first-use order. */
    rateSources: CandidateRateUsed[];
    /** True when at least one foreign row cannot use a locked snapshot, i.e. the live snapshot matters. */
    needsLiveRate: boolean;
};

/**
 * Amount with its currency code for non-IDR values. CNY and JPY share the `¥`
 * symbol in `formatCurrencyAmount`, so the symbol alone cannot identify them.
 */
export const formatCandidateAmount = (amount: number, currency: SupplierCurrencyDTO): string =>
    currency === "IDR" ? formatCurrencyAmount(amount, currency) : `${formatCurrencyAmount(amount, currency)} ${currency}`;

/**
 * Unit price keeps up to 4 decimals: tiny per-ML/per-gram prices (Rp0,09)
 * would otherwise round to "Rp0" while the line estimate is non-zero.
 */
export const formatCandidateUnitPrice = (amount: number, currency: SupplierCurrencyDTO): string =>
    currency === "IDR" ? formatUnitPrice(amount, currency) : `${formatUnitPrice(amount, currency)} ${currency}`;

/** Estimated line value: Work Order quantity × preferred supplier unit price (original currency). */
export const candidateLineTotal = (row: ResponsePurchaseRmCandidateBucketDTO): number =>
    row.work_order_quantity * row.unit_price;

/** Positive-finite IDR rate for a foreign currency from the snapshot; null for IDR or when unusable. */
export const resolveRate = (snapshot: ResponseExchangeRateDTO | undefined, currency: SupplierCurrencyDTO): number | null => {
    if (snapshot == null || currency === "IDR") return null;
    const rate = snapshot.rates[currency];
    return rate != null && Number.isFinite(rate) && rate > 0 ? rate : null;
};

const lockedRateFor = (row: CandidateRateInput): { rate: number; fetched_at: Date } | null => {
    if (row.currency === "IDR" || row.work_order_status !== "APPROVED" || !row.locked_rate) return null;
    const rate = row.locked_rate.rates[row.currency];
    return Number.isFinite(rate) && rate > 0 ? { rate, fetched_at: row.locked_rate.fetched_at } : null;
};

/**
 * Rate for one row: the snapshot locked at approval wins; DRAFT rows and
 * pre-lock APPROVED rows fall back to the live snapshot. IDR rows need none.
 */
export function rateForRow(row: CandidateRateInput, liveSnapshot: ResponseExchangeRateDTO | undefined): CandidateRowRate | null {
    if (row.currency === "IDR") return null;
    const locked = lockedRateFor(row);
    if (locked) return { rate: locked.rate, source: "locked", fetched_at: locked.fetched_at };
    const live = resolveRate(liveSnapshot, row.currency);
    if (live === null || !liveSnapshot) return null;
    return {
        rate: live,
        source: row.work_order_status === "APPROVED" ? "live-unlocked" : "live",
        fetched_at: liveSnapshot.fetched_at,
        ...(liveSnapshot.stale ? { stale: true as const } : {}),
    };
}

/** True when any foreign row cannot use a locked snapshot, i.e. the live rate query is needed (list, card print button, dialog). */
export const candidatesNeedLiveRate = (rows: CandidateRateInput[]): boolean =>
    rows.some((row) => row.currency !== "IDR" && lockedRateFor(row) === null);

/**
 * Lock status of a foreign row, independent of whether a rate number is available:
 * "kurs terkunci <tanggal>" (APPROVED + valid lock), "belum terkunci" (APPROVED without lock), null (DRAFT or IDR).
 */
export const lockStatusLabel = (row: CandidateRateInput): string | null => {
    if (row.currency === "IDR" || row.work_order_status !== "APPROVED") return null;
    const locked = lockedRateFor(row);
    return locked ? `kurs terkunci ${locked.fetched_at.toLocaleDateString("id-ID")}` : "belum terkunci";
};

/** Audit #7: a locked or live rate only estimates; the PO takes the master rate when the PO is approved. */
export const CANDIDATE_RATE_ESTIMATE_NOTE = "Estimasi saja; PO memakai kurs kesepakatan yang diisi saat Tambah ke PO.";

/** "kurs terkunci 9/10/2026", "kurs live 11/10/2026" or "kurs live (belum terkunci) 11/10/2026" for UI and print labels. */
export const formatRateSourceLabel = (rate: CandidateRowRate): string => {
    const label = rate.source === "locked" ? "kurs terkunci" : rate.source === "live-unlocked" ? "kurs live (belum terkunci)" : "kurs live";
    return `${label} ${rate.fetched_at.toLocaleDateString("id-ID")}${rate.stale ? " (stale)" : ""}`;
};

export function summarizeCandidateTotals(
    rows: ResponsePurchaseRmCandidateBucketDTO[],
    liveSnapshot: ResponseExchangeRateDTO | undefined,
): CandidateTotalsSummary {
    const amounts = new Map<SupplierCurrencyDTO, number>();
    const missing = new Set<SupplierCurrencyDTO>();
    const sources: CandidateRateUsed[] = [];
    let idrTotal = 0;

    for (const row of rows) {
        const lineTotal = candidateLineTotal(row);
        amounts.set(row.currency, (amounts.get(row.currency) ?? 0) + lineTotal);
        if (row.currency === "IDR") { idrTotal += lineTotal; continue; }
        const rowRate = rateForRow(row, liveSnapshot);
        if (rowRate === null) { missing.add(row.currency); continue; }
        idrTotal += lineTotal * rowRate.rate;
        if (!sources.some((s) => s.currency === row.currency && s.source === rowRate.source && s.fetched_at.getTime() === rowRate.fetched_at.getTime())) {
            sources.push({ currency: row.currency, ...rowRate });
        }
    }

    const byCurrency = [...amounts.entries()]
        .map(([currency, amount]) => ({ currency, amount }))
        .sort((a, b) => (a.currency === "IDR" ? -1 : b.currency === "IDR" ? 1 : 0));
    const missingRates = [...missing];
    return {
        byCurrency,
        idrTotal: missingRates.length > 0 ? null : idrTotal,
        missingRates,
        hasForeign: byCurrency.some((bucket) => bucket.currency !== "IDR"),
        rateSources: sources,
        needsLiveRate: candidatesNeedLiveRate(rows),
    };
}
