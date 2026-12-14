/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { QueryClient, QueryClientProvider, onlineManager, type QueryFunctionContext } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import type { QueryPurchaseTrackingDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { beginActAsAtom, currentUserAtom, endActAsAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";

const listMock = vi.fn();
const detailMock = vi.fn();
const shipmentsMock = vi.fn();
const shipmentMock = vi.fn();
const changesMock = vi.fn();
const setProductionMock = vi.fn();
const createBatchMock = vi.fn();
const setBatchMock = vi.fn();
const deleteBatchMock = vi.fn();
const createShipmentMock = vi.fn();
const updateShipmentMock = vi.fn();
const setRemarkMock = vi.fn();
const productionItemsMock = vi.fn();
const deliveriesMock = vi.fn();

vi.mock("@/features/purchase/tracking/tracking.service", () => ({
    productionItems: (...args: unknown[]) => productionItemsMock(...args),
    deliveries: (...args: unknown[]) => deliveriesMock(...args),
    list: (...args: unknown[]) => listMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
    shipments: (...args: unknown[]) => shipmentsMock(...args),
    shipment: (...args: unknown[]) => shipmentMock(...args),
    changes: (...args: unknown[]) => changesMock(...args),
    setProduction: (...args: unknown[]) => setProductionMock(...args),
    createBatch: (...args: unknown[]) => createBatchMock(...args),
    setBatch: (...args: unknown[]) => setBatchMock(...args),
    deleteBatch: (...args: unknown[]) => deleteBatchMock(...args),
    createShipment: (...args: unknown[]) => createShipmentMock(...args),
    updateShipment: (...args: unknown[]) => updateShipmentMock(...args),
    setRemark: (...args: unknown[]) => setRemarkMock(...args),
}));

import { TRACKING_REVALIDATE, purchaseTrackingKeys, trackingDeniedKey, trackingListSubject, trackingQueries } from "@/features/purchase/tracking/tracking.queries";
import { trackingAuthScopeFromStore } from "@/features/purchase/tracking/tracking-scope";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import {
    useActionTrackingBatchDelete,
    useFormTrackingBatchCreate,
    useFormTrackingBatchUpdate,
    useFormTrackingProduction,
    useFormTrackingRemark,
    useFormTrackingShipment,
    useRefreshTracking,
    useTrackingChanges,
    useTrackingDeliveryFeed,
    useTrackingDetail,
    useTrackingHistoryFeed,
    useTrackingProductionFeed,
    useTrackingShipment,
    useTrackingShipments,
} from "@/features/purchase/tracking/use.tracking";
import type { TrackingRemarkTarget, TrackingRemarkVariables, TrackingShipmentCommandAttempt } from "@/features/purchase/tracking/use.tracking";

const user = (id: string, permissions = ["purchase:tracking:read", "purchase:po:import:read"]): AuthUser => ({
    id,
    email: `${id}@test.local`,
    status: "ACTIVE",
    role: "STAFF",
    permissions,
    profile: { first_name: "Mika", last_name: null, photo: null },
});

let queryClient: QueryClient;
let store: ReturnType<typeof createStore>;
function wrapper({ children }: { children: ReactNode }) {
    return <Provider store={store}><QueryClientProvider client={queryClient}>{children}</QueryClientProvider></Provider>;
}

const ACTIVE = { tab: "active" as const, page: 1, take: 25 };
const page = (slug: string) => ({ items: [{ slug }], total: 1, page: 1, take: 25, query: ACTIVE });

// The paged worklist is the history feed since S3 (the held-PO rule moved onto the three feeds). The tests below keep their
// "page 1" and "page 2" as two feed queries of one page each: each old page is the feed with its own search text, and
// `tab: "history"` is the feed filtered by a status.
type WorklistPage = { tab?: string; page?: number; take?: number };
const feedQueryOf = (query: WorklistPage) => ({
    tab: "history" as const,
    search: `PO-${query.page ?? 1}`,
    ...(query.tab === "history" ? { status: "CANCELLED" as const } : {}),
});
const listFeed = (scope: string, query: WorklistPage, current?: () => string) => trackingQueries.historyFeed(scope, feedQueryOf(query), current);
const listKey = (scope: string, query: WorklistPage) => purchaseTrackingKeys.historyFeed(scope, feedQueryOf(query));
/** The first page of the feed, as the worklist hook used to return it (rows without the held POs, the server total). */
function useWorklist(query: WorklistPage) {
    const result = useTrackingHistoryFeed(feedQueryOf(query));
    return { ...result, data: result.data?.pages[0] };
}
const slugsOf = (key: readonly unknown[]) =>
    queryClient.getQueryData<{ pages: { items: { slug: string }[] }[] }>(key)?.pages.flatMap((entry) => entry.items.map((row) => row.slug));
const KEY_PATTERN = /^[0-9a-f-]{36}$/;
// A shipment write sends `{ payload, sj_files, packing_list_files }`; the other writes send the body itself.
const keysOf = (mock: ReturnType<typeof vi.fn>, index: number) =>
    mock.mock.calls.map((call) => {
        const arg = call[index] as { idempotency_key?: string; payload?: { idempotency_key: string } };
        return arg.payload ? arg.payload.idempotency_key : String(arg.idempotency_key);
    });

beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    store = createStore();
    store.set(currentUserAtom, user("a"));
    for (const mock of [listMock, detailMock, shipmentsMock, shipmentMock, changesMock, setProductionMock, createBatchMock, setBatchMock, deleteBatchMock, createShipmentMock, updateShipmentMock, setRemarkMock, productionItemsMock, deliveriesMock]) mock.mockReset();
    detailMock.mockResolvedValue({ slug: "po-a" });
    shipmentsMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 10 });
    shipmentMock.mockResolvedValue({ slug: "ship-a" });
    changesMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25 });
});
afterEach(() => {
    onlineManager.setOnline(true);
    vi.restoreAllMocks();
});

describe("tracking read hooks", () => {
    test("the history feed sends the exact query once", async () => {
        listMock.mockResolvedValueOnce(page("po-a"));
        const { result } = renderHook(() => useWorklist(ACTIVE), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        // Every read carries the identity guard of its key (a late 401 cannot refresh or end another identity's session).
        expect(listMock.mock.calls).toEqual([[{ tab: "history", search: "PO-1", page: 1, take: 50 }, expect.any(Function)]]);
    });

    test("detail, shipments and changes read by PO slug", async () => {
        detailMock.mockResolvedValueOnce({ slug: "po-a" });
        shipmentsMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 10 });
        changesMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 });
        const detail = renderHook(() => useTrackingDetail("po-a"), { wrapper });
        const ships = renderHook(() => useTrackingShipments("po-a", { page: 1, take: 10 }), { wrapper });
        const changes = renderHook(() => useTrackingChanges("po-a", { page: 1, take: 25 }), { wrapper });
        await waitFor(() => expect(detail.result.current.isSuccess && ships.result.current.isSuccess && changes.result.current.isSuccess).toBe(true));
        expect(detailMock.mock.calls).toEqual([["po-a", expect.any(Function)]]);
        expect(shipmentsMock.mock.calls).toEqual([["po-a", { page: 1, take: 10 }, expect.any(Function)]]);
        expect(changesMock.mock.calls).toEqual([["po-a", { page: 1, take: 25 }, expect.any(Function)]]);
    });

    test("useTrackingShipment stays idle without a slug and fetches with one", async () => {
        const idle = renderHook(() => useTrackingShipment("po-a", undefined), { wrapper });
        expect(idle.result.current.fetchStatus).toBe("idle");
        shipmentMock.mockResolvedValueOnce({ slug: "ship-a" });
        const live = renderHook(() => useTrackingShipment("po-a", "ship-a"), { wrapper });
        await waitFor(() => expect(live.result.current.isSuccess).toBe(true));
        expect(shipmentMock.mock.calls).toEqual([["po-a", "ship-a", expect.any(Function)]]);
    });

    test("runs no query without a session", () => {
        store.set(currentUserAtom, null);
        const { result } = renderHook(() => useWorklist(ACTIVE), { wrapper });
        expect(result.current.fetchStatus).toBe("idle");
        expect(listMock).not.toHaveBeenCalled();
    });
});

describe("PO access denial across reads", () => {
    test("a 404 of the shipments read hides the cached PO detail, a later temporary error keeps it hidden, and a fresh read restores it", async () => {
        detailMock.mockResolvedValue({ slug: "po-a" });
        shipmentsMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 10 });
        const detail = renderHook(() => useTrackingDetail("po-a"), { wrapper });
        const ships = renderHook(() => useTrackingShipments("po-a", { page: 1, take: 10 }), { wrapper });
        await waitFor(() => expect(detail.result.current.data).toEqual({ slug: "po-a" }));
        await waitFor(() => expect(ships.result.current.isSuccess).toBe(true));

        // The PO left the account's scope: the server now answers 404 to every read of it, also to the reset detail read.
        shipmentsMock.mockRejectedValue(new ApiClientError(404, "x"));
        detailMock.mockRejectedValue(new ApiClientError(404, "x"));
        await act(async () => { await ships.result.current.refetch(); });
        await waitFor(() => expect(detail.result.current.isError).toBe(true));
        expect(detail.result.current.data).toBeUndefined();
        expect(detail.result.current.error).toMatchObject({ status: 404 });

        detailMock.mockRejectedValueOnce(new ApiClientError(503, "x"));
        await act(async () => { await detail.result.current.refetch(); });
        expect(detail.result.current.data).toBeUndefined();
        expect(detail.result.current.isError).toBe(true);

        detailMock.mockResolvedValue({ slug: "po-a" });
        await act(async () => { await detail.result.current.refetch(); });
        await waitFor(() => expect(detail.result.current.data).toEqual({ slug: "po-a" }));
        expect(detail.result.current.isError).toBe(false);
    });
});

