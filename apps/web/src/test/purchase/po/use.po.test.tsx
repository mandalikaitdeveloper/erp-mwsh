/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";

const createDraftMock = vi.fn();
const replaceDraftMock = vi.fn();
const deleteDraftMock = vi.fn();
const orderPurchaseOrderMock = vi.fn();
const amendPurchaseOrderMock = vi.fn();
const cancelPurchaseOrderMock = vi.fn();
const listMock = vi.fn();
const detailMock = vi.fn();
const openByRmMock = vi.fn();
const listOpenLinesMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", () => ({
    list: (...args: unknown[]) => listMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
    createDraft: (...args: unknown[]) => createDraftMock(...args),
    replaceDraft: (...args: unknown[]) => replaceDraftMock(...args),
    deleteDraft: (...args: unknown[]) => deleteDraftMock(...args),
    orderPurchaseOrder: (...args: unknown[]) => orderPurchaseOrderMock(...args),
    amendPurchaseOrder: (...args: unknown[]) => amendPurchaseOrderMock(...args),
    cancelPurchaseOrder: (...args: unknown[]) => cancelPurchaseOrderMock(...args),
    openByRm: (...args: unknown[]) => openByRmMock(...args),
    listOpenLines: (...args: unknown[]) => listOpenLinesMock(...args),
}));
vi.mock("jotai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("jotai")>();
    return { ...actual, useSetAtom: () => vi.fn() };
});

import { poQueries, purchasePoKeys } from "@/features/purchase/po/po.queries";
import {
    useActionPurchaseOrder,
    useFormPurchaseOrder,
    usePurchaseOpenByRm,
    usePurchaseOrderOpenLinesQuery,
    usePurchaseOrder,
    usePurchaseOrderDetail,
    usePurchaseOrderTableState,
} from "@/features/purchase/po/use.po";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe("usePurchaseOrder", () => {
    beforeEach(() => listMock.mockReset());

    test("reads the list through the shared query option", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        const { result } = renderHook(() => usePurchaseOrder({ page: 1, take: 25 }), { wrapper });
        await waitFor(() => expect(result.current.data).toBeDefined());
        expect(listMock).toHaveBeenCalledWith({ page: 1, take: 25 });
    });
});

describe("conditional PO reads", () => {
    beforeEach(() => {
        detailMock.mockReset();
        openByRmMock.mockReset();
    });

    test("detail read uses skipToken so manual refetch does not call service without a slug", async () => {
        const { result } = renderHook(() => usePurchaseOrderDetail(null), { wrapper });
        await result.current.refetch();
        expect(detailMock).not.toHaveBeenCalled();
    });

    test("open-by-RM read uses skipToken so manual refetch does not call service without an RM slug", async () => {
        const { result } = renderHook(() => usePurchaseOpenByRm(null), { wrapper });
        await result.current.refetch();
        expect(openByRmMock).not.toHaveBeenCalled();
    });
});

describe("usePurchaseOrderOpenLinesQuery", () => {
    beforeEach(() => listOpenLinesMock.mockReset());

    test("exposes rows and pagination through the shared option", async () => {
        listOpenLinesMock.mockResolvedValue({
            items: [{ po_slug: "po-a", rm: { slug: "rm-a" } }],
            total: 1, page: 1, take: 25, query: { category: "LOCAL" },
        });
        const { result } = renderHook(
            () => usePurchaseOrderOpenLinesQuery({ category: "LOCAL", page: 1, take: 25 }),
            { wrapper },
        );
        await waitFor(() => expect(result.current.data).toHaveLength(1));
        expect(result.current.meta?.total).toBe(1);
        expect(listOpenLinesMock).toHaveBeenCalledWith({ category: "LOCAL", page: 1, take: 25 });
    });
});

describe("useFormPurchaseOrder", () => {
    beforeEach(() => createDraftMock.mockReset());

    test("create mutation invalidates purchase-po and forecast-rm roots", async () => {
        createDraftMock.mockResolvedValue({ slug: "po-new" });
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const qcWrapper = ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={qc}>{children}</QueryClientProvider>
        );
        qc.setQueryData(purchasePoKeys.list({ page: 1, take: 25 }), { items: [] });
        qc.setQueryData(forecastRmKeys.list({ page: 1, take: 25 }), { items: [] });
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");

        const { result } = renderHook(() => useFormPurchaseOrder(), { wrapper: qcWrapper });
        result.current.create.mutate({ supplier_slug: "sup", po_date: "2026-08-11", items: [] });
        await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));

        const calledRoots = invalidateSpy.mock.calls.map((call) => call[0]).filter(Boolean) as Array<{ queryKey?: readonly unknown[] }>;
        const keys = calledRoots.flatMap((o) => (o.queryKey ? [o.queryKey[0]] : []));
        expect(keys).toContain("purchase-po");
        expect(keys).toContain("forecast-rm");
    });

    test("delete draft invalidates workorder card query roots", async () => {
        deleteDraftMock.mockResolvedValue({ deleted_slug: "po-a", matched_version: 1 });
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const qcWrapper = ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={qc}>{children}</QueryClientProvider>
        );
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");

        const { result } = renderHook(() => useFormPurchaseOrder(), { wrapper: qcWrapper });
        result.current.remove.mutate({ slug: "po-a", expected_version: 1 });
        await waitFor(() => expect(deleteDraftMock).toHaveBeenCalledTimes(1));

        const keys = invalidateSpy.mock.calls
            .map((call) => call[0])
            .filter(Boolean)
            .flatMap((o) => (o && typeof o === "object" && "queryKey" in o ? [(o as { queryKey: readonly unknown[] }).queryKey] : []));
        expect(keys).toContainEqual(["forecast-rm", "workorders"]);
        expect(keys).toContainEqual(candidatesKeys.all);
    });
});

