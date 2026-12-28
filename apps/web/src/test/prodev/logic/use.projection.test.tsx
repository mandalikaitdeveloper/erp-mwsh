/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/prodev/projection.service", () => ({
    list: vi.fn(),
    detail: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    sales: vi.fn(),
    bom: vi.fn(),
    run: vi.fn(),
    forecast: vi.fn(),
    adjustForecast: vi.fn(),
    recommendation: vi.fn(),
    saveCorrections: vi.fn(),
    upsertWorkOrders: vi.fn(),
    discardWorkOrders: vi.fn(),
    finish: vi.fn(),
}));

import * as projectionService from "@/features/prodev/projection.service";
import { PRODEV_KEY, projectionQueries } from "@/features/prodev/projection.queries";
import {
    useActionProdevProjection,
    useFormProdevProjection,
    useFormProdevWorkOrder,
    useProdevProjection,
    useProdevRecommendation,
} from "@/features/prodev/use.projection";
import { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";
import {
    expectRecommendationReadsFetchedAgain,
    expectRecommendationReadsNotFetchedAgain,
    observeRecommendationReads,
} from "@/test/forecast/recommendation/recommendation-reads";

const ID = "0b9e4a52-1f0c-4a6e-8b7e-2f5d3c1a9e10";
const ITEM_A = "11111111-1111-4111-8111-111111111111";
const ITEM_KA = "33333333-3333-4333-8333-333333333333";
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIST = { page: 1, take: 20, sortBy: "created_at", sortOrder: "desc" } as const;
const PAGE = { items: [], total: 0, page: 1, take: 20 };

const service = vi.mocked(projectionService);

function makeWrapper() {
    const store = createStore();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    vi.spyOn(qc, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
    return { store, qc, wrapper };
}

function seedProjectionCaches(qc: QueryClient) {
    // Plain array keys: the cache content only needs to exist, its shape is not under test.
    qc.setQueryData([...projectionQueries.list(LIST).queryKey], { ...PAGE, query: LIST });
    qc.setQueryData([...projectionQueries.detail(ID).queryKey], { id: ID });
    qc.setQueryData([...projectionQueries.recommendation(ID, { page: 1, take: 20 }).queryKey], {
        ...PAGE,
        query: { page: 1, take: 20 },
    });
}

function expectSeededCachesInvalidated(qc: QueryClient) {
    for (const key of [
        projectionQueries.list(LIST).queryKey,
        projectionQueries.detail(ID).queryKey,
        projectionQueries.recommendation(ID, { page: 1, take: 20 }).queryKey,
    ]) {
        expect(qc.getQueryState(key)?.isInvalidated).toBe(true);
    }
}

afterEach(() => vi.clearAllMocks());

describe("useProdevProjection", () => {
    it("fetches the list when params are given and never the detail", async () => {
        const { wrapper } = makeWrapper();
        service.list.mockResolvedValueOnce({ ...PAGE, query: LIST });

        const { result } = renderHook(() => useProdevProjection(LIST), { wrapper });

        await waitFor(() => expect(result.current.projections).toBeDefined());
        expect(service.list).toHaveBeenCalledWith(LIST);
        expect(service.detail).not.toHaveBeenCalled();
    });

    it("fetches the detail when an id is given and never the list", async () => {
        const { wrapper } = makeWrapper();
        service.detail.mockResolvedValueOnce({ id: ID } as Awaited<ReturnType<typeof projectionService.detail>>);

        const { result } = renderHook(() => useProdevProjection(undefined, ID), { wrapper });

        await waitFor(() => expect(result.current.projection?.id).toBe(ID));
        expect(service.detail).toHaveBeenCalledWith(ID);
        expect(service.list).not.toHaveBeenCalled();
    });

    it("refetch runs only the active query and keeps isError false", async () => {
        const { wrapper } = makeWrapper();
        service.list.mockResolvedValue({ ...PAGE, query: LIST });

        const { result } = renderHook(() => useProdevProjection(LIST), { wrapper });
        await waitFor(() => expect(result.current.projections).toBeDefined());
        await act(async () => {
            await result.current.refetch();
        });

        expect(service.list).toHaveBeenCalledTimes(2);
        expect(service.detail).not.toHaveBeenCalled();
        expect(result.current.isError).toBe(false);
    });

    it("detail state ignores a cached error of the inactive list query", async () => {
        const { qc, wrapper } = makeWrapper();
        await qc
            .query({
                queryKey: projectionQueries.list(LIST).queryKey,
                queryFn: () => Promise.reject(new Error("list failed")),
            })
            .catch(() => undefined);
        expect(qc.getQueryState(projectionQueries.list(LIST).queryKey)?.status).toBe("error");
        service.detail.mockResolvedValueOnce({ id: ID } as Awaited<ReturnType<typeof projectionService.detail>>);

        const { result } = renderHook(() => useProdevProjection(undefined, ID), { wrapper });

        await waitFor(() => expect(result.current.projection?.id).toBe(ID));
        expect(result.current.isError).toBe(false);
        expect(result.current.isLoading).toBe(false);
    });
});

describe("useProdevRecommendation", () => {
    it("does not call the service without a projection id", () => {
        const { wrapper } = makeWrapper();

        renderHook(() => useProdevRecommendation(undefined, { page: 1, take: 20 }), { wrapper });

        expect(service.recommendation).not.toHaveBeenCalled();
    });

    it("calls the service with the id and params", async () => {
        const { wrapper } = makeWrapper();
        service.recommendation.mockResolvedValueOnce({ ...PAGE, query: { page: 1, take: 20 } });

        const { result } = renderHook(() => useProdevRecommendation(ID, { page: 1, take: 20 }), { wrapper });

        await waitFor(() => expect(result.current.data).toBeDefined());
        expect(service.recommendation).toHaveBeenCalledWith(ID, { page: 1, take: 20 });
    });
});

describe("useFormProdevProjection", () => {
    const body = {
        group: { mode: "ADOPT" as const, group_id: "5c2f7a10-3d4e-4b6f-9a1c-7e8d9f0a1b2c", gender: "UNISEX" as const },
        reference_group_id: "5a1c7d3e-9b2f-4e8a-a6d4-3c0f1b2e7a99",
        launch_month: 2,
        launch_year: 2027,
        horizon: 3,
        members: [],
    };

    it("create invalidates the list, detail, and recommendation caches and sets the toast", async () => {
        const { wrapper, qc, store } = makeWrapper();
        seedProjectionCaches(qc);
        service.create.mockResolvedValueOnce({ id: ID } as Awaited<ReturnType<typeof projectionService.create>>);

        const { result } = renderHook(() => useFormProdevProjection(), { wrapper });
        result.current.create.mutate(body);

        await waitFor(() => expect(result.current.create.isSuccess).toBe(true));
        expect(service.create).toHaveBeenCalledWith(body);
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [PRODEV_KEY], type: "all" });
        expectSeededCachesInvalidated(qc);
        expect(store.get(notificationAtom)?.title).toBe("Proyeksi New Launching");
    });

    // QA Q3: after a create, the mounted list screen must refetch the list and must not show an error.
    it("create refetches the mounted list without an error (QA Q3)", async () => {
        const { wrapper } = makeWrapper();
        // The default list screen params (take 25, created_at desc) equal the idle key of an inactive `useProdevProjection()`.
        const SCREEN = { page: 1, take: 25, sortBy: "created_at", sortOrder: "desc" } as const;
        service.list.mockResolvedValue({ ...PAGE, query: SCREEN } as Awaited<ReturnType<typeof projectionService.list>>);
        service.create.mockResolvedValueOnce({ id: ID } as Awaited<ReturnType<typeof projectionService.create>>);

        // The create modal mounts `useProdevProjection(undefined, undefined)` beside the list screen.
        const { result } = renderHook(
            () => ({ list: useProdevProjection(SCREEN), modal: useProdevProjection(undefined, undefined), form: useFormProdevProjection() }),
            { wrapper },
        );
        await waitFor(() => expect(result.current.list.projections).toBeDefined());
        expect(service.list).toHaveBeenCalledTimes(1);

        await act(async () => {
            await result.current.form.create.mutateAsync(body);
        });

        await waitFor(() => expect(service.list).toHaveBeenCalledTimes(2));
        expect(result.current.list.isError).toBe(false);
    });

    it("update sends the id and body and invalidates the caches", async () => {
        const { wrapper, qc } = makeWrapper();
        seedProjectionCaches(qc);
        service.update.mockResolvedValueOnce({ id: ID } as Awaited<ReturnType<typeof projectionService.update>>);

        const { result } = renderHook(() => useFormProdevProjection(), { wrapper });
        result.current.update.mutate({ id: ID, body: { ...body, version: 2 } });

        await waitFor(() => expect(result.current.update.isSuccess).toBe(true));
        expect(service.update).toHaveBeenCalledWith(ID, { ...body, version: 2 });
        expectSeededCachesInvalidated(qc);
    });
});