describe("the worklist rows of a PO with uncertain access", () => {
    const rows = (...slugs: string[]) => ({ items: slugs.map((slug) => ({ slug })), total: slugs.length, page: 1, take: 25, query: ACTIVE });

    test("hides the PO row (not the server total) while access is uncertain, and shows it again after a fresh authorized read", async () => {
        listMock.mockResolvedValue(rows("po-a", "po-b"));
        detailMock.mockResolvedValue({ slug: "po-a" });
        shipmentMock.mockResolvedValueOnce({ slug: "ship-a" });
        const list = renderHook(() => useWorklist(ACTIVE), { wrapper });
        const ship = renderHook(() => useTrackingShipment("po-a", "ship-a"), { wrapper });
        await waitFor(() => expect(list.result.current.data?.items.map((row) => row.slug)).toEqual(["po-a", "po-b"]));
        await waitFor(() => expect(ship.result.current.isSuccess).toBe(true));

        // The shipment answers 404 (ambiguous) and the revalidating list answers again with the same rows.
        let resolveList: (value: unknown) => void = () => undefined;
        listMock.mockImplementationOnce(() => new Promise<never>((resolve) => { resolveList = (value) => resolve(value as never); }));
        shipmentMock.mockRejectedValue(new ApiClientError(404, "x"));
        await act(async () => { await ship.result.current.refetch(); });
        await waitFor(() => expect(list.result.current.data?.items.map((row) => row.slug)).toEqual(["po-b"]));
        // The server total stays: it counts the whole worklist, and the pager must still reach the next page. The screen
        // is told that the answer is unconfirmed, so it can hide the count.
        expect(list.result.current.data?.total).toBe(2);
        expect(list.result.current.uncertain).toBe(true);

        // A fresh list read that started after the evidence confirms what the server shows (no other page is cached).
        await act(async () => { resolveList(rows("po-a", "po-b")); });
        await waitFor(() => expect(list.result.current.data?.items.map((row) => row.slug)).toEqual(["po-a", "po-b"]));
        expect(list.result.current.data?.total).toBe(2);
        expect(list.result.current.uncertain).toBe(false);
    });
});

describe("the worklist observer after a stale commit (exact order)", () => {
    test("A is accepted, the PO is denied, B succeeds first, A commits its old row, then the observer of A revalidates and fails with a 503: the row stays hidden", async () => {
        const scope = trackingAuthScopeFromStore(store);
        const current = () => trackingAuthScopeFromStore(store);
        const pageA: QueryPurchaseTrackingDTO = { ...ACTIVE, page: 1 };
        const pageB: QueryPurchaseTrackingDTO = { ...ACTIVE, page: 2 };
        const rows = (page: number, ...slugs: string[]) => ({ items: slugs.map((slug) => ({ slug })), total: 40, page, take: 25, query: page === 1 ? pageA : pageB });
        listMock.mockResolvedValueOnce(rows(1, "po-x"));
        await queryClient.infiniteQuery({ ...listFeed(scope, pageA, current), retry: false });
        listMock.mockResolvedValueOnce(rows(2, "po-y"));
        await queryClient.infiniteQuery({ ...listFeed(scope, pageB, current), retry: false });

        // A is accepted (its answer lists po-a) and its commit waits.
        let release: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        const optionsA = listFeed(scope, pageA, current);
        const gatedA = {
            ...optionsA,
            queryFn: async (context: QueryFunctionContext) => {
                const result = await (optionsA.queryFn as (context: QueryFunctionContext) => Promise<never>)(context);
                await gate;
                return result;
            },
        };
        listMock.mockResolvedValueOnce(rows(1, "po-a"));
        const refetchA = queryClient.infiniteQuery({ ...gatedA, staleTime: 0, retry: false });
        await waitFor(() => expect(listMock).toHaveBeenCalledTimes(3));

        // The PO is denied (ambiguous shipment 404), then B succeeds first.
        shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await queryClient.query({ ...trackingQueries.shipment(scope, "po-a", "ship-x", current), retry: false }).catch(() => undefined);
        listMock.mockResolvedValueOnce(rows(2, "po-z"));
        await queryClient.infiniteQuery({ ...listFeed(scope, pageB, current), staleTime: 0, retry: false });

        // A commits its old row after both.
        release();
        await refetchA.catch(() => undefined);
        expect(slugsOf(listKey(scope, pageA))).toEqual(["po-a"]);

        // The observer of A mounts and revalidates; the answer is held back so the pending state can be checked.
        let failRevalidation: (error: unknown) => void = () => undefined;
        listMock.mockImplementation(() => new Promise<never>((_resolve, reject) => { failRevalidation = reject; }));
        const { result } = renderHook(() => useWorklist(pageA), { wrapper });
        await waitFor(() => expect(listMock).toHaveBeenCalledTimes(5));
        // While the revalidation is pending the old row is already hidden.
        expect(result.current.isError).toBe(false);
        expect(result.current.data?.items.map((row) => row.slug) ?? []).not.toContain("po-a");
        expect(result.current.uncertain).toBe(true);

        // The revalidation fails: still hidden.
        await act(async () => { failRevalidation(new ApiClientError(503, "x")); });
        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(result.current.data?.items.map((row) => row.slug) ?? []).not.toContain("po-a");
        expect(result.current.uncertain).toBe(true);
    });

    test("an active observer of A: a denial arrives while A's cache write is pending and starts the replacement fetch; the stale A commits, B succeeds, the replacement fails with a 503: the row stays hidden throughout", async () => {
        const scope = trackingAuthScopeFromStore(store);
        const current = () => trackingAuthScopeFromStore(store);
        const pageA: QueryPurchaseTrackingDTO = { ...ACTIVE, page: 1 };
        const pageB: QueryPurchaseTrackingDTO = { ...ACTIVE, page: 2 };
        const rows = (page: number, ...slugs: string[]) => ({ items: slugs.map((slug) => ({ slug })), total: 40, page, take: 25, query: page === 1 ? pageA : pageB });
        listMock.mockResolvedValueOnce(rows(1, "po-x"));
        await queryClient.infiniteQuery({ ...listFeed(scope, pageA, current), retry: false });
        listMock.mockResolvedValueOnce(rows(2, "po-y"));
        await queryClient.infiniteQuery({ ...listFeed(scope, pageB, current), retry: false });

        // The denial arrives in the commit of A's answer: the cache write of A is pending (the query function has returned), and
        // the denial moves the epoch, holds the PO and invalidates the active pages, which starts the replacement fetch of A.
        // The screen of A (the hook itself) is the active observer from the start and stays subscribed to the end. The hook
        // builds its options from `trackingQueries.list`; the spy adds the commit hook and an immediate revalidation, and
        // returns the data unchanged.
        let armed = true;
        const realFeed = trackingQueries.historyFeed;
        const listSpy = vi.spyOn(trackingQueries, "historyFeed").mockImplementation((...args) => {
            const options = realFeed(...args);
            if (args[1].search !== "PO-1") return options;
            return {
                ...options,
                ...TRACKING_REVALIDATE,
                retry: false,
                structuralSharing: (_old: unknown, data: unknown) => {
                    if (armed) {
                        armed = false;
                        const key = trackingDeniedKey(scope, trackingListSubject);
                        const list = queryClient.getQueryData<{ denied: boolean; suspect: boolean; epoch: number; held?: string[] }>(key) ?? { denied: false, suspect: false, epoch: 0 };
                        queryClient.setQueryData(key, { ...list, epoch: list.epoch + 1, held: ["po-a"] });
                        void queryClient.invalidateQueries({ queryKey: [...purchaseTrackingKeys.all, scope, "history-feed"], refetchType: "active" });
                    }
                    return data;
                },
            };
        });
        try {
            let failReplacement: (error: unknown) => void = () => undefined;
            listMock.mockResolvedValueOnce(rows(1, "po-a"));
            listMock.mockImplementationOnce(() => new Promise<never>((_resolve, reject) => { failReplacement = reject; }));
            const { result } = renderHook(() => useWorklist(pageA), { wrapper });
            await waitFor(() => expect(listMock).toHaveBeenCalledTimes(4));
            await waitFor(() => expect(queryClient.getQueryData<{ held?: string[] }>(trackingDeniedKey(scope, trackingListSubject))?.held).toEqual(["po-a"]));

            // The stale answer of A was committed after the denial: it carries po-a and must not count as fresh.
            const keyA = listKey(scope, pageA);
            expect(slugsOf(keyA)).toEqual(["po-a"]);
            expect(queryClient.getQueryState(keyA)?.isInvalidated).toBe(true);
            expect(result.current.data?.items.map((row) => row.slug) ?? []).not.toContain("po-a");

            // B succeeds: nothing is released over A's stale row, and the screen still hides it while the replacement is pending.
            listMock.mockResolvedValueOnce(rows(2, "po-z"));
            await queryClient.infiniteQuery({ ...realFeed(scope, feedQueryOf(pageB), current), staleTime: 0, retry: false });
            expect(queryClient.getQueryData<{ held?: string[] }>(trackingDeniedKey(scope, trackingListSubject))?.held).toEqual(["po-a"]);
            expect(listMock).toHaveBeenCalledTimes(5);
            expect(result.current.isError).toBe(false);
            expect(result.current.data?.items.map((row) => row.slug) ?? []).not.toContain("po-a");
            expect(result.current.uncertain).toBe(true);

            // The replacement fails with this exact 503: still hidden, and no other request was made.
            const unavailable = new ApiClientError(503, "x");
            await act(async () => { failReplacement(unavailable); });
            await waitFor(() => expect(result.current.isError).toBe(true));
            expect(result.current.error).toBe(unavailable);
            expect(result.current.data?.items.map((row) => row.slug) ?? []).not.toContain("po-a");
            expect(result.current.uncertain).toBe(true);
            expect(listMock).toHaveBeenCalledTimes(5);
        } finally {
            listSpy.mockRestore();
        }
    });

    test("B confirms a held slug while the stale A is pending; A then commits without that slug and its replacement fails with a 503: the authorized row is shown without another success", async () => {
        const scope = trackingAuthScopeFromStore(store);
        const current = () => trackingAuthScopeFromStore(store);
        const pageA: QueryPurchaseTrackingDTO = { ...ACTIVE, page: 1 };
        const pageB: QueryPurchaseTrackingDTO = { ...ACTIVE, page: 2 };
        const rows = (page: number, ...slugs: string[]) => ({ items: slugs.map((slug) => ({ slug })), total: 40, page, take: 25, query: page === 1 ? pageA : pageB });
        const heldNow = () => queryClient.getQueryData<{ held?: string[] }>(trackingDeniedKey(scope, trackingListSubject))?.held;
        listMock.mockResolvedValueOnce(rows(1, "po-x"));
        await queryClient.infiniteQuery({ ...listFeed(scope, pageA, current), retry: false });
        listMock.mockResolvedValueOnce(rows(2, "po-a", "po-y"));
        await queryClient.infiniteQuery({ ...listFeed(scope, pageB, current), retry: false });

        // A is accepted before the denial (its answer lacks po-a) and its commit waits.
        let release: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        const optionsA = listFeed(scope, pageA, current);
        const gatedA = {
            ...optionsA,
            queryFn: async (context: QueryFunctionContext) => {
                const result = await (optionsA.queryFn as (context: QueryFunctionContext) => Promise<never>)(context);
                await gate;
                return result;
            },
        };
        listMock.mockResolvedValueOnce(rows(1, "po-x"));
        const refetchA = queryClient.infiniteQuery({ ...gatedA, staleTime: 0, retry: false });
        await waitFor(() => expect(listMock).toHaveBeenCalledTimes(3));

        // The PO is denied (ambiguous shipment 404) and held while the older A is pending.
        shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await queryClient.query({ ...trackingQueries.shipment(scope, "po-a", "ship-x", current), retry: false }).catch(() => undefined);
        expect(heldNow()).toEqual(["po-a"]);

        // The screen of B mounts while the hold is active: its invalidated cache still lists po-a, which is hidden. Its
        // revalidation is held back so that the answer can be given later.
        let answerB: (value: unknown) => void = () => undefined;
        listMock.mockImplementationOnce(() => new Promise((resolve) => { answerB = resolve; }));
        const { result } = renderHook(() => useWorklist(pageB), { wrapper });
        await waitFor(() => expect(listMock).toHaveBeenCalledTimes(4));
        expect(result.current.data?.items.map((row) => row.slug)).toEqual(["po-y"]);
        expect(result.current.uncertain).toBe(true);

        // B answers with po-a (authorized): the older A still blocks the release, so the row stays hidden.
        await act(async () => { answerB(rows(2, "po-a", "po-y")); });
        await waitFor(() => expect(queryClient.getQueryState(listKey(scope, pageB))?.isInvalidated).toBe(false));
        expect(heldNow()).toEqual(["po-a"]);
        expect(result.current.data?.items.map((row) => row.slug)).toEqual(["po-y"]);

        // The last older candidate commits without the slug: the same hook shows the row.
        release();
        await refetchA;
        await waitFor(() => expect(result.current.data?.items.map((row) => row.slug)).toEqual(["po-a", "po-y"]));
        expect(heldNow()).toEqual([]);
        expect(result.current.uncertain).toBe(false);

        // A revalidation of A fails with this exact 503: the row stays visible and the error is not swallowed.
        const unavailable = new ApiClientError(503, "x");
        listMock.mockRejectedValueOnce(unavailable);
        await expect(queryClient.infiniteQuery({ ...listFeed(scope, pageA, current), staleTime: 0, retry: false })).rejects.toBe(unavailable);
        expect(heldNow()).toEqual([]);
        expect(result.current.data?.items.map((row) => row.slug)).toEqual(["po-a", "po-y"]);
        expect(listMock).toHaveBeenCalledTimes(5);
    });

    test("a fresh list fetch that fails does not keep every held PO hidden: B's successful answer confirms the slug it lists while no stale candidate holds it", async () => {
        const scope = trackingAuthScopeFromStore(store);
        const current = () => trackingAuthScopeFromStore(store);
        const pageA: QueryPurchaseTrackingDTO = { ...ACTIVE, page: 1 };
        const pageB: QueryPurchaseTrackingDTO = { ...ACTIVE, page: 2 };
        const rows = (page: number, ...slugs: string[]) => ({ items: slugs.map((slug) => ({ slug })), total: 40, page, take: 25, query: page === 1 ? pageA : pageB });
        const heldNow = () => queryClient.getQueryData<{ held?: string[] }>(trackingDeniedKey(scope, trackingListSubject))?.held;
        listMock.mockResolvedValueOnce(rows(1, "po-x"));
        await queryClient.infiniteQuery({ ...listFeed(scope, pageA, current), retry: false });
        listMock.mockResolvedValueOnce(rows(2, "po-y"));
        await queryClient.infiniteQuery({ ...listFeed(scope, pageB, current), retry: false });

        // Two POs are held (the cached pages do not list them).
        const key = trackingDeniedKey(scope, trackingListSubject);
        queryClient.setQueryData(key, { denied: false, suspect: false, epoch: 1, held: ["po-a", "po-b"] });

        // A fresh fetch of A (started after the decision, so it carries the current epoch) is pending and then fails.
        let failA: (error: unknown) => void = () => undefined;
        listMock.mockImplementationOnce(() => new Promise<never>((_resolve, reject) => { failA = reject; }));
        const failing = queryClient.infiniteQuery({ ...listFeed(scope, pageA, current), staleTime: 0, retry: false }).catch(() => undefined);
        await waitFor(() => expect(listMock).toHaveBeenCalledTimes(3));

        // B answers with po-b, authorized: it is released although A's fetch is still pending, and po-a stays held.
        listMock.mockResolvedValueOnce(rows(2, "po-b"));
        await queryClient.infiniteQuery({ ...listFeed(scope, pageB, current), staleTime: 0, retry: false });
        expect(heldNow()).toEqual([]);
        failA(new ApiClientError(503, "x"));
        await failing;
        expect(heldNow()).toEqual([]);
    });
});