describe("useActionPurchaseOrder", () => {
    beforeEach(() => orderPurchaseOrderMock.mockReset());

    test("order mutation invalidates both roots on success", async () => {
        orderPurchaseOrderMock.mockResolvedValue({ slug: "po-a", status: "ORDERED" });
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const qcWrapper = ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={qc}>{children}</QueryClientProvider>
        );
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");

        const { result } = renderHook(() => useActionPurchaseOrder(), { wrapper: qcWrapper });
        result.current.order.mutate({ slug: "po-a", body: { expected_version: 1 } });
        await waitFor(() => expect(orderPurchaseOrderMock).toHaveBeenCalledTimes(1));

        const keys = invalidateSpy.mock.calls
            .map((call) => call[0])
            .filter(Boolean)
            .flatMap((o) => (o && typeof o === "object" && "queryKey" in o ? [(o as { queryKey: readonly unknown[] }).queryKey[0]] : []));
        expect(keys).toContain("purchase-po");
        expect(keys).toContain("forecast-rm");
    });

    test("a 409 conflict invalidates and refetches the current detail", async () => {
        const conflict = Object.assign(new Error("Versi PO sudah berubah"), { status: 409 });
        orderPurchaseOrderMock.mockRejectedValueOnce(conflict);
        detailMock.mockResolvedValueOnce({ slug: "po-a", version: 2 });
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const qcWrapper = ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={qc}>{children}</QueryClientProvider>
        );
        qc.setQueryData(purchasePoKeys.detail("po-a"), { slug: "po-a" });
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
        const fetchQuerySpy = vi.spyOn(qc, "fetchQuery");

        const { result } = renderHook(() => useActionPurchaseOrder(), { wrapper: qcWrapper });
        result.current.order.mutate({ slug: "po-a", body: { expected_version: 1 } });
        await waitFor(() => expect(fetchQuerySpy).toHaveBeenCalledTimes(1));

        const detailKeys = invalidateSpy.mock.calls
            .map((call) => call[0])
            .filter(Boolean)
            .filter((o) => o && typeof o === "object" && "queryKey" in o && (o as { queryKey: readonly unknown[] }).queryKey[0] === "purchase-po")
            .map((o) => (o as { queryKey: readonly unknown[] }).queryKey);
        expect(detailKeys.some((k) => k[1] === "detail")).toBe(true);
        expect(fetchQuerySpy).toHaveBeenCalledWith(expect.objectContaining({ queryKey: poQueries.detail("po-a").queryKey }));
    });

    test("amend 409 conflict invalidates and refetches the current detail", async () => {
        amendPurchaseOrderMock.mockRejectedValueOnce(new ApiClientError(409, "Versi PO sudah berubah"));
        detailMock.mockResolvedValueOnce({ slug: "po-a", version: 2 });
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const qcWrapper = ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={qc}>{children}</QueryClientProvider>
        );
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
        const fetchQuerySpy = vi.spyOn(qc, "fetchQuery");

        const { result } = renderHook(() => useActionPurchaseOrder(), { wrapper: qcWrapper });
        result.current.amend.mutate({ slug: "po-a", body: { expected_version: 1, reason: "Perbarui" } });
        await waitFor(() => expect(fetchQuerySpy).toHaveBeenCalledWith(expect.objectContaining({ queryKey: poQueries.detail("po-a").queryKey })));

        expect(invalidateSpy).toHaveBeenCalledWith(expect.objectContaining({ queryKey: purchasePoKeys.detail("po-a") }));
    });

    test("cancel 409 conflict invalidates and refetches the current detail", async () => {
        cancelPurchaseOrderMock.mockRejectedValueOnce(new ApiClientError(409, "Versi PO sudah berubah"));
        detailMock.mockResolvedValueOnce({ slug: "po-a", version: 2 });
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const qcWrapper = ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={qc}>{children}</QueryClientProvider>
        );
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
        const fetchQuerySpy = vi.spyOn(qc, "fetchQuery");

        const { result } = renderHook(() => useActionPurchaseOrder(), { wrapper: qcWrapper });
        result.current.cancel.mutate({ slug: "po-a", body: { expected_version: 1, reason: "Batalkan", cancellations: [] } });
        await waitFor(() => expect(fetchQuerySpy).toHaveBeenCalledWith(expect.objectContaining({ queryKey: poQueries.detail("po-a").queryKey })));

        expect(invalidateSpy).toHaveBeenCalledWith(expect.objectContaining({ queryKey: purchasePoKeys.detail("po-a") }));
    });

    test("non-conflict lifecycle errors do not refresh the current detail", async () => {
        orderPurchaseOrderMock.mockRejectedValueOnce(new ApiClientError(422, "PO tidak dapat diterbitkan"));
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const qcWrapper = ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={qc}>{children}</QueryClientProvider>
        );
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
        const fetchQuerySpy = vi.spyOn(qc, "fetchQuery");

        const { result } = renderHook(() => useActionPurchaseOrder(), { wrapper: qcWrapper });
        result.current.order.mutate({ slug: "po-a", body: { expected_version: 1 } });
        await waitFor(() => expect(orderPurchaseOrderMock).toHaveBeenCalledTimes(1));

        expect(fetchQuerySpy).not.toHaveBeenCalled();
        expect(invalidateSpy).not.toHaveBeenCalledWith(expect.objectContaining({ queryKey: purchasePoKeys.detail("po-a") }));
    });
});