describe("useActionProdevProjection", () => {
    it.each([
        ["remove", (a: ReturnType<typeof useActionProdevProjection>) => a.remove.mutate(ID), service.remove],
        ["run", (a: ReturnType<typeof useActionProdevProjection>) => a.run.mutate({ id: ID, body: { model_used: "AUTO" } }), service.run],
        [
            "adjustForecast",
            (a: ReturnType<typeof useActionProdevProjection>) =>
                a.adjustForecast.mutate({ id: ID, body: { item_id: ITEM_A, month: 2, year: 2027, final_forecast: 5, version: 1 } }),
            service.adjustForecast,
        ],
        [
            "saveCorrections",
            (a: ReturnType<typeof useActionProdevProjection>) =>
                a.saveCorrections.mutate({ id: ID, body: { rows: [{ item_id: ITEM_KA, quantity: 1, version: 0 }] } }),
            service.saveCorrections,
        ],
        [
            "discardWorkOrders",
            (a: ReturnType<typeof useActionProdevProjection>) =>
                a.discardWorkOrders.mutate({ id: ID, body: { rows: [{ work_order_id: 1, expected_version: 1 }] } }),
            service.discardWorkOrders,
        ],
        ["finish", (a: ReturnType<typeof useActionProdevProjection>) => a.finish.mutate(ID), service.finish],
    ] as const)("%s invalidates the list, detail, and recommendation caches", async (_name, trigger, serviceFn) => {
        const { wrapper, qc } = makeWrapper();
        seedProjectionCaches(qc);
        vi.mocked(serviceFn as (...args: unknown[]) => Promise<unknown>).mockResolvedValueOnce({});

        const { result } = renderHook(() => useActionProdevProjection(), { wrapper });
        act(() => trigger(result.current));

        await waitFor(() => expect(serviceFn).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [PRODEV_KEY], type: "all" }));
        expectSeededCachesInvalidated(qc);
    });

    it("remove reports the API message through errorAtom", async () => {
        const { wrapper, store } = makeWrapper();
        service.remove.mockRejectedValueOnce(new ApiClientError(409, "Proyeksi punya Work Order"));

        const { result } = renderHook(() => useActionProdevProjection(), { wrapper });
        result.current.remove.mutate(ID);

        await waitFor(() => expect(result.current.remove.isError).toBe(true));
        expect(store.get(errorAtom)?.message).toBe("Proyeksi punya Work Order");
    });
});