describe("an ambiguous shipment 404", () => {
    test("withholds the cached PO detail, revalidates it at once, and shows it again only after a fresh detail read succeeds", async () => {
        detailMock.mockResolvedValue({ slug: "po-a" });
        shipmentMock.mockResolvedValueOnce({ slug: "ship-a" });
        const detail = renderHook(() => useTrackingDetail("po-a"), { wrapper });
        const ship = renderHook(() => useTrackingShipment("po-a", "ship-a"), { wrapper });
        await waitFor(() => expect(detail.result.current.data).toEqual({ slug: "po-a" }));
        await waitFor(() => expect(ship.result.current.isSuccess).toBe(true));
        expect(detailMock).toHaveBeenCalledTimes(1);

        // The shipment read answers 404 and the revalidating PO read fails temporarily: no cached PO data may show.
        shipmentMock.mockRejectedValue(new ApiClientError(404, "x"));
        detailMock.mockRejectedValueOnce(new ApiClientError(503, "x"));
        await act(async () => { await ship.result.current.refetch(); });
        await waitFor(() => expect(detailMock).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(detail.result.current.isError).toBe(true));
        expect(detail.result.current.data).toBeUndefined();
        expect(detail.result.current.error).toMatchObject({ status: 503 });
        // The missing shipment itself stays a plain, specific 404.
        expect(ship.result.current.error).toMatchObject({ status: 404 });

        detailMock.mockResolvedValue({ slug: "po-a" });
        await act(async () => { await detail.result.current.refetch(); });
        await waitFor(() => expect(detail.result.current.data).toEqual({ slug: "po-a" }));
        expect(detail.result.current.isError).toBe(false);
    });
});

