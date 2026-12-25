/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import * as forecastRmService from "@/features/forecast/rm/rm.service";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { projectionQueries } from "@/features/prodev/projection.queries";
import { discontinueQueries } from "@/features/forecast/discontinue/discontinue.queries";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { useActionApproveRmWorkOrder, useActionDeleteRmCorrection, useFormRmCorrection } from "@/features/forecast/rm/use.recommendation-work-order";
import {
    expectRecommendationReadsFetchedAgain,
    expectRecommendationReadsNotFetchedAgain,
    observeRecommendationReads,
} from "@/test/forecast/recommendation/recommendation-reads";

// S3b-1 fix r1: only the service below the hooks is mocked (FQ03).
vi.mock("@/features/forecast/rm/rm.service");
const ITEM = "0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f";

function setup() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    return { qc, invalidate, wrapper };
}

beforeEach(() => vi.resetAllMocks());

describe("recommendation work order hooks", () => {
    test("approve calls the item service and refreshes the forecast and candidate caches", async () => {
        vi.mocked(forecastRmService.approveItemWorkOrder).mockResolvedValue({ id: 7, version: 4, status: "APPROVED", quantity: 1, approved_by: null, approved_at: null });
        const { invalidate, wrapper } = setup();
        const { result } = renderHook(() => useActionApproveRmWorkOrder(), { wrapper });
        await result.current.mutateAsync({ item_id: ITEM, body: { work_order_id: 7, expected_version: 3, month: 8, year: 2026 } });
        expect(forecastRmService.approveItemWorkOrder).toHaveBeenCalledWith(ITEM, { work_order_id: 7, expected_version: 3, month: 8, year: 2026 });
        await waitFor(() => expect(invalidate.mock.calls.map((call) => call[0]?.queryKey)).toEqual(expect.arrayContaining([forecastRmKeys.all, candidatesKeys.all])));
    });

    test("save and delete correction call the item service", async () => {
        vi.mocked(forecastRmService.saveItemCorrection).mockResolvedValue({ quantity: 9, reason: null, version: 3, updated_by: null, updated_at: null });
        vi.mocked(forecastRmService.deleteItemCorrection).mockResolvedValue({ message: "ok" });
        const { wrapper } = setup();
        const save = renderHook(() => useFormRmCorrection(), { wrapper });
        const remove = renderHook(() => useActionDeleteRmCorrection(), { wrapper });
        await save.result.current.mutateAsync({ item_id: ITEM, body: { month: 8, year: 2026, quantity: 9, reason: null, expected_version: 2 } });
        await remove.result.current.mutateAsync({ item_id: ITEM, body: { month: 8, year: 2026, expected_version: 3 } });
        expect(forecastRmService.saveItemCorrection).toHaveBeenCalledWith(ITEM, { month: 8, year: 2026, quantity: 9, reason: null, expected_version: 2 });
        expect(forecastRmService.deleteItemCorrection).toHaveBeenCalledWith(ITEM, { month: 8, year: 2026, expected_version: 3 });
    });

    // A legacy WO approve or correction changes the WO quantity and the totals of the Recommendation unit (BR14b, T19).
    test("approve, save correction, and delete correction each fetch the Recommendation reads again", async () => {
        vi.mocked(forecastRmService.approveItemWorkOrder).mockResolvedValue({ id: 7, version: 4, status: "APPROVED", quantity: 1, approved_by: null, approved_at: null });
        vi.mocked(forecastRmService.saveItemCorrection).mockResolvedValue({ quantity: 9, reason: null, version: 3, updated_by: null, updated_at: null });
        vi.mocked(forecastRmService.deleteItemCorrection).mockResolvedValue({ message: "ok" });
        const { qc, wrapper } = setup();
        const reads = observeRecommendationReads(qc);
        await reads.ready();
        const approve = renderHook(() => useActionApproveRmWorkOrder(), { wrapper });
        const save = renderHook(() => useFormRmCorrection(), { wrapper });
        const remove = renderHook(() => useActionDeleteRmCorrection(), { wrapper });

        await approve.result.current.mutateAsync({ item_id: ITEM, body: { work_order_id: 7, expected_version: 3, month: 8, year: 2026 } });
        await waitFor(() => { for (const read of Object.values(reads.reads)) expect(read).toHaveBeenCalledTimes(2); });
        await save.result.current.mutateAsync({ item_id: ITEM, body: { month: 8, year: 2026, quantity: 9, reason: null, expected_version: 2 } });
        await waitFor(() => { for (const read of Object.values(reads.reads)) expect(read).toHaveBeenCalledTimes(3); });
        await remove.result.current.mutateAsync({ item_id: ITEM, body: { month: 8, year: 2026, expected_version: 3 } });

        await waitFor(() => { for (const read of Object.values(reads.reads)) expect(read).toHaveBeenCalledTimes(4); });
        reads.stop();
    });
});