describe("usePurchaseOrderTableState scope", () => {
    test("syncs the input when navigation changes the route search", () => {
        const onPatch = vi.fn();
        const { result, rerender } = renderHook(
            ({ searchValues }: { searchValues: { category: "LOCAL" | "IMPORT" | "FRAGRANCE"; search: string } }) =>
                usePurchaseOrderTableState({ mode: "open", searchValues, onPatch }),
            {
                initialProps: { searchValues: { category: "LOCAL", search: "local" } },
                wrapper,
            },
        );

        expect(result.current.search).toBe("local");
        rerender({ searchValues: { category: "LOCAL", search: "history" } });

        expect(result.current.search).toBe("history");
        expect(onPatch).not.toHaveBeenCalled();
    });

    test("debounces local input into a first-page route patch", async () => {
        vi.useFakeTimers();
        try {
            const onPatch = vi.fn();
            const { result } = renderHook(
                () => usePurchaseOrderTableState({ mode: "open", searchValues: { category: "LOCAL" }, onPatch }),
                { wrapper },
            );

            act(() => result.current.setSearch("katun"));
            await act(async () => vi.advanceTimersByTime(500));

            expect(onPatch).toHaveBeenCalledWith({ search: "katun", page: 1 });
        } finally {
            vi.useRealTimers();
        }
    });

    test("open mode builds the Open-line query without a status field", () => {
        const { result } = renderHook(
            () => usePurchaseOrderTableState({ mode: "open", searchValues: { category: "LOCAL", page: 2 }, onPatch: vi.fn() }),
            { wrapper },
        );
        expect(result.current.mode).toBe("open");
        expect(result.current.queryParams).toMatchObject({ category: "LOCAL", page: 2, take: 25 });
        expect("status" in result.current.queryParams).toBe(false);
    });

    test("mode draft scopes the query to DRAFT", () => {
        const { result } = renderHook(
            () => usePurchaseOrderTableState({ mode: "draft", searchValues: {}, onPatch: vi.fn() }),
            { wrapper },
        );
        expect(result.current.mode).toBe("draft");
        expect(result.current.queryParams.status).toBe("DRAFT");
    });

    test("mode draft ignores a status supplied through the URL search", () => {
        const { result } = renderHook(
            () =>
                usePurchaseOrderTableState({
                    mode: "draft",
                    searchValues: { status: "ORDERED" },
                    onPatch: vi.fn(),
                }),
            { wrapper },
        );
        expect(result.current.queryParams.status).toBe("DRAFT");
    });

    test("mode draft keeps forcing DRAFT even when the URL supplies DRAFT", () => {
        const { result } = renderHook(
            () =>
                usePurchaseOrderTableState({
                    mode: "draft",
                    searchValues: { status: "DRAFT" },
                    onPatch: vi.fn(),
                }),
            { wrapper },
        );
        expect(result.current.queryParams.status).toBe("DRAFT");
    });

    test("mode lifecycle scopes the canonical query to its lifecycle status", () => {
        const onPatch = vi.fn();
        const { result } = renderHook(
            () => usePurchaseOrderTableState({
                mode: "lifecycle",
                searchValues: { status: "RECEIVED", page: 2, take: 25 },
                onPatch,
            }),
            { wrapper },
        );

        expect(result.current.mode).toBe("lifecycle");
        expect(result.current.status).toBe("RECEIVED");
        expect(result.current.queryParams).toMatchObject({ status: "RECEIVED", page: 2, take: 25 });
        act(() => result.current.setStatus("CANCELLED"));
        expect(onPatch).toHaveBeenCalledWith({ status: "CANCELLED", page: 1 });
    });

    test.each([
        { po_month: 8 },
        { po_year: 2026 },
    ])("drops an incomplete PO period from outgoing query params", (searchValues) => {
        const { result } = renderHook(
            () => usePurchaseOrderTableState({ mode: "draft", searchValues, onPatch: vi.fn() }),
            { wrapper },
        );

        expect(result.current.queryParams.po_month).toBeUndefined();
        expect(result.current.queryParams.po_year).toBeUndefined();
    });
});