describe("account and act-as isolation (AC7, AC20)", () => {
    test("another account never reads the rows cached for the first account", async () => {
        listMock.mockResolvedValueOnce(page("po-of-a"));
        const { result } = renderHook(() => useWorklist(ACTIVE), { wrapper });
        await waitFor(() => expect(result.current.data?.items[0]?.slug).toBe("po-of-a"));

        listMock.mockResolvedValueOnce(page("po-of-b"));
        act(() => { store.set(currentUserAtom, user("b")); });
        expect(result.current.data).toBeUndefined();
        await waitFor(() => expect(result.current.data?.items[0]?.slug).toBe("po-of-b"));
        expect(listMock).toHaveBeenCalledTimes(2);
    });

    test("a change of effective grants for the same account starts from an empty cache", async () => {
        detailMock.mockResolvedValueOnce({ slug: "po-a", capabilities: { can_write: true } });
        const { result } = renderHook(() => useTrackingDetail("po-a"), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        detailMock.mockResolvedValueOnce({ slug: "po-a", capabilities: { can_write: false } });
        act(() => { store.set(currentUserAtom, user("a", ["purchase:tracking:read", "purchase:po:local:read"])); });
        expect(result.current.data).toBeUndefined();
        await waitFor(() => expect(result.current.data).toMatchObject({ capabilities: { can_write: false } }));
    });

    test("a result that finishes after the identity changed is not shown to the new identity", async () => {
        let resolveOld: (value: unknown) => void = () => undefined;
        listMock.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }));
        const { result } = renderHook(() => useWorklist(ACTIVE), { wrapper });
        await waitFor(() => expect(listMock).toHaveBeenCalledTimes(1));

        listMock.mockResolvedValueOnce(page("po-of-b"));
        act(() => { store.set(currentUserAtom, user("b")); });
        await waitFor(() => expect(result.current.data?.items[0]?.slug).toBe("po-of-b"));

        await act(async () => { resolveOld(page("po-of-a")); });
        expect(result.current.data?.items[0]?.slug).toBe("po-of-b");
    });

    const SESSION = { id: "s1" } as never;

    const listKeyOf = (scope: string) => listKey(scope, ACTIVE);

    test("beginning act-as from a populated scope hides the own rows at once, while the acted-as refetch is pending, and the new key owns the visible rows", async () => {
        listMock.mockResolvedValueOnce(page("po-of-own"));
        const { result } = renderHook(() => useWorklist(ACTIVE), { wrapper });
        await waitFor(() => expect(result.current.data?.items[0]?.slug).toBe("po-of-own"));
        const ownScope = trackingAuthScopeFromStore(store);
        expect(queryClient.getQueryData(listKeyOf(ownScope))).toMatchObject({ pages: [{ items: [{ slug: "po-of-own" }] }] });

        let resolveTarget: (value: unknown) => void = () => undefined;
        listMock.mockImplementationOnce(() => new Promise((resolve) => { resolveTarget = resolve; }));
        act(() => { store.set(beginActAsAtom, { user: user("target"), token: "act-as-token", session: SESSION }); });
        const targetScope = trackingAuthScopeFromStore(store);
        expect(targetScope).not.toBe(ownScope);

        // The target's request is still pending: nothing of the own account is visible, and the own key is gone.
        await waitFor(() => expect(listMock).toHaveBeenCalledTimes(2));
        expect(result.current.data).toBeUndefined();
        expect(result.current.isPending).toBe(true);
        // The observer moved to the target's key; the removal of the own key belongs to the layout cleanup (use.tracking-scope.test).
        expect(queryClient.getQueryState(listKeyOf(targetScope))?.fetchStatus).toBe("fetching");

        await act(async () => { resolveTarget(page("po-of-target")); });
        await waitFor(() => expect(result.current.data?.items[0]?.slug).toBe("po-of-target"));
        expect(queryClient.getQueryData(listKeyOf(targetScope))).toMatchObject({ pages: [{ items: [{ slug: "po-of-target" }] }] });
    });

    test("ending act-as from a populated scope hides the acted-as rows at once, while the own refetch is pending, and the own key owns the visible rows", async () => {
        store.set(beginActAsAtom, { user: user("target"), token: "act-as-token", session: SESSION });
        const targetScope = trackingAuthScopeFromStore(store);
        listMock.mockResolvedValueOnce(page("po-of-target"));
        const { result } = renderHook(() => useWorklist(ACTIVE), { wrapper });
        await waitFor(() => expect(result.current.data?.items[0]?.slug).toBe("po-of-target"));

        let resolveOwn: (value: unknown) => void = () => undefined;
        listMock.mockImplementationOnce(() => new Promise((resolve) => { resolveOwn = resolve; }));
        act(() => { store.set(endActAsAtom); });
        const ownScope = trackingAuthScopeFromStore(store);
        expect(ownScope).not.toBe(targetScope);

        await waitFor(() => expect(listMock).toHaveBeenCalledTimes(2));
        expect(result.current.data).toBeUndefined();
        expect(result.current.isPending).toBe(true);
        expect(queryClient.getQueryState(listKeyOf(ownScope))?.fetchStatus).toBe("fetching");

        await act(async () => { resolveOwn(page("po-of-own")); });
        await waitFor(() => expect(result.current.data?.items[0]?.slug).toBe("po-of-own"));
        expect(queryClient.getQueryData(listKeyOf(ownScope))).toMatchObject({ pages: [{ items: [{ slug: "po-of-own" }] }] });
    });

    test("a response of the previous identity that arrives late is not shown and is not cached under the new key", async () => {
        let resolveOwn: (value: unknown) => void = () => undefined;
        listMock.mockImplementationOnce(() => new Promise((resolve) => { resolveOwn = resolve; }));
        const { result } = renderHook(() => useWorklist(ACTIVE), { wrapper });
        await waitFor(() => expect(listMock).toHaveBeenCalledTimes(1));
        listMock.mockResolvedValueOnce(page("po-of-target"));
        act(() => { store.set(beginActAsAtom, { user: user("target"), token: "act-as-token", session: SESSION }); });
        await waitFor(() => expect(result.current.data?.items[0]?.slug).toBe("po-of-target"));
        await act(async () => { resolveOwn(page("po-of-own")); });
        expect(result.current.data?.items[0]?.slug).toBe("po-of-target");
    });

    test("a changed list filter or PO shows no rows of the previous request", async () => {
        listMock.mockResolvedValueOnce(page("active-po"));
        const { result, rerender } = renderHook(({ query }) => useWorklist(query), { wrapper, initialProps: { query: ACTIVE as QueryPurchaseTrackingDTO } });
        await waitFor(() => expect(result.current.data?.items[0]?.slug).toBe("active-po"));
        listMock.mockImplementationOnce(() => new Promise(() => undefined));
        rerender({ query: { ...ACTIVE, tab: "history" as const } });
        expect(result.current.data).toBeUndefined();
        expect(result.current.isPlaceholderData).toBe(false);
    });
});

describe("re-entry after an external PO change (AC9, AC39)", () => {
    const scopeNow = () => trackingAuthScopeFromStore(store);

    test("route entry revalidates the PO detail inside the stale window and the mounted page shows the update", async () => {
        detailMock.mockResolvedValueOnce({ slug: "po-a", status: "RECEIVED" });
        // First entry: the loader fetches, then the page mounts inside the stale window without a second request.
        await queryClient.query({ ...trackingQueries.detail(scopeNow(), "po-a"), ...TRACKING_REVALIDATE });
        const { result } = renderHook(() => useTrackingDetail("po-a"), { wrapper });
        expect(result.current.data).toMatchObject({ status: "RECEIVED" });
        expect(detailMock).toHaveBeenCalledTimes(1);

        // A receipt reversal happens elsewhere. Entering the route again, still inside the window, reads the server.
        detailMock.mockResolvedValueOnce({ slug: "po-a", status: "PARTIALLY_RECEIVED" });
        await act(async () => { await queryClient.query({ ...trackingQueries.detail(scopeNow(), "po-a"), ...TRACKING_REVALIDATE }); });
        expect(detailMock).toHaveBeenCalledTimes(2);
        await waitFor(() => expect(result.current.data).toMatchObject({ status: "PARTIALLY_RECEIVED" }));
    });

    test("route entry revalidates the list inside the stale window", async () => {
        listMock.mockResolvedValueOnce(page("po-old"));
        await queryClient.infiniteQuery({ ...listFeed(scopeNow(), ACTIVE), ...TRACKING_REVALIDATE });
        const { result } = renderHook(() => useWorklist(ACTIVE), { wrapper });
        expect(listMock).toHaveBeenCalledTimes(1);
        expect(result.current.data?.items[0]?.slug).toBe("po-old");

        listMock.mockResolvedValueOnce(page("po-returned-to-active"));
        await act(async () => { await queryClient.infiniteQuery({ ...listFeed(scopeNow(), ACTIVE), ...TRACKING_REVALIDATE }); });
        await waitFor(() => expect(result.current.data?.items[0]?.slug).toBe("po-returned-to-active"));
        expect(listMock).toHaveBeenCalledTimes(2);
    });

    test("mounting the page again inside the window does not send a second request by itself", async () => {
        detailMock.mockResolvedValue({ slug: "po-a" });
        const first = renderHook(() => useTrackingDetail("po-a"), { wrapper });
        await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
        renderHook(() => useTrackingDetail("po-a"), { wrapper });
        expect(detailMock).toHaveBeenCalledTimes(1);
    });
});

describe("the three feeds hide the rows of a PO with uncertain access (F1)", () => {
    type FeedRow = { slug?: string; po?: { slug: string }; po_item_slug?: string };
    const cases = [
        ["production", () => useTrackingProductionFeed({}), productionItemsMock, (slug: string): FeedRow => ({ po: { slug }, po_item_slug: `${slug}-item` })],
        ["delivery", () => useTrackingDeliveryFeed({ tab: "all" }), deliveriesMock, (slug: string): FeedRow => ({ slug: `ship-${slug}`, po: { slug } })],
        ["history", () => useTrackingHistoryFeed({ tab: "history" }), listMock, (slug: string): FeedRow => ({ slug })],
    ] as const;

    test.each(cases)("%s feed: the PO row is hidden while access is uncertain (the server total stays), and shown after a fresh authorized read", async (_name, hook, mock, rowOf) => {
        const answer = { items: [rowOf("po-a"), rowOf("po-b")], total: 2, page: 1, take: 50 };
        mock.mockResolvedValue(answer);
        detailMock.mockResolvedValue({ slug: "po-a" });
        shipmentMock.mockResolvedValueOnce({ slug: "ship-a" });
        // The three hooks return the same shape; the union of their page types is only noise for the test.
        const feed = renderHook(hook as unknown as () => ReturnType<typeof useTrackingHistoryFeed>, { wrapper });
        const ship = renderHook(() => useTrackingShipment("po-a", "ship-a"), { wrapper });
        const poSlugs = () => (feed.result.current.data?.pages ?? []).flatMap((entry) => (entry.items as FeedRow[]).map((row) => row.po?.slug ?? row.slug));
        await waitFor(() => expect(poSlugs()).toEqual(["po-a", "po-b"]));
        await waitFor(() => expect(ship.result.current.isSuccess).toBe(true));

        // The shipment answers 404 (ambiguous) and the revalidating feed read is still pending.
        let resolveFeed: (value: unknown) => void = () => undefined;
        mock.mockImplementationOnce(() => new Promise<never>((resolve) => { resolveFeed = (value) => resolve(value as never); }));
        shipmentMock.mockRejectedValue(new ApiClientError(404, "x"));
        await act(async () => { await ship.result.current.refetch(); });
        await waitFor(() => expect(poSlugs()).toEqual(["po-b"]));
        expect(feed.result.current.data?.pages[0]?.total).toBe(2);
        expect(feed.result.current.uncertain).toBe(true);

        // A feed read that started after the evidence confirms what the server shows.
        await act(async () => { resolveFeed(answer); });
        await waitFor(() => expect(poSlugs()).toEqual(["po-a", "po-b"]));
        expect(feed.result.current.uncertain).toBe(false);
    });

    test("a terminal error of a feed hides every cached page, like the worklist did", async () => {
        productionItemsMock.mockResolvedValueOnce({ items: [{ po: { slug: "po-a" }, po_item_slug: "i" }], total: 1, page: 1, take: 50 });
        const feed = renderHook(() => useTrackingProductionFeed({}), { wrapper });
        await waitFor(() => expect(feed.result.current.data?.pages).toHaveLength(1));
        productionItemsMock.mockRejectedValueOnce(new ApiClientError(403, "x"));
        await act(async () => { await feed.result.current.refetch(); });
        await waitFor(() => expect(feed.result.current.isError).toBe(true));
        expect(feed.result.current.data).toBeUndefined();
    });
});