// T91 (BR27, FD05, R37): a legacy unit that finished after the screen loaded answers 409 RECOMMENDATION_LEGACY_CLOSED to the
// per-WO approve and to the correction save and delete. The hook reads again what the token may open and sends no retry.
const legacyClosed = () => new ApiClientError(409, "server text", { code: "RECOMMENDATION_LEGACY_CLOSED" });
const holder = (permissions: string[]): AuthUser => ({
    id: "u1", email: "u1@test.local", status: "ACTIVE", role: "STAFF", permissions, profile: { first_name: "Rina", last_name: null, photo: null },
});
const approveBody = { item_id: ITEM, body: { work_order_id: 7, expected_version: 3, month: 8, year: 2026 } };
const saveBody = { item_id: ITEM, body: { month: 8, year: 2026, quantity: 9, reason: null, expected_version: 2 } };
const deleteBody = { item_id: ITEM, body: { month: 8, year: 2026, expected_version: 3 } };

function setupLegacy(permissions: string[]) {
    const store = createStore();
    store.set(currentUserAtom, holder(permissions));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}><JotaiProvider store={store}>{children}</JotaiProvider></QueryClientProvider>
    );
    return { qc, wrapper };
}

const PO = purchasePoKeys.all;
const READ_KEYS = {
    // T61 r1 (R3-R1-F15, FQ07): the keys of the production query factories, never a made-up key that a root refresh would also hit.
    rmWorkOrders: forecastRmKeys.workOrders({} as Parameters<typeof forecastRmKeys.workOrders>[0]),
    prodev: projectionQueries.recommendation("0f6d6d8e-2f0a-4d0e-9d4e-3f8f2f0a1c11", { page: 1, take: 25 }).queryKey,
    discontinue: discontinueQueries.materialList({ month: 8, year: 2026, page: 1, take: 20, order: "asc" }).queryKey,
    listLocal: [...PO, "list", { category: "LOCAL", page: 1, take: 25 }],
    listImport: [...PO, "list", { category: "IMPORT", page: 1, take: 25 }],
    feedLocal: [...PO, "feed", { category: "LOCAL" }],
    feedImport: [...PO, "feed", { category: "IMPORT" }],
    linesFeedLocal: [...PO, "lines-feed", { category: "LOCAL" }],
    linesFeedImport: [...PO, "lines-feed", { category: "IMPORT" }],
    detailLocal: purchasePoKeys.detail("po-local"),
    detailImport: purchasePoKeys.detail("po-import"),
    detailUnknown: purchasePoKeys.detail("po-unknown"),
} as const;
type ReadName = keyof typeof READ_KEYS;
const PO_READS: ReadName[] = ["listLocal", "listImport", "feedLocal", "feedImport", "linesFeedLocal", "linesFeedImport", "detailLocal", "detailImport", "detailUnknown"];

/** Active reads of the screens and of the PO pages. The detail of `po-unknown` never holds data, so its category is unknown. */
function observeReads(client: QueryClient) {
    const reads = Object.fromEntries((Object.keys(READ_KEYS) as ReadName[]).map((name) => [name, vi.fn<() => Promise<unknown>>(() => Promise.resolve({ items: [] }))])) as Record<ReadName, ReturnType<typeof vi.fn<() => Promise<unknown>>>>;
    reads.detailLocal.mockImplementation(() => Promise.resolve({ category: "LOCAL" }));
    reads.detailImport.mockImplementation(() => Promise.resolve({ category: "IMPORT" }));
    reads.detailUnknown.mockImplementation(() => Promise.reject(new Error("no data")));
    const stops = (Object.keys(READ_KEYS) as ReadName[]).map((name) =>
        new QueryObserver(client, { queryKey: READ_KEYS[name], queryFn: reads[name], retry: false, staleTime: 60_000 }).subscribe(() => undefined));
    return {
        reads,
        ready: () => waitFor(() => { for (const read of Object.values(reads)) expect(read).toHaveBeenCalledTimes(1); }),
        stop: () => { for (const stop of stops) stop(); },
    };
}

type FailingService = { mockRejectedValueOnce: (error: unknown) => unknown; mock: { calls: unknown[][] } };
type LegacyCase = { name: string; service: () => FailingService; prepare: (wrapper: (props: { children: ReactNode }) => ReactNode) => () => Promise<unknown> };
const LEGACY_CASES: LegacyCase[] = [
    { name: "approve", service: () => vi.mocked(forecastRmService.approveItemWorkOrder), prepare: (wrapper) => { const { result } = renderHook(() => useActionApproveRmWorkOrder(), { wrapper }); return () => result.current.mutateAsync(approveBody); } },
    { name: "save correction", service: () => vi.mocked(forecastRmService.saveItemCorrection), prepare: (wrapper) => { const { result } = renderHook(() => useFormRmCorrection(), { wrapper }); return () => result.current.mutateAsync(saveBody); } },
    { name: "delete correction", service: () => vi.mocked(forecastRmService.deleteItemCorrection), prepare: (wrapper) => { const { result } = renderHook(() => useActionDeleteRmCorrection(), { wrapper }); return () => result.current.mutateAsync(deleteBody); } },
];

