/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, type QueryFunctionContext } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import type { QueryPurchaseTrackingDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError } from "@/lib/api";
import { beginActAsAtom, currentUserAtom, endActAsAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";

const listMock = vi.fn();
const detailMock = vi.fn();
const shipmentsMock = vi.fn();
const shipmentMock = vi.fn();
const changesMock = vi.fn();
const setProductionMock = vi.fn();
const createShipmentMock = vi.fn();
const updateShipmentMock = vi.fn();

vi.mock("@/features/purchase/tracking/tracking.service", () => ({
    list: (...args: unknown[]) => listMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
    shipments: (...args: unknown[]) => shipmentsMock(...args),
    shipment: (...args: unknown[]) => shipmentMock(...args),
    changes: (...args: unknown[]) => changesMock(...args),
    setProduction: (...args: unknown[]) => setProductionMock(...args),
    createShipment: (...args: unknown[]) => createShipmentMock(...args),
    updateShipment: (...args: unknown[]) => updateShipmentMock(...args),
}));

import { TRACKING_REVALIDATE, purchaseTrackingKeys, trackingDeniedKey, trackingListSubject, trackingQueries } from "@/features/purchase/tracking/tracking.queries";
import { trackingAuthScopeFromStore } from "@/features/purchase/tracking/tracking-scope";
import {
    useFormTrackingProduction,
    useFormTrackingShipment,
    useRefreshTracking,
    useTrackingChanges,
    useTrackingDetail,
    useTrackingList,
    useTrackingShipment,
    useTrackingShipments,
} from "@/features/purchase/tracking/use.tracking";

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
const KEY_PATTERN = /^[0-9a-f-]{36}$/;
const keysOf = (mock: ReturnType<typeof vi.fn>, index: number) => mock.mock.calls.map((call) => (call[index] as { idempotency_key: string }).idempotency_key);

beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    store = createStore();
    store.set(currentUserAtom, user("a"));
    for (const mock of [listMock, detailMock, shipmentsMock, shipmentMock, changesMock, setProductionMock, createShipmentMock, updateShipmentMock]) mock.mockReset();
});
afterEach(() => {
    vi.restoreAllMocks();
});