describe("S3 feed hooks (BR28, AC34)", () => {
    const feedPage = (page: number, total: number) => ({ items: [{ po_item_slug: `item-${page}` }], total, page, take: 50 });

    test("useTrackingProductionFeed reads page 1 with take 50, then page 2 on fetchNextPage (the sentinel), and no page 3 at the end", async () => {
        productionItemsMock.mockResolvedValueOnce(feedPage(1, 120)).mockResolvedValueOnce(feedPage(2, 120));
        const { result } = renderHook(() => useTrackingProductionFeed({ category: "LOCAL" }), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(productionItemsMock.mock.calls).toEqual([[{ category: "LOCAL", page: 1, take: 50 }, expect.any(Function)]]);
        expect(result.current.hasNextPage).toBe(true);
        // Query tracks the props a component reads: reading `data` first makes the second page re-render the hook.
        expect(result.current.data?.pages).toHaveLength(1);
        await act(async () => { await result.current.fetchNextPage(); });
        await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));
        expect(productionItemsMock.mock.calls.map((call) => (call[0] as { page: number }).page)).toEqual([1, 2]);
        expect(result.current.hasNextPage).toBe(true);
    });

    test("useTrackingProductionFeed has no next page when the first page holds every row", async () => {
        productionItemsMock.mockResolvedValueOnce(feedPage(1, 30));
        const { result } = renderHook(() => useTrackingProductionFeed({}), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(result.current.hasNextPage).toBe(false);
    });

    test("useTrackingDeliveryFeed sends the tab, and useTrackingHistoryFeed reads the history tab (infinite since S3)", async () => {
        deliveriesMock.mockResolvedValueOnce(feedPage(1, 1));
        listMock.mockResolvedValueOnce(feedPage(1, 1));
        const delivery = renderHook(() => useTrackingDeliveryFeed({ tab: "all", search: "BL" }), { wrapper });
        const history = renderHook(() => useTrackingHistoryFeed({ tab: "history", status: "CANCELLED" }), { wrapper });
        await waitFor(() => expect(delivery.result.current.isSuccess && history.result.current.isSuccess).toBe(true));
        expect(deliveriesMock.mock.calls).toEqual([[{ tab: "all", search: "BL", page: 1, take: 50 }, expect.any(Function)]]);
        expect(listMock.mock.calls).toEqual([[{ tab: "history", status: "CANCELLED", page: 1, take: 50 }, expect.any(Function)]]);
    });

    test("a feed is read again for another identity: the account scope is part of the key", async () => {
        productionItemsMock.mockResolvedValue(feedPage(1, 1));
        const { result } = renderHook(() => useTrackingProductionFeed({}), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        const scopeA = trackingAuthScopeFromStore(store);
        act(() => { store.set(currentUserAtom, user("b")); });
        await waitFor(() => expect(productionItemsMock).toHaveBeenCalledTimes(2));
        expect(trackingAuthScopeFromStore(store)).not.toBe(scopeA);
        expect(queryClient.getQueryCache().findAll({ queryKey: ["purchase-tracking", scopeA, "production-items"] })).toHaveLength(1);
    });

    test("a production save invalidates the production feed, which loads again (AC36)", async () => {
        productionItemsMock.mockResolvedValue(feedPage(1, 1));
        setProductionMock.mockResolvedValueOnce({ revision: 1 });
        const feed = renderHook(() => useTrackingProductionFeed({}), { wrapper });
        await waitFor(() => expect(feed.result.current.isSuccess).toBe(true));
        const save = renderHook(() => useFormTrackingProduction(), { wrapper });
        await act(() => save.result.current.mutateAsync({ poSlug: "po-a", poItemSlug: "item-a", body: { expected_revision: 0, stage: "WAITING" as const } }));
        await waitFor(() => expect(productionItemsMock).toHaveBeenCalledTimes(2));
    });
});

describe("useFormTrackingProduction", () => {
    const body ={ expected_revision: 0, stage: "WAITING" as const };
    const vars = { poSlug: "po-a", poItemSlug: "item-a", body };

    test("sends a lazily created key and invalidates all tracking queries on success", async () => {
        const uuid = vi.spyOn(crypto, "randomUUID");
        setProductionMock.mockResolvedValueOnce({ revision: 1 });
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useFormTrackingProduction(), { wrapper });
        renderHook(() => useFormTrackingProduction(), { wrapper });
        expect(uuid).not.toHaveBeenCalled();
        await act(() => result.current.mutateAsync(vars));
        expect(uuid).toHaveBeenCalledTimes(1);
        expect(setProductionMock.mock.calls).toEqual([["po-a", "item-a", { ...body, idempotency_key: expect.stringMatching(KEY_PATTERN) }]]);
        expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: purchaseTrackingKeys.all }));
    });

    test("does not create a key on re-render", () => {
        const uuid = vi.spyOn(crypto, "randomUUID");
        const { rerender } = renderHook(() => useFormTrackingProduction(), { wrapper });
        rerender();
        rerender();
        expect(uuid).not.toHaveBeenCalled();
    });

    test("reuses the key for a retry of the same payload after a network error", async () => {
        setProductionMock.mockRejectedValueOnce(new ApiClientError(0, "Network"));
        setProductionMock.mockResolvedValueOnce({ revision: 1 });
        const { result } = renderHook(() => useFormTrackingProduction(), { wrapper });
        await act(async () => { await result.current.mutateAsync(vars).catch(() => undefined); });
        await act(() => result.current.mutateAsync(vars));
        const keys = keysOf(setProductionMock, 2);
        expect(keys).toHaveLength(2);
        expect(keys[0]).toBe(keys[1]);
    });

    test("keeps the key after a failed save with unchanged input, and rotates it when the revision changes", async () => {
        setProductionMock.mockRejectedValue(new ApiClientError(500, "Gagal"));
        const { result } = renderHook(() => useFormTrackingProduction(), { wrapper });
        await act(async () => { await result.current.mutateAsync(vars).catch(() => undefined); });
        await act(async () => { await result.current.mutateAsync(vars).catch(() => undefined); });
        await act(async () => { await result.current.mutateAsync({ ...vars, body: { ...body, expected_revision: 1 } }).catch(() => undefined); });
        const keys = keysOf(setProductionMock, 2);
        expect(keys[0]).toBe(keys[1]);
        expect(keys[2]).not.toBe(keys[1]);
    });

    test("uses a new key when the payload changes", async () => {
        setProductionMock.mockRejectedValueOnce(new ApiClientError(500, "Gagal"));
        setProductionMock.mockResolvedValueOnce({ revision: 1 });
        const { result } = renderHook(() => useFormTrackingProduction(), { wrapper });
        await act(async () => { await result.current.mutateAsync(vars).catch(() => undefined); });
        await act(() => result.current.mutateAsync({ ...vars, body: { ...body, stage: "IN_PRODUCTION" } }));
        const keys = keysOf(setProductionMock, 2);
        expect(keys[0]).not.toBe(keys[1]);
    });

    test("renews the key after success", async () => {
        setProductionMock.mockResolvedValue({ revision: 1 });
        const { result } = renderHook(() => useFormTrackingProduction(), { wrapper });
        await act(() => result.current.mutateAsync(vars));
        await act(() => result.current.mutateAsync(vars));
        const keys = keysOf(setProductionMock, 2);
        expect(keys[0]).not.toBe(keys[1]);
    });

    test("renews the key after IDEMPOTENCY_CONFLICT", async () => {
        setProductionMock.mockRejectedValueOnce(new ApiClientError(409, "Konflik", { success: false, code: "IDEMPOTENCY_CONFLICT" }));
        setProductionMock.mockResolvedValueOnce({ revision: 1 });
        const { result } = renderHook(() => useFormTrackingProduction(), { wrapper });
        await act(async () => { await result.current.mutateAsync(vars).catch(() => undefined); });
        await act(() => result.current.mutateAsync(vars));
        const keys = keysOf(setProductionMock, 2);
        expect(keys[0]).not.toBe(keys[1]);
    });

    test("keeps the cache untouched on STALE_VERSION so the attempted input stays on screen", async () => {
        setProductionMock.mockRejectedValueOnce(new ApiClientError(409, "Stale", { success: false, code: "STALE_VERSION" }));
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useFormTrackingProduction(), { wrapper });
        await act(async () => { await result.current.mutateAsync(vars).catch(() => undefined); });
        expect(invalidate).not.toHaveBeenCalled();
    });

    test("an older command that finishes after a newer one started does not release the newer key", async () => {
        let resolveA: (value: unknown) => void = () => undefined;
        setProductionMock.mockImplementationOnce(() => new Promise((resolve) => { resolveA = resolve; }));
        setProductionMock.mockRejectedValueOnce(new ApiClientError(0, "Network"));
        setProductionMock.mockResolvedValueOnce({ revision: 2 });
        const { result } = renderHook(() => useFormTrackingProduction(), { wrapper });
        const a = { ...vars, body: { ...body, stage: "WAITING" as const } };
        const b = { ...vars, body: { ...body, stage: "IN_PRODUCTION" as const } };
        let pendingA: Promise<unknown> = Promise.resolve();
        act(() => { pendingA = result.current.mutateAsync(a).catch(() => undefined); });
        await act(async () => { await result.current.mutateAsync(b).catch(() => undefined); });
        await act(async () => { resolveA({ revision: 1 }); await pendingA; });
        await act(() => result.current.mutateAsync(b));
        const keys = keysOf(setProductionMock, 2);
        expect(keys).toHaveLength(3);
        expect(keys[0]).not.toBe(keys[1]);
        // B was sent twice with the same payload: the retry keeps B's key although A succeeded in between.
        expect(keys[2]).toBe(keys[1]);
    });
});