describe("useFormProdevWorkOrder idempotency key", () => {
    const rows = [{ item_id: ITEM_KA, month: 3, year: 2027, quantity: 5, expected_work_order_id: null, expected_version: null }];

    function renderWorkOrder(initialOpen: boolean) {
        const { wrapper, qc } = makeWrapper();
        let open = initialOpen;
        const hook = renderHook(() => useFormProdevWorkOrder(open), { wrapper });
        return {
            ...hook,
            qc,
            setOpen: (next: boolean) => {
                open = next;
                hook.rerender();
            },
        };
    }

    it("exposes a valid UUID", () => {
        const { result } = renderWorkOrder(false);

        expect(result.current.idempotencyKey).toMatch(UUID_REGEX);
    });

    it("creates a new key each time the dialog opens", () => {
        const { result, setOpen } = renderWorkOrder(false);
        const first = result.current.idempotencyKey;

        setOpen(true);
        const onFirstOpen = result.current.idempotencyKey;
        setOpen(false);
        setOpen(true);

        expect(onFirstOpen).not.toBe(first);
        expect(result.current.idempotencyKey).not.toBe(onFirstOpen);
        expect(result.current.idempotencyKey).toMatch(UUID_REGEX);
    });

    it("sends the key in the body and reuses it when the same payload retries after a failure", async () => {
        const { result, setOpen } = renderWorkOrder(false);
        setOpen(true);
        const key = result.current.idempotencyKey;
        service.upsertWorkOrders.mockRejectedValueOnce(new ApiClientError(500, "gagal")).mockRejectedValueOnce(new ApiClientError(500, "gagal"));

        result.current.mutate({ id: ID, body: { rows } });
        await waitFor(() => expect(result.current.isError).toBe(true));
        result.current.mutate({ id: ID, body: { rows } });
        await waitFor(() => expect(service.upsertWorkOrders).toHaveBeenCalledTimes(2));

        expect(service.upsertWorkOrders.mock.calls).toEqual([
            [ID, { idempotency_key: key, rows }],
            [ID, { idempotency_key: key, rows }],
        ]);
        expect(result.current.idempotencyKey).toBe(key);
    });

    it("uses a new key when the payload changes between attempts", async () => {
        const { result, setOpen } = renderWorkOrder(false);
        setOpen(true);
        const key = result.current.idempotencyKey;
        service.upsertWorkOrders.mockRejectedValue(new ApiClientError(422, "salah"));

        result.current.mutate({ id: ID, body: { rows } });
        await waitFor(() => expect(result.current.isError).toBe(true));
        result.current.mutate({ id: ID, body: { rows: [{ ...rows[0], quantity: 6 }] } });
        await waitFor(() => expect(service.upsertWorkOrders).toHaveBeenCalledTimes(2));

        const secondKey = service.upsertWorkOrders.mock.calls[1]?.[1].idempotency_key;
        expect(secondKey).toMatch(UUID_REGEX);
        expect(secondKey).not.toBe(key);
    });

    it("creates a new key after success and invalidates the caches", async () => {
        const { result, setOpen, qc } = renderWorkOrder(false);
        seedProjectionCaches(qc);
        setOpen(true);
        const key = result.current.idempotencyKey;
        service.upsertWorkOrders.mockResolvedValueOnce({ results: [] });

        result.current.mutate({ id: ID, body: { rows } });

        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        await waitFor(() => expect(result.current.idempotencyKey).not.toBe(key));
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [PRODEV_KEY], type: "all" });
        expectSeededCachesInvalidated(qc);
    });
});

