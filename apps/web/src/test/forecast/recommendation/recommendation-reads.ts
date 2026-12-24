import { expect, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { QueryObserver, type QueryClient } from "@tanstack/react-query";
import {
    ResponseRecommendationDraftPoListSchema,
    ResponseRecommendationHistoryListSchema,
    ResponseRecommendationUnitSchema,
    ResponseRecommendationUnitsSchema,
    type ResponseRecommendationUnitDTO,
    type ResponseRecommendationUnitsDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { recommendationQueries } from "@/features/forecast/recommendation/recommendation.queries";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { UNIT, unitResponse } from "./fixtures";

/**
 * The two calls of `invalidateRecommendationReads`: the Recommendation reads and the Setujui preview. A writer whose
 * existing list already refreshes the Kandidat WO root adds only these (S2-R1-F2, S2-R1-F4).
 */
export const RECOMMENDATION_READS_INVALIDATIONS = [
    [{ queryKey: ["forecast.recommendation"], type: "all" }],
    [{ queryKey: ["purchase.po.recommendation-approval"] }],
];

/** The three calls of `invalidateRecommendationQueries`, for tests that assert an exact invalidation list (P1-R3-F10). */
export const RECOMMENDATION_INVALIDATIONS = [
    ...RECOMMENDATION_READS_INVALIDATIONS,
    [{ queryKey: ["purchase-po-candidates"], type: "all" }],
];

export const SHEET ={ months: [{ month: UNIT.month, year: UNIT.year }], filter: "ALL" as const };
const counts = { all: 4, ready: 0, empty: 1, not_ready: 0, done: 3 };

export const sheetPage = (pageCounts = counts): ResponseRecommendationUnitsDTO =>
    ResponseRecommendationUnitsSchema.parse({ units: [], next_cursor: null, counts: pageCounts });
export const unitIn = (stage: "DRAFT" | "CONFIRMED_EMPTY"): ResponseRecommendationUnitDTO =>
    ResponseRecommendationUnitSchema.parse({ ...unitResponse, stage, empty: stage === "CONFIRMED_EMPTY" });

/** A DRAFT unit with one blocker, as the unit read shows it before the writer that clears it (BR24). */
export const unitBlockedBy = (cause: "RM_PERIOD_FINALIZED" | "RATE_MISSING"): ResponseRecommendationUnitDTO =>
    ResponseRecommendationUnitSchema.parse({
        ...unitResponse,
        blockers: [cause === "RATE_MISSING"
            ? { cause, owners: ["ADMIN_KURS"], action: "REFRESH_RATE" }
            : { cause, owners: ["ADMIN_FORECAST"], action: "UNFINALIZE_PERIOD" }],
    });

/** The unit read answers with the blocker first, and without it after the writer. */
export const blockerCleared = (cause: "RM_PERIOD_FINALIZED" | "RATE_MISSING") => ({ unit: [unitBlockedBy(cause), unitResponse] });

/** The unit read answers without the blocker first, and with it after the writer (a finalize adds RM_PERIOD_FINALIZED). */
export const blockerAdded = (cause: "RM_PERIOD_FINALIZED" | "RATE_MISSING") => ({ unit: [unitResponse, unitBlockedBy(cause)] });

export async function expectUnitBlockers({ observers }: RecommendationReads, causes: string[]): Promise<void> {
    await waitFor(() => expect(observers.unit.getCurrentResult().data?.blockers.map((blocker) => blocker.cause)).toEqual(causes));
}

/**
 * Active reads of a Recommendation screen: the unit (stage, blockers, fingerprint), its Draft POs, its history, the
 * Sheet unit list with its tab counts, and the Kandidat WO totals. Each read counts its fetches, so a test can tell which a writer
 * fetched again (T19).
 */
export function observeRecommendationReads(client: QueryClient, responses: {
    unit?: ResponseRecommendationUnitDTO[];
    units?: ResponseRecommendationUnitsDTO[];
} = {}) {
    const queue = <T,>(values: T[] | undefined, fallback: T) => {
        const fn = vi.fn<() => Promise<T>>();
        for (const value of values ?? []) fn.mockImplementationOnce(() => Promise.resolve(value));
        const last = values?.at(-1) ?? fallback;
        fn.mockImplementation(() => Promise.resolve(last));
        return fn;
    };
    const reads = {
        unit: queue(responses.unit, unitResponse),
        draftPos: queue(undefined, ResponseRecommendationDraftPoListSchema.parse({ items: [], total: 0, page: 1, take: 20 })),
        history: queue(undefined, ResponseRecommendationHistoryListSchema.parse({ items: [], total: 0, page: 1, take: 20 })),
        units: queue(responses.units, sheetPage()),
        candidates: queue(undefined, { items: [] }),
    };
    const observers = {
        unit: new QueryObserver(client, { queryKey: recommendationQueries.unit(UNIT).queryKey, queryFn: reads.unit }),
        draftPos: new QueryObserver(client, { queryKey: recommendationQueries.draftPos({ ...UNIT, page: 1, take: 20 }).queryKey, queryFn: reads.draftPos }),
        history: new QueryObserver(client, { queryKey: recommendationQueries.history({ ...UNIT, page: 1, take: 20 }).queryKey, queryFn: reads.history }),
        units: new QueryObserver(client, { queryKey: recommendationQueries.units(SHEET).queryKey, queryFn: reads.units }),
        candidates: new QueryObserver(client, { queryKey: [...candidatesKeys.all, "list", "FRAGRANCE", {}], queryFn: reads.candidates }),
    };
    const stops = Object.values(observers).map((observer) => observer.subscribe(() => undefined));
    return {
        reads,
        observers,
        /** Waits until every read holds its first answer. */
        ready: () => waitFor(() => { for (const read of Object.values(reads)) expect(read).toHaveBeenCalledTimes(1); }),
        stop: () => { for (const stop of stops) stop(); },
    };
}

export type RecommendationReads = ReturnType<typeof observeRecommendationReads>;

/** After a successful writer: the unit, its Draft POs, its history, the Sheet list, and the Kandidat WO totals are fetched again. */
export async function expectRecommendationReadsFetchedAgain({ reads }: RecommendationReads): Promise<void> {
    await waitFor(() => { for (const read of Object.values(reads)) expect(read).toHaveBeenCalledTimes(2); });
}

/**
 * After a writer whose old list marks the Kandidat WO root stale without a refetch (refetchType none, S2-R1-F2): the
 * Recommendation reads are fetched again, and the Kandidat WO read is only marked stale.
 */
export async function expectRecommendationReadsFetchedAgainCandidatesStale({ reads, observers }: RecommendationReads): Promise<void> {
    const { candidates, ...recommendation } = reads;
    await waitFor(() => { for (const read of Object.values(recommendation)) expect(read).toHaveBeenCalledTimes(2); });
    expect(candidates).toHaveBeenCalledTimes(1);
    expect(observers.candidates.getCurrentQuery().state.isInvalidated).toBe(true);
}

/**
 * After a writer whose old list refreshes the Kandidat WO root but that does not change a Recommendation read (an edit or
 * a cancel of an awaiting Incoming, S2-R1-F4): only the Kandidat WO read is fetched again.
 */
export async function expectOnlyCandidatesFetchedAgain({ reads }: RecommendationReads): Promise<void> {
    const { candidates, ...recommendation } = reads;
    await waitFor(() => expect(candidates).toHaveBeenCalledTimes(2));
    for (const read of Object.values(recommendation)) expect(read).toHaveBeenCalledTimes(1);
}

/** After a failed writer: no Recommendation read is fetched again. */
export function expectRecommendationReadsNotFetchedAgain({ reads }: RecommendationReads): void {
    for (const read of Object.values(reads)) expect(read).toHaveBeenCalledTimes(1);
}

/**
 * A restore brings back a WO above 0 into a CONFIRMED_EMPTY unit (P1-R6-F3, P4-R7-F1): the unit read now answers DRAFT,
 * and the Sheet counts show `done` one lower and `empty` unchanged (api.md:76).
 */
export const restoreIntoConfirmedEmpty = {
    unit: [unitIn("CONFIRMED_EMPTY"), unitIn("DRAFT")],
    units: [sheetPage(counts), sheetPage({ ...counts, done: counts.done - 1, not_ready: counts.not_ready + 1 })],
};

export async function expectRestoredUnitDraft({ observers }: RecommendationReads): Promise<void> {
    await waitFor(() => expect(observers.unit.getCurrentResult().data?.stage).toBe("DRAFT"));
    await waitFor(() => expect(observers.units.getCurrentResult().data?.counts.done).toBe(counts.done - 1));
    expect(observers.units.getCurrentResult().data?.counts.empty).toBe(counts.empty);
}

/** A unit read that showed CONFIRMED_EMPTY and the Sheet counts before the restore. */
export async function expectConfirmedEmptyBefore({ observers }: RecommendationReads): Promise<void> {
    await waitFor(() => expect(observers.unit.getCurrentResult().data?.stage).toBe("CONFIRMED_EMPTY"));
    expect(observers.units.getCurrentResult().data?.counts).toEqual(counts);
}