describe("useFormTrackingShipment", () => {
    const createBody = { transport_method: "SEA", items: [{ po_item_slug: "item-a", quantity: 5 }] };
    const updateVars = { poSlug: "po-a", shipmentSlug: "ship-a", body: { expected_revision: 1, eta_date: "2026-12-01" } };

    const useShipmentHook = (shipmentSlug?: string) => {
        useTrackingDetail("po-a");
        useTrackingShipments("po-a", { page: 1, take: 10 });
        useTrackingChanges("po-a", { page: 1, take: 25 });
        useTrackingShipment("po-a", shipmentSlug);
        const slot = useCommandAttemptSlot<TrackingShipmentCommandAttempt["payload"], string, TrackingShipmentCommandAttempt["target"]>();
        return { ...useFormTrackingShipment({ poSlug: "po-a", shipmentSlug, slot }), pendingAttempt: slot.attempt, slot };
    };

    const actAsPayload = {
        user: user("target"),
        token: "act-as-token",
        session: {
            target: { id: "123e4567-e89b-12d3-a456-426614174000", email: "target@test.local", name: "Target" },
            started_at: new Date("2026-11-25T00:00:00Z"),
            expires_at: new Date("2026-11-25T01:00:00Z"),
        },
    };

    test("a bodyful validation rejection is a confirmed failure", async () => {
        createShipmentMock.mockRejectedValueOnce(new ApiClientError(422, "Kuantitas tidak valid", { success: false, code: "VALIDATION_ERROR" }));
        const { result } = renderHook(() => useShipmentHook(), { wrapper });
        await act(async () => { await result.current.create.submit({ poSlug: "po-a", body: createBody }).catch(() => undefined); });
        expect(result.current.create.status).toBe("failure");
        expect(result.current.create.canResend).toBe(false);
    });

    test("reuses a key after a confirmed failure, rotates for changed input, and resets it after success", async () => {
        createShipmentMock
            .mockRejectedValueOnce(new ApiClientError(422, "Kuantitas tidak valid", { code: "VALIDATION_ERROR" }))
            .mockRejectedValueOnce(new ApiClientError(422, "Kuantitas tidak valid", { code: "VALIDATION_ERROR" }))
            .mockResolvedValueOnce({ slug: "ship-a" })
            .mockResolvedValueOnce({ slug: "ship-b" });
        const { result } = renderHook(() => useShipmentHook(), { wrapper });
        const first = { poSlug: "po-a", body: createBody };
        const changed = { poSlug: "po-a", body: { ...createBody, reference: "AWB-2" } };
        // A confirmed rejection of the first send is held by the slot until a sheet has shown it; the key stays.
        const showRejection = () => act(() => { const failure = result.current.create.firstSendFailure; expect(result.current.create.acknowledge(failure?.key ?? "none")).toBe(true); });
        await act(async () => { await result.current.create.submit(first).catch(() => undefined); });
        showRejection();
        await act(async () => { await result.current.create.submit(first).catch(() => undefined); });
        showRejection();
        await act(async () => { await result.current.create.submit(changed); });
        await act(async () => { await result.current.create.submit(changed); });

        // Four sends, a valid UUID in every body: K1 reused after the first failure, K2 for the changed input, K3 after success.
        expect(createShipmentMock).toHaveBeenCalledTimes(4);
        const keys = keysOf(createShipmentMock, 1);
        for (const key of keys) expect(key).toMatch(KEY_PATTERN);
        expect(keys[0]).toBe(keys[1]);
        expect(keys[2]).not.toBe(keys[1]);
        expect(keys[3]).not.toBe(keys[2]);
        expect(new Set(keys).size).toBe(3);
    });

    test("does not refetch tracking reads after a confirmed STALE_VERSION failure", async () => {
        const { result } = renderHook(() => useShipmentHook("ship-a"), { wrapper });
        await waitFor(() => expect(detailMock).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(shipmentsMock).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(changesMock).toHaveBeenCalledTimes(1));
        updateShipmentMock.mockRejectedValueOnce(new ApiClientError(409, "Data sudah berubah", { code: "STALE_VERSION" }));
        await act(async () => { await result.current.update.submit(updateVars).catch(() => undefined); });

        expect(updateShipmentMock).toHaveBeenCalledTimes(1);
        expect(detailMock).toHaveBeenCalledTimes(1);
        expect(shipmentMock).toHaveBeenCalledTimes(1);
        expect(shipmentsMock).toHaveBeenCalledTimes(1);
        expect(changesMock).toHaveBeenCalledTimes(1);
        // Nothing is invalidated either: the stale form stays on the data it was built on until the user reloads.
        for (const key of [
            purchaseTrackingKeys.detail(trackingAuthScopeFromStore(store), "po-a"),
            purchaseTrackingKeys.shipment(trackingAuthScopeFromStore(store), "po-a", "ship-a"),
        ]) expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);
    });

    test("reads shipment refresh targets at commit time and invalidates other tracking queries without refetching them", async () => {
        listMock.mockResolvedValue(page("po-a"));
        const list = renderHook(() => useWorklist(ACTIVE), { wrapper });
        const shipmentHook = renderHook(() => useShipmentHook("ship-a"), { wrapper });
        await waitFor(() => expect(list.result.current.isSuccess).toBe(true));
        await waitFor(() => expect(detailMock).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(shipmentsMock).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(changesMock).toHaveBeenCalledTimes(1));
        const laterPage = renderHook(() => useTrackingShipments("po-a", { page: 2, take: 10 }), { wrapper });
        await waitFor(() => expect(laterPage.result.current.isSuccess).toBe(true));
        updateShipmentMock.mockResolvedValueOnce({ slug: "ship-a", revision: 2 });

        await act(async () => { await shipmentHook.result.current.update.submit(updateVars); });
        await waitFor(() => expect(shipmentHook.result.current.update.status).toBe("success"));

        expect(changesMock).toHaveBeenCalledTimes(2);
        expect(shipmentsMock).toHaveBeenCalledTimes(4);
        expect(listMock).toHaveBeenCalledTimes(1);
        expect(queryClient.getQueryState(listKey(trackingAuthScopeFromStore(store), ACTIVE))?.isInvalidated).toBe(true);
    });

    test("a confirmed edit reports fresh when the sheet closes (its shipment read unmounts) while the refresh runs", async () => {
        const onRefreshResult = vi.fn();
        const readers = renderHook(() => {
            useTrackingDetail("po-a");
            useTrackingShipments("po-a", { page: 1, take: 10 });
            useTrackingChanges("po-a", { page: 1, take: 25 });
        }, { wrapper });
        // The sheet owns the shipment read: closing it after a save unmounts the only observer of that read.
        const sheetRead = renderHook(() => useTrackingShipment("po-a", "ship-a"), { wrapper });
        const command = renderHook(() => {
            const slot = useCommandAttemptSlot<TrackingShipmentCommandAttempt["payload"], string, TrackingShipmentCommandAttempt["target"]>();
            return useFormTrackingShipment({ poSlug: "po-a", shipmentSlug: "ship-a", slot, onRefreshResult });
        }, { wrapper });
        await waitFor(() => expect(shipmentMock).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(changesMock).toHaveBeenCalledTimes(1));
        updateShipmentMock.mockResolvedValueOnce({ slug: "ship-a", revision: 2 });
        // The refresh read of the shipment answers after the sheet has closed.
        shipmentMock.mockImplementationOnce(() => new Promise((resolve) => setTimeout(() => resolve({ slug: "ship-a", revision: 2 }), 150)));
        const shipmentKey = purchaseTrackingKeys.shipment(trackingAuthScopeFromStore(store), "po-a", "ship-a");

        await act(async () => { await command.result.current.update.submit(updateVars); });
        // The sheet unmounts a moment after the save, while the shipment refresh read is still in flight.
        await waitFor(() => expect(changesMock).toHaveBeenCalledTimes(2));
        sheetRead.unmount();
        command.unmount();
        await waitFor(() => expect(onRefreshResult).toHaveBeenCalled());

        expect(onRefreshResult).toHaveBeenCalledWith(true);
        expect(command.result.current.update.status).toBe("success");
        // The shipment read leaves with its sheet and is read again by the next one.
        expect(queryClient.getQueryState(shipmentKey)).toBeUndefined();
        readers.unmount();
    });

    test("a confirmed save refreshes the PO and the QC incoming caches: it can create an incoming (AC2)", async () => {
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useShipmentHook(), { wrapper });
        createShipmentMock.mockResolvedValueOnce({ slug: "ship-a", revision: 1, incoming_created: true });

        await act(async () => { await result.current.create.submit({ poSlug: "po-a", body: createBody }); });
        await waitFor(() => expect(result.current.create.status).toBe("success"));

        expect(invalidate).toHaveBeenCalledWith({ queryKey: purchasePoKeys.all, type: "all" });
        expect(invalidate).toHaveBeenCalledWith({ queryKey: qcIncomingKeys.all, type: "all" });
    });

    test("a current-user identity change before resend drops the pilot attempt without another service call", async () => {
        createShipmentMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")));
        const { result } = renderHook(() => useShipmentHook(), { wrapper });
        await act(async () => { await result.current.create.submit({ poSlug: "po-a", body: createBody }).catch(() => undefined); });
        expect(result.current.pendingAttempt).not.toBeNull();

        act(() => store.set(currentUserAtom, user("b")));
        await waitFor(() => expect(result.current.pendingAttempt).toBeNull());
        await act(async () => { await result.current.create.resend(); });

        expect(createShipmentMock).toHaveBeenCalledTimes(1);
        expect(result.current.create.canResend).toBe(false);
    });

    test("an act-as identity change while resend is paused offline sends no second command", async () => {
        updateShipmentMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")));
        const { result } = renderHook(() => useShipmentHook("ship-a"), { wrapper });
        await act(async () => { await result.current.update.submit(updateVars).catch(() => undefined); });
        onlineManager.setOnline(false);
        let resend: Promise<unknown> | undefined;
        await act(async () => { resend = result.current.update.resend(); await Promise.resolve(); });
        // The resend really waits offline before the identity changes: its mutation is paused and nothing was sent.
        await waitFor(() => expect(queryClient.getMutationCache().getAll().at(-1)?.state.isPaused).toBe(true));
        expect(updateShipmentMock).toHaveBeenCalledTimes(1);
        act(() => store.set(beginActAsAtom, actAsPayload));
        onlineManager.setOnline(true);
        await act(async () => { await resend?.catch(() => undefined); });

        expect(updateShipmentMock).toHaveBeenCalledTimes(1);
        expect(result.current.pendingAttempt).toBeNull();
    });

    test("a 429 resend keeps a changed payload blocked in the tracking pilot", async () => {
        createShipmentMock
            .mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")))
            .mockRejectedValueOnce(new ApiClientError(429, "Terlalu banyak permintaan", { code: "TOO_MANY_REQUESTS" }));
        const { result } = renderHook(() => useShipmentHook(), { wrapper });
        await act(async () => { await result.current.create.submit({ poSlug: "po-a", body: createBody }).catch(() => undefined); });
        await act(async () => { await result.current.create.resend().catch(() => undefined); });
        const changed = { poSlug: "po-a", body: { ...createBody, reference: "AWB-2" } };
        await act(async () => { expect(await result.current.create.submit(changed)).toMatchObject({ sent: false }); });

        expect(result.current.create.status).toBe("uncertain");
        expect(createShipmentMock).toHaveBeenCalledTimes(2);
    });

    test("a confirmed save whose refresh is paused offline reports refresh-failed", async () => {
        createShipmentMock.mockImplementationOnce(async () => {
            onlineManager.setOnline(false);
            return { slug: "ship-a" };
        });
        const { result } = renderHook(() => useShipmentHook(), { wrapper });
        const detailKey = purchaseTrackingKeys.detail(trackingAuthScopeFromStore(store), "po-a");
        // The target reads hold data before the commit, so the paused refetch is the only thing that can fail the refresh.
        await waitFor(() => expect(queryClient.getQueryState(detailKey)?.status).toBe("success"));

        await act(async () => { await result.current.create.submit({ poSlug: "po-a", body: createBody }); });
        await waitFor(() => expect(result.current.create.status).toBe("refresh-failed"));
        expect(queryClient.getQueryState(detailKey)?.fetchStatus).toBe("paused");
        expect(result.current.pendingAttempt).toBeNull();
        onlineManager.setOnline(true);
    });

    test("M4: a history read that started before the save is replaced by a new request after it", async () => {
        let releaseFirst: (value: unknown) => void = () => undefined;
        changesMock.mockReset();
        changesMock
            .mockImplementationOnce(() => new Promise((resolve) => { releaseFirst = resolve; }))
            .mockResolvedValue({ items: [{ slug: "after-save" }], total: 1, page: 1, take: 25 });
        updateShipmentMock.mockResolvedValueOnce({ slug: "ship-a", revision: 2 });
        const { result } = renderHook(() => useShipmentHook("ship-a"), { wrapper });
        await waitFor(() => expect(changesMock).toHaveBeenCalledTimes(1));

        await act(async () => { await result.current.update.submit(updateVars); });
        await waitFor(() => expect(changesMock).toHaveBeenCalledTimes(2));
        await act(async () => { releaseFirst({ items: [], total: 0, page: 1, take: 25 }); });
        await waitFor(() => expect(result.current.update.status).toBe("success"));

        const changesKey = purchaseTrackingKeys.changes(trackingAuthScopeFromStore(store), "po-a", { page: 1, take: 25 });
        expect(queryClient.getQueryData(changesKey)).toMatchObject({ items: [{ slug: "after-save" }] });
    });

    test("R3-M2: Periksa Data twice while offline, with target reads that have no data yet, raises no unhandled rejection", async () => {
        const unhandled = vi.fn();
        process.on("unhandledRejection", unhandled);
        try {
            onlineManager.setOnline(false);
            const { result, unmount } = renderHook(() => useShipmentHook("ship-a"), { wrapper });
            const detailKey = purchaseTrackingKeys.detail(trackingAuthScopeFromStore(store), "po-a");
            await waitFor(() => expect(queryClient.getQueryState(detailKey)?.fetchStatus).toBe("paused"));
            const detailQuery = queryClient.getQueryCache().find({ queryKey: detailKey, exact: true });
            if (!detailQuery) throw new Error("The detail read is not in the cache.");
            const mountFetch = detailQuery.promise;
            expect(mountFetch).toBeDefined();

            // The first check cancels the paused fetch of the mount and starts its own. It ends while that waits for
            // the network, and the target read still has no data.
            await act(async () => { expect(await result.current.update.checkData()).toBe(false); });
            const firstCheckFetch = detailQuery.promise;
            expect(firstCheckFetch).toBeDefined();
            expect(firstCheckFetch).not.toBe(mountFetch);
            expect(queryClient.getQueryState(detailKey)).toMatchObject({ fetchStatus: "paused", data: undefined });

            // Only now the second check starts. It cancels the paused fetch of the first and starts another.
            await act(async () => { expect(await result.current.update.checkData()).toBe(false); });
            const secondCheckFetch = detailQuery.promise;
            expect(secondCheckFetch).toBeDefined();
            expect(secondCheckFetch).not.toBe(firstCheckFetch);

            // The device goes online: the fetch of the second check ends, which the query state shows.
            onlineManager.setOnline(true);
            await waitFor(() => expect(queryClient.getQueryState(detailKey)).toMatchObject({ fetchStatus: "idle", status: "success" }));
            expect(queryClient.getQueryState(detailKey)?.dataUpdateCount).toBe(1);
            unmount();
            // Unhandled rejections are reported when the current task ends.
            await new Promise((resolve) => setTimeout(resolve, 0));

            expect(unhandled).not.toHaveBeenCalled();
        } finally {
            process.off("unhandledRejection", unhandled);
            onlineManager.setOnline(true);
        }
    });

    test("M3: Periksa Data does not fail when only the history read fails, and reads the shipment on edit", async () => {
        updateShipmentMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")));
        const { result } = renderHook(() => useShipmentHook("ship-a"), { wrapper });
        await waitFor(() => expect(changesMock).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(shipmentMock).toHaveBeenCalledTimes(1));
        await act(async () => { await result.current.update.submit(updateVars).catch(() => undefined); });
        changesMock.mockRejectedValue(new ApiClientError(500, "Riwayat gagal"));

        await act(async () => { expect(await result.current.update.checkData()).toBe(true); });

        expect(result.current.update.reloadError).toBeNull();
        expect(changesMock).toHaveBeenCalledTimes(1);
        expect(detailMock).toHaveBeenCalledTimes(2);
        expect(shipmentsMock).toHaveBeenCalledTimes(2);
        expect(shipmentMock).toHaveBeenCalledTimes(2);
    });

    describe("an attempt belongs to its own shipment target", () => {
        type Claimed = Pick<TrackingShipmentCommandAttempt, "key" | "payload" | "identity" | "target" | "postReplayCodes">;
        const createAttempt = (): Claimed => ({
            payload: { kind: "create", variables: { poSlug: "po-a", body: createBody } },
            key: "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f",
            identity: JSON.stringify([trackingAuthScopeFromStore(store), "po-a", null]),
            target: {},
            postReplayCodes: ["PO_NOT_EDITABLE"],
        });
        const updateAttempt = (): Claimed => ({
            payload: { kind: "update", variables: updateVars },
            key: "9d1c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f",
            identity: JSON.stringify([trackingAuthScopeFromStore(store), "po-a", "ship-a"]),
            target: { shipmentSlug: "ship-a" },
            postReplayCodes: ["STALE_VERSION"],
        });
        /** A hook whose page slot already holds an uncertain attempt of the given shipment target. */
        const useWithHeldAttempt = (held: Claimed, shipmentSlug?: string) => {
            const slot = useCommandAttemptSlot<TrackingShipmentCommandAttempt["payload"], string, TrackingShipmentCommandAttempt["target"]>();
            const claimed = useRef(false);
            if (!claimed.current) {
                claimed.current = true;
                slot.claim(held);
                slot.markUncertain(held.key, new ApiOutcomeUnknownError("network", new TypeError("offline")));
            }
            return { ...useFormTrackingShipment({ poSlug: "po-a", shipmentSlug, slot }), slot };
        };

        test.each([
            ["a new-shipment attempt on the form of an existing shipment", createAttempt, "ship-b"],
            ["a shipment attempt on the form of another shipment", updateAttempt, "ship-b"],
            ["a shipment attempt on the form of a new shipment", updateAttempt, undefined],
        ])("%s is neither shown nor cleared", async (_name, makeAttempt, shipmentSlug) => {
            const held = makeAttempt();
            const { result } = renderHook(() => useWithHeldAttempt(held, shipmentSlug), { wrapper });
            await act(async () => { await Promise.resolve(); });

            expect(result.current.create.canResend).toBe(false);
            expect(result.current.update.canResend).toBe(false);
            expect(result.current.create.status).toBe("idle");
            expect(result.current.update.status).toBe("idle");
            expect(result.current.slot.attempt?.key).toBe(held.key);
            // The slot is taken, so this form cannot send either.
            await act(async () => { expect(await result.current.update.submit({ poSlug: "po-a", shipmentSlug: shipmentSlug ?? "ship-x", body: { expected_revision: 1, reference: "X" } })).toMatchObject({ sent: false }); });
            expect(updateShipmentMock).not.toHaveBeenCalled();
        });

        test("an attempt of the same shipment is offered for resend", () => {
            const { result } = renderHook(() => useWithHeldAttempt(updateAttempt(), "ship-a"), { wrapper });
            expect(result.current.update.canResend).toBe(true);
            expect(result.current.update.status).toBe("uncertain");
        });
    });

    test("a committed create with a lost answer replays the same payload and key", async () => {
        createShipmentMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")));
        createShipmentMock.mockResolvedValueOnce({ slug: "ship-a" });
        const { result } = renderHook(() => useShipmentHook(), { wrapper });
        await waitFor(() => expect(shipmentsMock).toHaveBeenCalledTimes(1));
        const variables = { poSlug: "po-a", body: createBody };
        await act(async () => { await result.current.create.submit(variables).catch(() => undefined); });
        expect(result.current.create.status).toBe("uncertain");
        await act(() => result.current.create.resend());
        expect(createShipmentMock.mock.calls).toHaveLength(2);
        expect(createShipmentMock.mock.calls[0]?.slice(0, 2)).toEqual(createShipmentMock.mock.calls[1]?.slice(0, 2));
        expect(createShipmentMock.mock.calls[0]?.[2]).toEqual(expect.any(Function));
        expect(keysOf(createShipmentMock, 1)[0]).toMatch(KEY_PATTERN);
        expect(result.current.create.status).toBe("success");
    });

    test("sends the chosen files to the service and resends the same files and key after a lost answer (FS10)", async () => {
        createShipmentMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")));
        createShipmentMock.mockResolvedValueOnce({ slug: "ship-a" });
        const { result } = renderHook(() => useShipmentHook(), { wrapper });
        await waitFor(() => expect(shipmentsMock).toHaveBeenCalledTimes(1));
        const sj = { id: "s1", file: new File(["x"], "sj.pdf", { type: "application/pdf" }) };
        const pl = { id: "p1", file: new File(["y"], "pl.pdf", { type: "application/pdf" }) };
        await act(async () => { await result.current.create.submit({ poSlug: "po-a", body: createBody, sj_files: [sj], packing_list_files: [pl] }).catch(() => undefined); });
        await act(() => result.current.create.resend());
        expect(createShipmentMock.mock.calls).toHaveLength(2);
        for (const call of createShipmentMock.mock.calls) {
            expect(call[0]).toBe("po-a");
            expect(call[1]).toEqual({
                payload: { ...createBody, idempotency_key: expect.stringMatching(KEY_PATTERN) },
                sj_files: [sj],
                packing_list_files: [pl],
            });
        }
        expect(keysOf(createShipmentMock, 1)[0]).toBe(keysOf(createShipmentMock, 1)[1]);
    });

    test("a save without files sends empty file lists", async () => {
        createShipmentMock.mockResolvedValueOnce({ slug: "ship-a" });
        const { result } = renderHook(() => useShipmentHook(), { wrapper });
        await waitFor(() => expect(shipmentsMock).toHaveBeenCalledTimes(1));
        await act(async () => { await result.current.create.submit({ poSlug: "po-a", body: createBody }); });
        expect(createShipmentMock.mock.calls[0]?.[1]).toMatchObject({ sj_files: [], packing_list_files: [] });
    });

    test.each([
        ["create", "PO_NOT_EDITABLE", true],
        ["create", "STALE_VERSION", false],
        ["create", "REASON_REQUIRED", false],
        ["update", "PO_NOT_EDITABLE", true],
        ["update", "REASON_REQUIRED", true],
        ["update", "STALE_VERSION", true],
        ["update", "VALIDATION_ERROR", false],
    ] as const)("resend code %s %s unlocks only when allowed", async (command, code, unlocks) => {
        const mock = command === "create" ? createShipmentMock : updateShipmentMock;
        mock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")));
        mock.mockRejectedValueOnce(new ApiClientError(code === "VALIDATION_ERROR" ? 422 : code === "REASON_REQUIRED" ? 422 : 409, "Ditolak", { success: false, code }));
        const { result } = renderHook(() => useShipmentHook(command === "update" ? "ship-a" : undefined), { wrapper });
        await act(async () => {
            await (command === "create"
                ? result.current.create.submit({ poSlug: "po-a", body: createBody })
                : result.current.update.submit(updateVars)).catch(() => undefined);
        });
        await act(async () => {
            await (command === "create" ? result.current.create.resend() : result.current.update.resend()).catch(() => undefined);
        });
        // A listed code is held in the slot for the sheet that is mounted; acknowledging it unlocks the form (R3-M1).
        // Any other rejection keeps the command uncertain.
        const view = () => (command === "create" ? result.current.create : result.current.update);
        expect(view().postReplayRejection !== null).toBe(unlocks);
        if (unlocks) act(() => { view().acknowledge(view().postReplayRejection?.key ?? "none"); });
        expect(view().status).toBe(unlocks ? "failure" : "uncertain");
        expect(result.current.pendingAttempt === null).toBe(unlocks);
    });

    test("a confirmed update followed by failed tracking refresh reports saved but stale", async () => {
        detailMock.mockResolvedValue({ slug: "po-a" });
        shipmentsMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 10 });
        const { result } = renderHook(() => useShipmentHook("ship-a"), { wrapper });
        await waitFor(() => expect(detailMock).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(shipmentsMock).toHaveBeenCalledTimes(1));
        detailMock.mockRejectedValueOnce(new ApiClientError(500, "Gagal memuat data"));
        updateShipmentMock.mockResolvedValueOnce({ slug: "ship-a", revision: 2 });
        await act(() => result.current.update.submit(updateVars));
        await waitFor(() => expect(result.current.update.status).toBe("refresh-failed"));
    });

    test("Periksa Data refetches detail, the shipment list, and the edited shipment", async () => {
        detailMock.mockResolvedValue({ slug: "po-a" });
        shipmentsMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 10 });
        shipmentMock.mockResolvedValue({ slug: "ship-a" });
        const { result } = renderHook(() => useShipmentHook("ship-a"), { wrapper });
        await waitFor(() => expect(detailMock).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(shipmentsMock).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(shipmentMock).toHaveBeenCalledTimes(1));
        updateShipmentMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")));
        await act(async () => { await result.current.update.submit(updateVars).catch(() => undefined); });
        await act(() => result.current.update.checkData());
        expect(detailMock).toHaveBeenCalledTimes(2);
        expect(shipmentsMock).toHaveBeenCalledTimes(2);
        expect(shipmentMock).toHaveBeenCalledTimes(2);
    });
});