describe("per-WO hooks answer 409 RECOMMENDATION_LEGACY_CLOSED (T91)", () => {
    test.each(LEGACY_CASES)("$name: reads the screens, the unit, and the Kandidat WO again, and sends one request", async ({ service, prepare }) => {
        const { qc, wrapper } = setupLegacy([]);
        service().mockRejectedValueOnce(legacyClosed());
        const recommendation = observeRecommendationReads(qc);
        const screens = observeReads(qc);
        await recommendation.ready();
        await screens.ready();
        const run = prepare(wrapper);

        await expect(run()).rejects.toBeInstanceOf(ApiClientError);

        await expectRecommendationReadsFetchedAgain(recommendation);
        await waitFor(() => { for (const name of ["rmWorkOrders", "prodev", "discontinue"] as const) expect(screens.reads[name]).toHaveBeenCalledTimes(2); });
        expect(service().mock.calls).toHaveLength(1);
        recommendation.stop();
        screens.stop();
    });

    // T61 r1 (R3-R1-F15): the name promises another code and another status, so both are proved (a 403 and a 500 with the same code).
    const OTHER_ANSWERS = [
        ["a 409 with another code", () => new ApiClientError(409, "konflik", { code: "RECOMMENDATION_FLOW_UNIT" })],
        ["a 403 with the same code", () => new ApiClientError(403, "dilarang", { code: "RECOMMENDATION_LEGACY_CLOSED" })],
        ["a 500 with the same code", () => new ApiClientError(500, "gagal", { code: "RECOMMENDATION_LEGACY_CLOSED" })],
    ] as const;
    test.each(LEGACY_CASES.flatMap((legacyCase) => OTHER_ANSWERS.map(([label, error]) => ({ ...legacyCase, label, error }))))("$name: $label reads nothing again", async ({ service, prepare, error }) => {
        const { qc, wrapper } = setupLegacy(["purchase:po:local:read"]);
        service().mockRejectedValueOnce(error());
        const recommendation = observeRecommendationReads(qc);
        const screens = observeReads(qc);
        await recommendation.ready();
        await screens.ready();
        const run = prepare(wrapper);

        await expect(run()).rejects.toBeInstanceOf(ApiClientError);

        expectRecommendationReadsNotFetchedAgain(recommendation);
        for (const name of Object.keys(READ_KEYS) as ReadName[]) expect(screens.reads[name]).toHaveBeenCalledTimes(1);
        recommendation.stop();
        screens.stop();
    });

    // PN4, P4-R11-F1, PO4, P4-R12-F1: purchasePoKeys.all holds every category, so a refresh of the root fails for a token that reads one category.
    test("with only purchase:po:local:read, fetches again the LOCAL list, feed, lines feed, and detail, and no IMPORT or unknown read", async () => {
        const { qc, wrapper } = setupLegacy(["purchase:po:local:read"]);
        vi.mocked(forecastRmService.approveItemWorkOrder).mockRejectedValueOnce(legacyClosed());
        const screens = observeReads(qc);
        await screens.ready();
        const run = LEGACY_CASES[0]!.prepare(wrapper);

        await expect(run()).rejects.toBeInstanceOf(ApiClientError);

        await waitFor(() => { for (const name of ["listLocal", "feedLocal", "linesFeedLocal", "detailLocal"] as const) expect(screens.reads[name]).toHaveBeenCalledTimes(2); });
        for (const name of ["listImport", "feedImport", "linesFeedImport", "detailImport", "detailUnknown"] as const) expect(screens.reads[name]).toHaveBeenCalledTimes(1);
        screens.stop();
    });

    test("with no PO read key, sends no PO request", async () => {
        const { qc, wrapper } = setupLegacy([]);
        vi.mocked(forecastRmService.saveItemCorrection).mockRejectedValueOnce(legacyClosed());
        const screens = observeReads(qc);
        await screens.ready();
        const run = LEGACY_CASES[1]!.prepare(wrapper);

        await expect(run()).rejects.toBeInstanceOf(ApiClientError);

        await waitFor(() => expect(screens.reads.rmWorkOrders).toHaveBeenCalledTimes(2));
        for (const name of PO_READS) expect(screens.reads[name]).toHaveBeenCalledTimes(1);
        screens.stop();
    });
});