describe("tracking read hooks", () => {
    test("useTrackingList sends the exact query once", async () => {
        listMock.mockResolvedValueOnce(page("po-a"));
        const { result } = renderHook(() => useTrackingList(ACTIVE), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        // Every read carries the identity guard of its key (a late 401 cannot refresh or end another identity's session).
        expect(listMock.mock.calls).toEqual([[ACTIVE, expect.any(Function)]]);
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
        const { result } = renderHook(() => useTrackingList(ACTIVE), { wrapper });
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
        const list = renderHook(() => useTrackingList(ACTIVE), { wrapper });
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
        await queryClient.query({ ...trackingQueries.list(scope, pageA, current), retry: false });
        listMock.mockResolvedValueOnce(rows(2, "po-y"));
        await queryClient.query({ ...trackingQueries.list(scope, pageB, current), retry: false });

        // A is accepted (its answer lists po-a) and its commit waits.
        let release: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        const optionsA = trackingQueries.list(scope, pageA, current);
        const gatedA = {
            ...optionsA,
            queryFn: async (context: QueryFunctionContext) => {
                const result = await (optionsA.queryFn as (context: QueryFunctionContext) => Promise<never>)(context);
                await gate;
                return result;
            },
        };
        listMock.mockResolvedValueOnce(rows(1, "po-a"));
        const refetchA = queryClient.query({ ...gatedA, staleTime: 0, retry: false });
        await waitFor(() => expect(listMock).toHaveBeenCalledTimes(3));

        // The PO is denied (ambiguous shipment 404), then B succeeds first.
        shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await queryClient.query({ ...trackingQueries.shipment(scope, "po-a", "ship-x", current), retry: false }).catch(() => undefined);
        listMock.mockResolvedValueOnce(rows(2, "po-z"));
        await queryClient.query({ ...trackingQueries.list(scope, pageB, current), staleTime: 0, retry: false });

        // A commits its old row after both.
        release();
        await refetchA.catch(() => undefined);
        expect(queryClient.getQueryData<{ items: { slug: string }[] }>(purchaseTrackingKeys.list(scope, pageA))?.items.map((row) => row.slug)).toEqual(["po-a"]);

        // The observer of A mounts and revalidates; the answer is held back so the pending state can be checked.
        let failRevalidation: (error: unknown) => void = () => undefined;
        listMock.mockImplementation(() => new Promise<never>((_resolve, reject) => { failRevalidation = reject; }));
        const { result } = renderHook(() => useTrackingList(pageA), { wrapper });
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
        await queryClient.query({ ...trackingQueries.list(scope, pageA, current), retry: false });
        listMock.mockResolvedValueOnce(rows(2, "po-y"));
        await queryClient.query({ ...trackingQueries.list(scope, pageB, current), retry: false });

        // The denial arrives in the commit of A's answer: the cache write of A is pending (the query function has returned), and
        // the denial moves the epoch, holds the PO and invalidates the active pages, which starts the replacement fetch of A.
        // The screen of A (the hook itself) is the active observer from the start and stays subscribed to the end. The hook
        // builds its options from `trackingQueries.list`; the spy adds the commit hook and an immediate revalidation, and
        // returns the data unchanged.
        let armed = true;
        const realList = trackingQueries.list;
        const listSpy = vi.spyOn(trackingQueries, "list").mockImplementation((...args) => {
            const options = realList(...args);
            if (args[1].page !== 1) return options;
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
                        void queryClient.invalidateQueries({ queryKey: [...purchaseTrackingKeys.all, scope, "list"], refetchType: "active" });
                    }
                    return data;
                },
            };
        });
        try {
            let failReplacement: (error: unknown) => void = () => undefined;
            listMock.mockResolvedValueOnce(rows(1, "po-a"));
            listMock.mockImplementationOnce(() => new Promise<never>((_resolve, reject) => { failReplacement = reject; }));
            const { result } = renderHook(() => useTrackingList(pageA), { wrapper });
            await waitFor(() => expect(listMock).toHaveBeenCalledTimes(4));
            await waitFor(() => expect(queryClient.getQueryData<{ held?: string[] }>(trackingDeniedKey(scope, trackingListSubject))?.held).toEqual(["po-a"]));

            // The stale answer of A was committed after the denial: it carries po-a and must not count as fresh.
            const keyA = purchaseTrackingKeys.list(scope, pageA);
            expect(queryClient.getQueryData<{ items: { slug: string }[] }>(keyA)?.items.map((row) => row.slug)).toEqual(["po-a"]);
            expect(queryClient.getQueryState(keyA)?.isInvalidated).toBe(true);
            expect(result.current.data?.items.map((row) => row.slug) ?? []).not.toContain("po-a");

            // B succeeds: nothing is released over A's stale row, and the screen still hides it while the replacement is pending.
            listMock.mockResolvedValueOnce(rows(2, "po-z"));
            await queryClient.query({ ...realList(scope, pageB, current), staleTime: 0, retry: false });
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
        await queryClient.query({ ...trackingQueries.list(scope, pageA, current), retry: false });
        listMock.mockResolvedValueOnce(rows(2, "po-a", "po-y"));
        await queryClient.query({ ...trackingQueries.list(scope, pageB, current), retry: false });

        // A is accepted before the denial (its answer lacks po-a) and its commit waits.
        let release: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        const optionsA = trackingQueries.list(scope, pageA, current);
        const gatedA = {
            ...optionsA,
            queryFn: async (context: QueryFunctionContext) => {
                const result = await (optionsA.queryFn as (context: QueryFunctionContext) => Promise<never>)(context);
                await gate;
                return result;
            },
        };
        listMock.mockResolvedValueOnce(rows(1, "po-x"));
        const refetchA = queryClient.query({ ...gatedA, staleTime: 0, retry: false });
        await waitFor(() => expect(listMock).toHaveBeenCalledTimes(3));

        // The PO is denied (ambiguous shipment 404) and held while the older A is pending.
        shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await queryClient.query({ ...trackingQueries.shipment(scope, "po-a", "ship-x", current), retry: false }).catch(() => undefined);
        expect(heldNow()).toEqual(["po-a"]);

        // The screen of B mounts while the hold is active: its invalidated cache still lists po-a, which is hidden. Its
        // revalidation is held back so that the answer can be given later.
        let answerB: (value: unknown) => void = () => undefined;
        listMock.mockImplementationOnce(() => new Promise((resolve) => { answerB = resolve; }));
        const { result } = renderHook(() => useTrackingList(pageB), { wrapper });
        await waitFor(() => expect(listMock).toHaveBeenCalledTimes(4));
        expect(result.current.data?.items.map((row) => row.slug)).toEqual(["po-y"]);
        expect(result.current.uncertain).toBe(true);

        // B answers with po-a (authorized): the older A still blocks the release, so the row stays hidden.
        await act(async () => { answerB(rows(2, "po-a", "po-y")); });
        await waitFor(() => expect(queryClient.getQueryState(purchaseTrackingKeys.list(scope, pageB))?.isInvalidated).toBe(false));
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
        await expect(queryClient.query({ ...trackingQueries.list(scope, pageA, current), staleTime: 0, retry: false })).rejects.toBe(unavailable);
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
        await queryClient.query({ ...trackingQueries.list(scope, pageA, current), retry: false });
        listMock.mockResolvedValueOnce(rows(2, "po-y"));
        await queryClient.query({ ...trackingQueries.list(scope, pageB, current), retry: false });

        // Two POs are held (the cached pages do not list them).
        const key = trackingDeniedKey(scope, trackingListSubject);
        queryClient.setQueryData(key, { denied: false, suspect: false, epoch: 1, held: ["po-a", "po-b"] });

        // A fresh fetch of A (started after the decision, so it carries the current epoch) is pending and then fails.
        let failA: (error: unknown) => void = () => undefined;
        listMock.mockImplementationOnce(() => new Promise<never>((_resolve, reject) => { failA = reject; }));
        const failing = queryClient.query({ ...trackingQueries.list(scope, pageA, current), staleTime: 0, retry: false }).catch(() => undefined);
        await waitFor(() => expect(listMock).toHaveBeenCalledTimes(3));

        // B answers with po-b, authorized: it is released although A's fetch is still pending, and po-a stays held.
        listMock.mockResolvedValueOnce(rows(2, "po-b"));
        await queryClient.query({ ...trackingQueries.list(scope, pageB, current), staleTime: 0, retry: false });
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
        const { result } = renderHook(() => useTrackingList(ACTIVE), { wrapper });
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
        const { result } = renderHook(() => useTrackingList(ACTIVE), { wrapper });
        await waitFor(() => expect(listMock).toHaveBeenCalledTimes(1));

        listMock.mockResolvedValueOnce(page("po-of-b"));
        act(() => { store.set(currentUserAtom, user("b")); });
        await waitFor(() => expect(result.current.data?.items[0]?.slug).toBe("po-of-b"));

        await act(async () => { resolveOld(page("po-of-a")); });
        expect(result.current.data?.items[0]?.slug).toBe("po-of-b");
    });

    const SESSION = { id: "s1" } as never;

    const listKeyOf = (scope: string) => purchaseTrackingKeys.list(scope, ACTIVE);

    test("beginning act-as from a populated scope hides the own rows at once, while the acted-as refetch is pending, and the new key owns the visible rows", async () => {
        listMock.mockResolvedValueOnce(page("po-of-own"));
        const { result } = renderHook(() => useTrackingList(ACTIVE), { wrapper });
        await waitFor(() => expect(result.current.data?.items[0]?.slug).toBe("po-of-own"));
        const ownScope = trackingAuthScopeFromStore(store);
        expect(queryClient.getQueryData(listKeyOf(ownScope))).toMatchObject({ items: [{ slug: "po-of-own" }] });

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
        expect(queryClient.getQueryData(listKeyOf(targetScope))).toMatchObject({ items: [{ slug: "po-of-target" }] });
    });

    test("ending act-as from a populated scope hides the acted-as rows at once, while the own refetch is pending, and the own key owns the visible rows", async () => {
        store.set(beginActAsAtom, { user: user("target"), token: "act-as-token", session: SESSION });
        const targetScope = trackingAuthScopeFromStore(store);
        listMock.mockResolvedValueOnce(page("po-of-target"));
        const { result } = renderHook(() => useTrackingList(ACTIVE), { wrapper });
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
        expect(queryClient.getQueryData(listKeyOf(ownScope))).toMatchObject({ items: [{ slug: "po-of-own" }] });
    });

    test("a response of the previous identity that arrives late is not shown and is not cached under the new key", async () => {
        let resolveOwn: (value: unknown) => void = () => undefined;
        listMock.mockImplementationOnce(() => new Promise((resolve) => { resolveOwn = resolve; }));
        const { result } = renderHook(() => useTrackingList(ACTIVE), { wrapper });
        await waitFor(() => expect(listMock).toHaveBeenCalledTimes(1));
        listMock.mockResolvedValueOnce(page("po-of-target"));
        act(() => { store.set(beginActAsAtom, { user: user("target"), token: "act-as-token", session: SESSION }); });
        await waitFor(() => expect(result.current.data?.items[0]?.slug).toBe("po-of-target"));
        await act(async () => { resolveOwn(page("po-of-own")); });
        expect(result.current.data?.items[0]?.slug).toBe("po-of-target");
    });

    test("a changed list filter or PO shows no rows of the previous request", async () => {
        listMock.mockResolvedValueOnce(page("active-po"));
        const { result, rerender } = renderHook(({ query }) => useTrackingList(query), { wrapper, initialProps: { query: ACTIVE as QueryPurchaseTrackingDTO } });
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
        await queryClient.query({ ...trackingQueries.list(scopeNow(), ACTIVE), ...TRACKING_REVALIDATE });
        const { result } = renderHook(() => useTrackingList(ACTIVE), { wrapper });
        expect(listMock).toHaveBeenCalledTimes(1);
        expect(result.current.data?.items[0]?.slug).toBe("po-old");

        listMock.mockResolvedValueOnce(page("po-returned-to-active"));
        await act(async () => { await queryClient.query({ ...trackingQueries.list(scopeNow(), ACTIVE), ...TRACKING_REVALIDATE }); });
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

describe("useFormTrackingProduction", () => {
    const body = { expected_revision: 0, stage: "WAITING" as const };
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

    test("create sends a key and invalidates tracking queries", async () => {
        createShipmentMock.mockResolvedValueOnce({ slug: "ship-a" });
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useFormTrackingShipment(), { wrapper });
        await act(() => result.current.create.mutateAsync({ poSlug: "po-a", body: createBody }));
        expect(createShipmentMock.mock.calls).toEqual([["po-a", { ...createBody, idempotency_key: expect.stringMatching(KEY_PATTERN) }]]);
        expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: purchaseTrackingKeys.all }));
    });

    test("create reuses the key for a retry, rotates it after success and after a changed payload", async () => {
        createShipmentMock.mockRejectedValueOnce(new ApiClientError(0, "Network"));
        createShipmentMock.mockResolvedValueOnce({ slug: "ship-a" });
        createShipmentMock.mockResolvedValueOnce({ slug: "ship-b" });
        createShipmentMock.mockResolvedValueOnce({ slug: "ship-c" });
        const { result } = renderHook(() => useFormTrackingShipment(), { wrapper });
        const vars = { poSlug: "po-a", body: createBody };
        await act(async () => { await result.current.create.mutateAsync(vars).catch(() => undefined); });
        await act(() => result.current.create.mutateAsync(vars));
        await act(() => result.current.create.mutateAsync(vars));
        await act(() => result.current.create.mutateAsync({ poSlug: "po-a", body: { ...createBody, reference: "BL-2" } }));
        const keys = keysOf(createShipmentMock, 1);
        expect(keys[0]).toBe(keys[1]);
        expect(keys[2]).not.toBe(keys[1]);
        expect(keys[3]).not.toBe(keys[2]);
    });

    test("update sends the revision and a key, reuses it for a retry and renews it after success", async () => {
        updateShipmentMock.mockRejectedValueOnce(new ApiClientError(500, "Gagal"));
        updateShipmentMock.mockResolvedValueOnce({ slug: "ship-a", revision: 2 });
        updateShipmentMock.mockResolvedValueOnce({ slug: "ship-a", revision: 3 });
        const { result } = renderHook(() => useFormTrackingShipment(), { wrapper });
        await act(async () => { await result.current.update.mutateAsync(updateVars).catch(() => undefined); });
        await act(() => result.current.update.mutateAsync(updateVars));
        await act(() => result.current.update.mutateAsync(updateVars));
        expect(updateShipmentMock.mock.calls[0]).toEqual(["po-a", "ship-a", { expected_revision: 1, eta_date: "2026-12-01", idempotency_key: expect.stringMatching(KEY_PATTERN) }]);
        const keys = keysOf(updateShipmentMock, 2);
        expect(keys[0]).toBe(keys[1]);
        expect(keys[2]).not.toBe(keys[1]);
    });

    describe("after a timeout", () => {
        const TIMEOUT = () => new ApiClientError(0, "Timeout");

        test("create resends the identical command with the same key when the input is unchanged, and uses a new key for a changed payload", async () => {
            createShipmentMock.mockRejectedValueOnce(TIMEOUT());
            createShipmentMock.mockRejectedValueOnce(TIMEOUT());
            createShipmentMock.mockResolvedValueOnce({ slug: "ship-a" });
            const { result } = renderHook(() => useFormTrackingShipment(), { wrapper });
            const same = { poSlug: "po-a", body: createBody };
            const changed = { poSlug: "po-a", body: { ...createBody, reference: "BL-2" } };
            await act(async () => { await result.current.create.mutateAsync(same).catch(() => undefined); });
            await act(async () => { await result.current.create.mutateAsync(same).catch(() => undefined); });
            await act(() => result.current.create.mutateAsync(changed));

            const key = (index: number) => (createShipmentMock.mock.calls[index]?.[1] as { idempotency_key: string }).idempotency_key;
            expect(createShipmentMock.mock.calls).toEqual([
                ["po-a", { ...createBody, idempotency_key: key(0) }],
                ["po-a", { ...createBody, idempotency_key: key(0) }],
                ["po-a", { ...createBody, reference: "BL-2", idempotency_key: key(2) }],
            ]);
            expect(key(0)).toMatch(KEY_PATTERN);
            expect(key(2)).toMatch(KEY_PATTERN);
            expect(key(2)).not.toBe(key(0));
        });

        test("update resends the identical command with the same key when the input is unchanged, and uses a new key for a changed payload", async () => {
            updateShipmentMock.mockRejectedValueOnce(TIMEOUT());
            updateShipmentMock.mockRejectedValueOnce(TIMEOUT());
            updateShipmentMock.mockResolvedValueOnce({ slug: "ship-a", revision: 2 });
            const { result } = renderHook(() => useFormTrackingShipment(), { wrapper });
            const changed = { ...updateVars, body: { expected_revision: 1, eta_date: "2026-12-05" } };
            await act(async () => { await result.current.update.mutateAsync(updateVars).catch(() => undefined); });
            await act(async () => { await result.current.update.mutateAsync(updateVars).catch(() => undefined); });
            await act(() => result.current.update.mutateAsync(changed));

            const key = (index: number) => (updateShipmentMock.mock.calls[index]?.[2] as { idempotency_key: string }).idempotency_key;
            expect(updateShipmentMock.mock.calls).toEqual([
                ["po-a", "ship-a", { ...updateVars.body, idempotency_key: key(0) }],
                ["po-a", "ship-a", { ...updateVars.body, idempotency_key: key(0) }],
                ["po-a", "ship-a", { ...changed.body, idempotency_key: key(2) }],
            ]);
            expect(key(0)).toMatch(KEY_PATTERN);
            expect(key(2)).toMatch(KEY_PATTERN);
            expect(key(2)).not.toBe(key(0));
        });
    });

    test("update and create keep separate keys", async () => {
        createShipmentMock.mockRejectedValue(new ApiClientError(500, "Gagal"));
        updateShipmentMock.mockRejectedValue(new ApiClientError(500, "Gagal"));
        const { result } = renderHook(() => useFormTrackingShipment(), { wrapper });
        await act(async () => { await result.current.create.mutateAsync({ poSlug: "po-a", body: createBody }).catch(() => undefined); });
        await act(async () => { await result.current.update.mutateAsync(updateVars).catch(() => undefined); });
        expect(keysOf(createShipmentMock, 1)[0]).not.toBe(keysOf(updateShipmentMock, 2)[0]);
    });

    test("update keeps the cache on STALE_VERSION", async () => {
        updateShipmentMock.mockRejectedValueOnce(new ApiClientError(409, "Stale", { success: false, code: "STALE_VERSION" }));
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useFormTrackingShipment(), { wrapper });
        await act(async () => { await result.current.update.mutateAsync(updateVars).catch(() => undefined); });
        expect(invalidate).not.toHaveBeenCalled();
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