describe("useRefreshTracking", () => {
    test("refetches the active tracking queries and rejects when one fails", async () => {
        detailMock.mockResolvedValueOnce({ slug: "po-a" });
        const detail = renderHook(() => useTrackingDetail("po-a"), { wrapper });
        await waitFor(() => expect(detail.result.current.isSuccess).toBe(true));
        const { result } = renderHook(() => useRefreshTracking(), { wrapper });

        detailMock.mockResolvedValueOnce({ slug: "po-a", fresh: true });
        await act(() => result.current());
        expect(detailMock).toHaveBeenCalledTimes(2);

        detailMock.mockRejectedValueOnce(new ApiClientError(500, "Gagal"));
        await expect(act(() => result.current())).rejects.toBeInstanceOf(ApiClientError);
    });
});

describe("useFormTrackingRemark (BR21, AC28, AC29, FS12)", () => {
    const body = { expected_version: 0, remark: "Supplier minta DP 30% sebelum kirim" };
    const vars = { poSlug: "po-a", body };
    const saved = { remark: { text: body.remark, version: 1, updated_by: "a", updated_at: "2026-12-14T00:00:00.000Z" } };
    const useRemark = () => {
        const slot = useCommandAttemptSlot<TrackingRemarkVariables, string, TrackingRemarkTarget>();
        return { ...useFormTrackingRemark({ poSlug: "po-a", slot }), slot };
    };

    test("sends a lazily created key to setRemark with the session guard and marks the other tracking reads stale on success", async () => {
        const uuid = vi.spyOn(crypto, "randomUUID");
        setRemarkMock.mockResolvedValueOnce(saved);
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useRemark(), { wrapper });
        expect(uuid).not.toHaveBeenCalled();
        await act(() => result.current.submit(vars));
        expect(setRemarkMock.mock.calls).toEqual([["po-a", { ...body, idempotency_key: expect.stringMatching(KEY_PATTERN) }, expect.any(Function)]]);
        expect(invalidate).toHaveBeenCalledWith({ queryKey: purchaseTrackingKeys.all, type: "all", refetchType: "none" });
    });

    test("a lost answer is uncertain and Kirim Ulang resends the same key and payload", async () => {
        setRemarkMock.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("offline")));
        setRemarkMock.mockResolvedValueOnce(saved);
        const { result } = renderHook(() => useRemark(), { wrapper });
        await act(async () => { await result.current.submit(vars).catch(() => undefined); });
        expect(result.current.status).toBe("uncertain");
        expect(result.current.canResend).toBe(true);
        await act(async () => { await result.current.resend(); });
        expect(setRemarkMock).toHaveBeenCalledTimes(2);
        expect(setRemarkMock.mock.calls[1]?.[1]).toEqual(setRemarkMock.mock.calls[0]?.[1]);
        expect(result.current.slot.attempt).toBeNull();
    });

    test("a 403 stays an ApiClientError for the caller (AC31), is a confirmed failure, and invalidates nothing", async () => {
        setRemarkMock.mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak", { success: false }));
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useRemark(), { wrapper });
        const error = await act(() => result.current.submit(vars).catch((caught: unknown) => caught));
        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 403 });
        expect(result.current.status).not.toBe("uncertain");
        expect(invalidate).not.toHaveBeenCalled();
    });
});