// The Prodev writers that change a Prodev unit (T19 extension, BR14b, BR22): the WO upsert and discard and the
// corrections write its content and fingerprint (sign-off-content.shared.ts:100-117); a create, a delete, and a finish
// add or remove the row of an open Projection on the Sheet (ui.md:328); an update and a delete can move member items to
// Trash, which leave the unit content (README BR3). The run and the forecast adjust write `prodev_forecasts` only.
describe("Prodev writers refresh the Recommendation reads (T19 extension)", () => {
    type Action = ReturnType<typeof useActionProdevProjection>;
    const projectionBody = {
        group: { mode: "ADOPT" as const, group_id: "5c2f7a10-3d4e-4b6f-9a1c-7e8d9f0a1b2c", gender: "UNISEX" as const },
        reference_group_id: "5a1c7d3e-9b2f-4e8a-a6d4-3c0f1b2e7a99",
        launch_month: 2,
        launch_year: 2027,
        horizon: 3,
        members: [],
    };
    const workOrderRows = [{ item_id: ITEM_KA, month: 3, year: 2027, quantity: 5, expected_work_order_id: null, expected_version: null }];

    async function loadedReads() {
        const { wrapper, qc } = makeWrapper();
        const reads = observeRecommendationReads(qc);
        await reads.ready();
        return { wrapper, reads };
    }

    it("a Projection create fetches the unit, history, Sheet list, and totals again", async () => {
        const { wrapper, reads } = await loadedReads();
        service.create.mockResolvedValueOnce({ id: ID } as Awaited<ReturnType<typeof projectionService.create>>);
        const { result } = renderHook(() => useFormProdevProjection(), { wrapper });

        await act(async () => { await result.current.create.mutateAsync(projectionBody); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    it("a Projection update fetches the Recommendation reads again", async () => {
        const { wrapper, reads } = await loadedReads();
        service.update.mockResolvedValueOnce({ id: ID } as Awaited<ReturnType<typeof projectionService.update>>);
        const { result } = renderHook(() => useFormProdevProjection(), { wrapper });

        await act(async () => { await result.current.update.mutateAsync({ id: ID, body: { ...projectionBody, version: 2 } }); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    it("a Prodev WO upsert fetches the Recommendation reads again", async () => {
        const { wrapper, reads } = await loadedReads();
        service.upsertWorkOrders.mockResolvedValueOnce({ results: [] });
        const { result } = renderHook(() => useFormProdevWorkOrder(true), { wrapper });

        await act(async () => { await result.current.mutateAsync({ id: ID, body: { rows: workOrderRows } }); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    it.each([
        ["remove", (a: Action) => a.remove.mutateAsync(ID), () => service.remove.mockResolvedValueOnce({ message: "ok" })],
        ["saveCorrections", (a: Action) => a.saveCorrections.mutateAsync({ id: ID, body: { rows: [{ item_id: ITEM_KA, quantity: 1, version: 0 }] } }),
            () => service.saveCorrections.mockResolvedValueOnce({} as Awaited<ReturnType<typeof projectionService.saveCorrections>>)],
        ["discardWorkOrders", (a: Action) => a.discardWorkOrders.mutateAsync({ id: ID, body: { rows: [{ work_order_id: 1, expected_version: 1 }] } }),
            () => service.discardWorkOrders.mockResolvedValueOnce({} as Awaited<ReturnType<typeof projectionService.discardWorkOrders>>)],
        ["finish", (a: Action) => a.finish.mutateAsync(ID), () => service.finish.mockResolvedValueOnce({} as Awaited<ReturnType<typeof projectionService.finish>>)],
    ] as const)("a successful %s fetches the Recommendation reads again", async (_name, trigger, arrange) => {
        const { wrapper, reads } = await loadedReads();
        arrange();
        const { result } = renderHook(() => useActionProdevProjection(), { wrapper });

        await act(async () => { await trigger(result.current); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    it("a failed Projection delete fetches no Recommendation read again", async () => {
        const { wrapper, reads } = await loadedReads();
        service.remove.mockRejectedValueOnce(new ApiClientError(409, "Proyeksi punya Work Order"));
        const { result } = renderHook(() => useActionProdevProjection(), { wrapper });

        await act(async () => { await result.current.remove.mutateAsync(ID).catch(() => undefined); });

        expectRecommendationReadsNotFetchedAgain(reads);
        reads.stop();
    });

    it("a forecast run and a forecast adjust fetch no Recommendation read again (they write prodev_forecasts only)", async () => {
        const { wrapper, reads } = await loadedReads();
        service.run.mockResolvedValueOnce({} as Awaited<ReturnType<typeof projectionService.run>>);
        service.adjustForecast.mockResolvedValueOnce({} as Awaited<ReturnType<typeof projectionService.adjustForecast>>);
        const { result } = renderHook(() => useActionProdevProjection(), { wrapper });

        await act(async () => { await result.current.run.mutateAsync({ id: ID, body: { model_used: "AUTO" } }); });
        await act(async () => {
            await result.current.adjustForecast.mutateAsync({ id: ID, body: { item_id: ITEM_A, month: 2, year: 2027, final_forecast: 5, version: 1 } });
        });

        expectRecommendationReadsNotFetchedAgain(reads);
        reads.stop();
    });
});