describe("production batch hooks (production batches plan)", () => {
    const createVars = { poSlug: "po-a", poItemSlug: "item-a", body: { quantity: 600, production_days: 7 } };
    const updateVars = { poSlug: "po-a", poItemSlug: "item-a", batchSlug: "pbt-a", body: { expected_revision: 2, finished: true } };
    const deleteVars = { poSlug: "po-a", poItemSlug: "item-a", batchSlug: "pbt-a", body: { expected_revision: 2 } };

    test("useFormTrackingBatchCreate sends a lazily created key and invalidates all tracking queries on success", async () => {
        const uuid = vi.spyOn(crypto, "randomUUID");
        createBatchMock.mockResolvedValueOnce({ slug: "pbt-a" });
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useFormTrackingBatchCreate(), { wrapper });
        expect(uuid).not.toHaveBeenCalled();
        await act(() => result.current.mutateAsync(createVars));
        expect(createBatchMock.mock.calls).toEqual([["po-a", "item-a", { ...createVars.body, idempotency_key: expect.stringMatching(KEY_PATTERN) }]]);
        expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: purchaseTrackingKeys.all }));
    });

    test("useFormTrackingBatchUpdate reuses the key for a retry of the same payload and renews it after success (PB-AC10)", async () => {
        setBatchMock.mockRejectedValueOnce(new ApiClientError(0, "Network"));
        setBatchMock.mockResolvedValue({ slug: "pbt-a", revision: 3 });
        const { result } = renderHook(() => useFormTrackingBatchUpdate(), { wrapper });
        await act(async () => { await result.current.mutateAsync(updateVars).catch(() => undefined); });
        await act(() => result.current.mutateAsync(updateVars));
        await act(() => result.current.mutateAsync(updateVars));
        const keys = setBatchMock.mock.calls.map((call) => (call[3] as { idempotency_key: string }).idempotency_key);
        expect(keys[0]).toBe(keys[1]);
        expect(keys[2]).not.toBe(keys[1]);
        expect(setBatchMock.mock.calls[0]?.slice(0, 3)).toEqual(["po-a", "item-a", "pbt-a"]);
    });

    test("useFormTrackingBatchUpdate keeps the cache untouched on STALE_VERSION", async () => {
        setBatchMock.mockRejectedValueOnce(new ApiClientError(409, "Stale", { success: false, code: "STALE_VERSION" }));
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useFormTrackingBatchUpdate(), { wrapper });
        await act(async () => { await result.current.mutateAsync(updateVars).catch(() => undefined); });
        expect(invalidate).not.toHaveBeenCalled();
    });

    test("useActionTrackingBatchDelete sends the key and the revision, and invalidates tracking on success", async () => {
        deleteBatchMock.mockResolvedValueOnce({ slug: "pbt-a", batch_no: 2 });
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useActionTrackingBatchDelete(), { wrapper });
        await act(() => result.current.mutateAsync(deleteVars));
        expect(deleteBatchMock.mock.calls).toEqual([["po-a", "item-a", "pbt-a", { expected_revision: 2, idempotency_key: expect.stringMatching(KEY_PATTERN) }]]);
        expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: purchaseTrackingKeys.all }));
    });
});
