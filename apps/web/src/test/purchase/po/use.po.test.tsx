/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createStore, Provider } from "jotai";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";

const createDraftMock = vi.fn();
const replaceDraftMock = vi.fn();
const deleteDraftMock = vi.fn();
const submitPurchaseOrderMock = vi.fn();
const amendPurchaseOrderMock = vi.fn();
const uploadTermDocumentMock = vi.fn();
const deleteTermDocumentMock = vi.fn();
const getTermDocumentDownloadMock = vi.fn();
const cancelPurchaseOrderMock = vi.fn();
const recordPurchaseOrderPaymentMock = vi.fn();
const cancelPurchaseOrderPaymentMock = vi.fn();
const listMock = vi.fn();
const listLinesMock = vi.fn();
const detailMock = vi.fn();
const historyMock = vi.fn();
const approvePurchaseOrderMock = vi.fn();
const getPurchaseOrderApprovalPreviewMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", () => ({
    list: (...args: unknown[]) => listMock(...args),
    listLines: (...args: unknown[]) => listLinesMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
    history: (...args: unknown[]) => historyMock(...args),
    createDraft: (...args: unknown[]) => createDraftMock(...args),
    replaceDraft: (...args: unknown[]) => replaceDraftMock(...args),
    deleteDraft: (...args: unknown[]) => deleteDraftMock(...args),
    submitPurchaseOrder: (...args: unknown[]) => submitPurchaseOrderMock(...args),
    amendPurchaseOrder: (...args: unknown[]) => amendPurchaseOrderMock(...args),
    uploadTermDocument: (...args: unknown[]) => uploadTermDocumentMock(...args),
    deleteTermDocument: (...args: unknown[]) => deleteTermDocumentMock(...args),
    getTermDocumentDownload: (...args: unknown[]) => getTermDocumentDownloadMock(...args),
    cancelPurchaseOrder: (...args: unknown[]) => cancelPurchaseOrderMock(...args),
    recordPurchaseOrderPayment: (...args: unknown[]) => recordPurchaseOrderPaymentMock(...args),
    cancelPurchaseOrderPayment: (...args: unknown[]) => cancelPurchaseOrderPaymentMock(...args),
    approvePurchaseOrder: (...args: unknown[]) => approvePurchaseOrderMock(...args),
    getPurchaseOrderApprovalPreview: (...args: unknown[]) => getPurchaseOrderApprovalPreviewMock(...args),
}));
vi.mock("jotai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("jotai")>();
    return { ...actual, useSetAtom: () => vi.fn() };
});

import { poQueries, purchasePoKeys } from "@/features/purchase/po/po.queries";
import {
    useActionPurchaseOrder,
    useActionPurchaseOrderTermDocument,
    useFormPurchaseOrderPaymentCancel,
    useFormPurchaseOrderPayment,
    useFormPurchaseOrder,
    usePurchaseOrder,
    usePurchaseOrderInfinite,
    usePurchaseOrderLinesInfinite,
    usePurchaseOrderApprovalPreview,
    usePurchaseOrderDetail,
    usePurchaseOrderHistory,
    usePurchaseOrderTableState,
} from "@/features/purchase/po/use.po";
import { useActionPoDeleteDraft } from "@/features/purchase/po/use.po-delete-draft";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";

// T18: submit and approve require a decision key (BR13); this suite is not about the key itself.
const KEY = "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f";

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe("usePurchaseOrder", () => {
    beforeEach(() => {
        listMock.mockReset();
        detailMock.mockReset();
    });

    test("reads the list through the shared query option", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        const { result } = renderHook(() => usePurchaseOrder({ page: 1, take: 25 }), { wrapper });
        await waitFor(() => expect(result.current.data).toBeDefined());
        expect(listMock).toHaveBeenCalledWith({ page: 1, take: 25 });
        expect(detailMock).not.toHaveBeenCalled();
    });

    test("reads detail through shared query option when slug is provided and skips list", async () => {
        detailMock.mockResolvedValue({ slug: "po-a", version: 1 });
        const { result } = renderHook(() => usePurchaseOrder(undefined, "po-a"), { wrapper });
        await waitFor(() => expect(result.current.data).toBeDefined());
        expect(detailMock).toHaveBeenCalledWith("po-a");
        expect(listMock).not.toHaveBeenCalled();
    });

    test("refetch calls only the active query", async () => {
        detailMock.mockResolvedValue({ slug: "po-a", version: 1 });
        const { result } = renderHook(() => usePurchaseOrder(undefined, "po-a"), { wrapper });
        await waitFor(() => expect(result.current.data).toBeDefined());
        await result.current.refetch();
        expect(listMock).not.toHaveBeenCalled();
        expect(detailMock).toHaveBeenCalledTimes(2);
    });
});

describe("infinite PO hooks", () => {
    beforeEach(() => {
        listMock.mockReset();
        listLinesMock.mockReset();
    });

    test("usePurchaseOrderInfinite fetches page with feed query options", async () => {
        listMock.mockResolvedValue({ items: [{ slug: "po-1" }], total: 1, page: 1, take: 25, query: {} });
        const { result } = renderHook(() => usePurchaseOrderInfinite({ category: "LOCAL" }), { wrapper });
        await waitFor(() => expect(result.current.data).toBeDefined());
        expect(listMock).toHaveBeenCalledWith({ category: "LOCAL", page: 1, take: 25 });
    });

    test("usePurchaseOrderLinesInfinite fetches lines with feed query options", async () => {
        listLinesMock.mockResolvedValue({ items: [{ po: { slug: "po-1" } }], total: 1, page: 1, take: 25, query: {} });
        const { result } = renderHook(() => usePurchaseOrderLinesInfinite({ status: "ORDERED" }), { wrapper });
        await waitFor(() => expect(result.current.data).toBeDefined());
        expect(listLinesMock).toHaveBeenCalledWith({ status: "ORDERED", page: 1, take: 25 });
    });
});

describe("conditional PO reads", () => {
    beforeEach(() => {
        detailMock.mockReset();
    });

    test("detail read uses skipToken so manual refetch does not call service without a slug", async () => {
        const { result } = renderHook(() => usePurchaseOrderDetail(null), { wrapper });
        await result.current.refetch();
        expect(detailMock).not.toHaveBeenCalled();
    });

});

describe("useFormPurchaseOrder", () => {
    beforeEach(() => createDraftMock.mockReset());

    test("a saved correction is available to detail before the background refresh", async () => {
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const key = purchasePoKeys.detail("po-a");
        qc.setQueryData(key, { slug: "po-a", version: 1 });
        const saved = { slug: "po-a", version: 2 };
        replaceDraftMock.mockResolvedValueOnce(saved);
        const { result } = renderHook(() => useFormPurchaseOrder(), {
            wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
        });
        await act(async () => {
            await result.current.replace.mutateAsync({ slug: "po-a", body: { supplier_slug: "sup", expected_version: 1, items: [] } });
        });
        expect(qc.getQueryData(key)).toEqual(saved);
        expect(qc.getQueryState(key)?.isInvalidated).toBe(true);
    });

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

        const { result } = renderHook(() => useActionPoDeleteDraft("po-a", () => null), { wrapper: qcWrapper });
        void result.current.submit({ slug: "po-a", body: { expected_version: 1 } });
        await waitFor(() => expect(deleteDraftMock).toHaveBeenCalledTimes(1));

        await waitFor(() => expect(invalidateSpy).toHaveBeenCalled());
        const keys = invalidateSpy.mock.calls
            .map((call) => call[0])
            .filter(Boolean)
            .flatMap((o) => (o && typeof o === "object" && "queryKey" in o ? [(o as { queryKey: readonly unknown[] }).queryKey] : []));
        expect(keys).toContainEqual(["forecast-rm", "workorders"]);
    });
});

describe("useFormPurchaseOrder idempotency key (FS10, BR10, AC9)", () => {
    const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const body = { supplier_slug: "sup", po_date: "2026-11-12", items: [] };
    const sentKeys = (): unknown[] => createDraftMock.mock.calls.map(([sent]) => (sent as { idempotency_key?: unknown }).idempotency_key);

    beforeEach(() => {
        createDraftMock.mockReset();
        replaceDraftMock.mockReset();
    });

    async function createOnce(result: { current: ReturnType<typeof useFormPurchaseOrder> }, sent: typeof body): Promise<void> {
        await act(async () => {
            await result.current.create.mutateAsync(sent).catch(() => undefined);
        });
    }

    test("create sends the body with a UUID key", async () => {
        createDraftMock.mockResolvedValueOnce({ slug: "po-new" });
        const { result } = renderHook(() => useFormPurchaseOrder(), { wrapper });

        await createOnce(result, body);

        expect(createDraftMock.mock.calls).toEqual([[{ ...body, idempotency_key: expect.stringMatching(UUID_REGEX) }]]);
    });

    test("a retry of the same payload after a network error sends the same key", async () => {
        createDraftMock.mockRejectedValueOnce(new ApiClientError(0, "Request gagal (0)"));
        createDraftMock.mockResolvedValueOnce({ slug: "po-new" });
        const { result } = renderHook(() => useFormPurchaseOrder(), { wrapper });

        await createOnce(result, body);
        await createOnce(result, { ...body });

        const [first, second] = sentKeys();
        expect(first).toMatch(UUID_REGEX);
        expect(second).toBe(first);
    });

    test("a changed payload gets a new key", async () => {
        createDraftMock.mockRejectedValueOnce(new ApiClientError(0, "Request gagal (0)"));
        createDraftMock.mockResolvedValueOnce({ slug: "po-new" });
        const { result } = renderHook(() => useFormPurchaseOrder(), { wrapper });

        await createOnce(result, body);
        await createOnce(result, { ...body, supplier_slug: "sup-other" });

        const [first, second] = sentKeys();
        expect(second).toMatch(UUID_REGEX);
        expect(second).not.toBe(first);
    });

    test("a success gets a new key for the next create of the same payload", async () => {
        createDraftMock.mockResolvedValue({ slug: "po-new" });
        const { result } = renderHook(() => useFormPurchaseOrder(), { wrapper });

        await createOnce(result, body);
        await createOnce(result, body);

        const [first, second] = sentKeys();
        expect(second).toMatch(UUID_REGEX);
        expect(second).not.toBe(first);
    });

    test("a 409 IDEMPOTENCY_CONFLICT gets a new key for the same payload", async () => {
        createDraftMock.mockRejectedValueOnce(new ApiClientError(409, "Idempotency key sudah dipakai", { code: "IDEMPOTENCY_CONFLICT" }));
        createDraftMock.mockResolvedValueOnce({ slug: "po-new" });
        const { result } = renderHook(() => useFormPurchaseOrder(), { wrapper });

        await createOnce(result, body);
        await createOnce(result, body);

        const [first, second] = sentKeys();
        expect(second).toMatch(UUID_REGEX);
        expect(second).not.toBe(first);
    });

    test("another 409 code keeps the key for a retry of the same payload", async () => {
        createDraftMock.mockRejectedValueOnce(new ApiClientError(409, "Alokasi melebihi sisa", { code: "WORK_ORDER_ALLOCATION_OVERFLOW" }));
        createDraftMock.mockResolvedValueOnce({ slug: "po-new" });
        const { result } = renderHook(() => useFormPurchaseOrder(), { wrapper });

        await createOnce(result, body);
        await createOnce(result, body);

        const [first, second] = sentKeys();
        expect(first).toMatch(UUID_REGEX);
        expect(second).toBe(first);
    });

    test("replace sends no key, also after a create", async () => {
        createDraftMock.mockResolvedValueOnce({ slug: "po-new" });
        replaceDraftMock.mockResolvedValueOnce({ slug: "po-new", version: 2 });
        const { result } = renderHook(() => useFormPurchaseOrder(), { wrapper });

        await createOnce(result, body);
        await act(async () => {
            await result.current.replace.mutateAsync({ slug: "po-new", body: { ...body, expected_version: 1 } });
        });

        expect(replaceDraftMock.mock.calls).toEqual([["po-new", { ...body, expected_version: 1 }]]);
    });
});

describe("useActionPurchaseOrder", () => {
    beforeEach(() => submitPurchaseOrderMock.mockReset());

    test("submit mutation invalidates both roots on success", async () => {
        submitPurchaseOrderMock.mockResolvedValue({ slug: "po-a", status: "PENDING_APPROVAL" });
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const qcWrapper = ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={qc}>{children}</QueryClientProvider>
        );
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");

        const { result } = renderHook(() => useActionPurchaseOrder(), { wrapper: qcWrapper });
        result.current.submit.mutate({ slug: "po-a", body: { expected_version: 1, idempotency_key: KEY } });
        await waitFor(() => expect(submitPurchaseOrderMock).toHaveBeenCalledTimes(1));

        const keys = invalidateSpy.mock.calls
            .map((call) => call[0])
            .filter(Boolean)
            .flatMap((o) => (o && typeof o === "object" && "queryKey" in o ? [(o as { queryKey: readonly unknown[] }).queryKey[0]] : []));
        expect(keys).toContain("purchase-po");
        expect(keys).toContain("forecast-rm");
    });

    test("a 409 conflict invalidates and refetches the current detail", async () => {
        const conflict = Object.assign(new Error("Versi PO sudah berubah"), { status: 409 });
        submitPurchaseOrderMock.mockRejectedValueOnce(conflict);
        detailMock.mockResolvedValueOnce({ slug: "po-a", version: 2 });
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const qcWrapper = ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={qc}>{children}</QueryClientProvider>
        );
        qc.setQueryData(purchasePoKeys.detail("po-a"), { slug: "po-a" });
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
        const fetchQuerySpy = vi.spyOn(qc, "fetchQuery");

        const { result } = renderHook(() => useActionPurchaseOrder(), { wrapper: qcWrapper });
        result.current.submit.mutate({ slug: "po-a", body: { expected_version: 1, idempotency_key: KEY } });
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
        result.current.amend.mutate({ slug: "po-a", body: { expected_version: 1, reason: "Perbarui", idempotency_key: KEY } });
        await waitFor(() => expect(fetchQuerySpy).toHaveBeenCalledWith(expect.objectContaining({ queryKey: poQueries.detail("po-a").queryKey })));

        expect(invalidateSpy).toHaveBeenCalledWith(expect.objectContaining({ queryKey: purchasePoKeys.detail("po-a") }));
    });

    test("non-conflict lifecycle errors do not refresh the current detail", async () => {
        submitPurchaseOrderMock.mockRejectedValueOnce(new ApiClientError(422, "PO tidak dapat diajukan"));
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const qcWrapper = ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={qc}>{children}</QueryClientProvider>
        );
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
        const fetchQuerySpy = vi.spyOn(qc, "fetchQuery");

        const { result } = renderHook(() => useActionPurchaseOrder(), { wrapper: qcWrapper });
        result.current.submit.mutate({ slug: "po-a", body: { expected_version: 1, idempotency_key: KEY } });
        await waitFor(() => expect(submitPurchaseOrderMock).toHaveBeenCalledTimes(1));

        expect(fetchQuerySpy).not.toHaveBeenCalled();
        expect(invalidateSpy).not.toHaveBeenCalledWith(expect.objectContaining({ queryKey: purchasePoKeys.detail("po-a") }));
    });
});

const PAYMENT_BODY = { amount: "2000.00", paid_on: "2027-03-05", note: "Transfer BCA", expected_version: 3, term_slug: "pot-1" };
const lostAnswer = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));

describe("useFormPurchaseOrderPayment", () => {
    const setup = (onRefreshResult?: (fresh: boolean) => void) => {
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
        const store = createStore();
        const qcWrapper = ({ children }: { children: ReactNode }) => (
            <Provider store={store}><QueryClientProvider client={qc}>{children}</QueryClientProvider></Provider>
        );
        const hook = renderHook(() => useFormPurchaseOrderPayment("po-a", onRefreshResult), { wrapper: qcWrapper });
        return { qc, ...hook };
    };
    beforeEach(() => { recordPurchaseOrderPaymentMock.mockReset(); detailMock.mockReset(); detailMock.mockResolvedValue({ slug: "po-a", version: 4 }); });

    test("sends the body with a UUID idempotency key and refreshes the detail on success", async () => {
        recordPurchaseOrderPaymentMock.mockResolvedValue({ slug: "po-a", version: 4 });
        const { qc, result } = setup();
        await qc.query(poQueries.detail("po-a"));
        detailMock.mockClear();
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");

        await act(async () => { await result.current.submit({ body: PAYMENT_BODY }); });

        expect(recordPurchaseOrderPaymentMock).toHaveBeenCalledTimes(1);
        const [slug, body] = recordPurchaseOrderPaymentMock.mock.calls[0] as [string, Record<string, unknown>];
        expect(slug).toBe("po-a");
        expect(body).toEqual({ ...PAYMENT_BODY, idempotency_key: expect.stringMatching(/^[0-9a-f-]{36}$/) });
        await waitFor(() => expect(detailMock).toHaveBeenCalledWith("po-a"));
        expect(invalidateSpy).toHaveBeenCalledWith(expect.objectContaining({ queryKey: purchasePoKeys.all, type: "all" }));
    });

    test("a lost answer keeps the key and Kirim Ulang resends the same key and payload (AB2)", async () => {
        recordPurchaseOrderPaymentMock.mockRejectedValueOnce(lostAnswer()).mockResolvedValueOnce({ slug: "po-a", version: 4 });
        const { result } = setup();

        await act(async () => { await result.current.submit({ body: PAYMENT_BODY }).catch(() => undefined); });
        await waitFor(() => expect(result.current.status).toBe("uncertain"));
        expect(result.current.canResend).toBe(true);
        await act(async () => { await result.current.resend(); });

        expect(recordPurchaseOrderPaymentMock).toHaveBeenCalledTimes(2);
        const [first, second] = recordPurchaseOrderPaymentMock.mock.calls.map((call) => call[1] as Record<string, unknown>);
        expect(second).toEqual(first);
    });

    test("reports a refresh that fails after a confirmed save (DS-M07)", async () => {
        recordPurchaseOrderPaymentMock.mockResolvedValue({ slug: "po-a", version: 4 });
        const onRefreshResult = vi.fn();
        const { qc, result } = setup(onRefreshResult);
        await qc.query(poQueries.detail("po-a"));
        detailMock.mockRejectedValue(new Error("offline"));

        await act(async () => { await result.current.submit({ body: PAYMENT_BODY }); });

        await waitFor(() => expect(onRefreshResult).toHaveBeenCalledWith(false));
    });

    test("a 409 refreshes the detail and rethrows", async () => {
        recordPurchaseOrderPaymentMock.mockRejectedValueOnce(new ApiClientError(409, "PO sudah berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
        const { qc, result } = setup();
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");

        await act(async () => { await result.current.submit({ body: PAYMENT_BODY }).catch(() => undefined); });

        await waitFor(() => expect(invalidateSpy).toHaveBeenCalledWith(expect.objectContaining({ queryKey: purchasePoKeys.detail("po-a") })));
        await waitFor(() => expect(detailMock).toHaveBeenCalledWith("po-a"));
    });

    test("a rejected resend keeps the uncertain state, the key, and the payload (FS12)", async () => {
        recordPurchaseOrderPaymentMock
            .mockRejectedValueOnce(lostAnswer())
            .mockRejectedValueOnce(new ApiClientError(422, "Nominal melebihi", { code: "VALIDATION_ERROR" }))
            .mockResolvedValueOnce({ slug: "po-a", version: 4 });
        const { result } = setup();

        await act(async () => { await result.current.submit({ body: PAYMENT_BODY }).catch(() => undefined); });
        await waitFor(() => expect(result.current.status).toBe("uncertain"));
        await act(async () => { await result.current.resend().catch(() => undefined); });

        expect(result.current.status).toBe("uncertain");
        expect(result.current.postReplayRejection).toBeNull();
        expect(result.current.canResend).toBe(true);
        await act(async () => { await result.current.resend(); });
        const [first, second, third] = recordPurchaseOrderPaymentMock.mock.calls.map((call) => call[1] as Record<string, unknown>);
        expect(second).toEqual(first);
        expect(third).toEqual(first);
    });

    test("a resend refused with PURCHASE_ORDER_INVALID_STATUS keeps the uncertain state (FS12)", async () => {
        recordPurchaseOrderPaymentMock
            .mockRejectedValueOnce(lostAnswer())
            .mockRejectedValueOnce(new ApiClientError(422, "PO tidak dapat dibayar", { code: "PURCHASE_ORDER_INVALID_STATUS" }));
        const { result } = setup();

        await act(async () => { await result.current.submit({ body: PAYMENT_BODY }).catch(() => undefined); });
        await waitFor(() => expect(result.current.status).toBe("uncertain"));
        await act(async () => { await result.current.resend().catch(() => undefined); });

        expect(result.current.status).toBe("uncertain");
        expect(result.current.postReplayRejection).toBeNull();
        expect(result.current.canResend).toBe(true);
    });

    test("a changed PO identity before Kirim Ulang sends no request", async () => {
        recordPurchaseOrderPaymentMock.mockRejectedValueOnce(lostAnswer());
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
        const store = createStore();
        const wrapper = ({ children }: { children: ReactNode }) => (
            <Provider store={store}><QueryClientProvider client={qc}>{children}</QueryClientProvider></Provider>
        );
        const { result, rerender } = renderHook(({ slug }: { slug: string }) => useFormPurchaseOrderPayment(slug), { wrapper, initialProps: { slug: "po-a" } });

        await act(async () => { await result.current.submit({ body: PAYMENT_BODY }).catch(() => undefined); });
        await waitFor(() => expect(result.current.status).toBe("uncertain"));
        rerender({ slug: "po-b" });
        let sent: unknown;
        await act(async () => { sent = await result.current.resend().catch(() => "threw"); });

        expect(recordPurchaseOrderPaymentMock).toHaveBeenCalledTimes(1);
        expect(sent).toMatchObject({ sent: false });
    });

    test("two parallel submits send one request", async () => {
        let release: (value: unknown) => void = () => undefined;
        recordPurchaseOrderPaymentMock.mockReturnValueOnce(new Promise((resolve) => { release = resolve; }));
        const { result } = setup();

        let results: Array<{ sent: boolean }> = [];
        await act(async () => {
            const pending = Promise.all([result.current.submit({ body: PAYMENT_BODY }), result.current.submit({ body: PAYMENT_BODY })]);
            release({ slug: "po-a", version: 4 });
            results = await pending;
        });

        expect(recordPurchaseOrderPaymentMock).toHaveBeenCalledTimes(1);
        expect(results.filter((entry) => entry.sent)).toHaveLength(1);
    });

    test("a 422 keeps the dialog form and does not refresh the detail", async () => {
        recordPurchaseOrderPaymentMock.mockRejectedValueOnce(new ApiClientError(422, "Nominal melebihi", { code: "VALIDATION_ERROR" }));
        const { qc, result } = setup();
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");

        await act(async () => { await result.current.submit({ body: PAYMENT_BODY }).catch(() => undefined); });

        expect(invalidateSpy).not.toHaveBeenCalledWith(expect.objectContaining({ queryKey: purchasePoKeys.detail("po-a") }));
        expect(detailMock).not.toHaveBeenCalled();
    });
});

describe("the old term pay hook", () => {
    test("is gone: payments go through the ledger hooks", async () => {
        const hooks = await import("@/features/purchase/po/use.po");
        expect("useActionPurchaseOrderPayTerm" in hooks).toBe(false);
    });
});

const CANCEL_BODY = { note: "Salah rekening", expected_version: 3 };

describe("useFormPurchaseOrderPaymentCancel (AC8b, BE-SEC-04)", () => {
    const setup = (onRefreshResult?: (fresh: boolean) => void) => {
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
        const store = createStore();
        const qcWrapper = ({ children }: { children: ReactNode }) => (
            <Provider store={store}><QueryClientProvider client={qc}>{children}</QueryClientProvider></Provider>
        );
        const hook = renderHook(() => useFormPurchaseOrderPaymentCancel("po-a", "pay-a", onRefreshResult), { wrapper: qcWrapper });
        return { qc, ...hook };
    };
    beforeEach(() => { cancelPurchaseOrderPaymentMock.mockReset(); detailMock.mockReset(); detailMock.mockResolvedValue({ slug: "po-a", version: 4 }); });

    test("sends the body with a UUID idempotency key and marks the purchase and forecast reads stale", async () => {
        cancelPurchaseOrderPaymentMock.mockResolvedValue({ slug: "po-a", payment_status: "UNPAID" });
        const { qc, result } = setup();
        await qc.query(poQueries.detail("po-a"));
        detailMock.mockClear();
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");

        await act(async () => { await result.current.submit({ body: CANCEL_BODY }); });

        expect(cancelPurchaseOrderPaymentMock).toHaveBeenCalledTimes(1);
        const [slug, paymentSlug, body] = cancelPurchaseOrderPaymentMock.mock.calls[0] as [string, string, Record<string, unknown>];
        expect([slug, paymentSlug]).toEqual(["po-a", "pay-a"]);
        expect(body).toEqual({ ...CANCEL_BODY, idempotency_key: expect.stringMatching(/^[0-9a-f-]{36}$/) });
        await waitFor(() => expect(detailMock).toHaveBeenCalledWith("po-a"));
        const roots = invalidateSpy.mock.calls.map(([filters]) => filters?.queryKey?.[0]);
        expect(roots).toContain("purchase-po");
        expect(roots).toContain("forecast-rm");
    });

    test("a lost answer keeps the key and Kirim Ulang resends the same key and payload", async () => {
        cancelPurchaseOrderPaymentMock.mockRejectedValueOnce(lostAnswer()).mockResolvedValueOnce({ slug: "po-a", version: 4 });
        const { result } = setup();

        await act(async () => { await result.current.submit({ body: CANCEL_BODY }).catch(() => undefined); });
        await waitFor(() => expect(result.current.status).toBe("uncertain"));
        expect(result.current.canResend).toBe(true);
        await act(async () => { await result.current.resend(); });

        expect(cancelPurchaseOrderPaymentMock).toHaveBeenCalledTimes(2);
        const [first, second] = cancelPurchaseOrderPaymentMock.mock.calls.map((call) => call[2] as Record<string, unknown>);
        expect(second).toEqual(first);
    });

    test("a definite failure then an edited note sends a new key", async () => {
        cancelPurchaseOrderPaymentMock
            .mockRejectedValueOnce(new ApiClientError(422, "Catatan wajib", { code: "VALIDATION_ERROR" }))
            .mockResolvedValueOnce({ slug: "po-a", version: 4 });
        const { result } = setup();

        await act(async () => { await result.current.submit({ body: CANCEL_BODY }).catch(() => undefined); });
        // The dialog acknowledges the rejected attempt before the user edits the note.
        await waitFor(() => expect(result.current.firstSendFailure).not.toBeNull());
        act(() => result.current.acknowledge(result.current.firstSendFailure!.key));
        await act(async () => { await result.current.submit({ body: { ...CANCEL_BODY, note: "Salah nominal" } }); });

        expect(cancelPurchaseOrderPaymentMock).toHaveBeenCalledTimes(2);
        const [first, second] = cancelPurchaseOrderPaymentMock.mock.calls.map((call) => call[2] as Record<string, unknown>);
        expect(second?.note).toBe("Salah nominal");
        expect(second?.idempotency_key).not.toBe(first?.idempotency_key);
    });

    test("a changed PO identity before Kirim Ulang sends no request", async () => {
        cancelPurchaseOrderPaymentMock.mockRejectedValueOnce(lostAnswer());
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
        const store = createStore();
        const qcWrapper = ({ children }: { children: ReactNode }) => (
            <Provider store={store}><QueryClientProvider client={qc}>{children}</QueryClientProvider></Provider>
        );
        const { result, rerender } = renderHook(({ slug }: { slug: string }) => useFormPurchaseOrderPaymentCancel(slug, "pay-a"), { wrapper: qcWrapper, initialProps: { slug: "po-a" } });

        await act(async () => { await result.current.submit({ body: CANCEL_BODY }).catch(() => undefined); });
        await waitFor(() => expect(result.current.status).toBe("uncertain"));
        rerender({ slug: "po-b" });
        let sent: unknown;
        await act(async () => { sent = await result.current.resend().catch(() => "threw"); });

        expect(cancelPurchaseOrderPaymentMock).toHaveBeenCalledTimes(1);
        expect(sent).toMatchObject({ sent: false });
    });

    test("a refresh that fails after a committed cancel goes to the page notice, not to a failed cancel", async () => {
        cancelPurchaseOrderPaymentMock.mockResolvedValue({ slug: "po-a", version: 4 });
        const onRefreshResult = vi.fn();
        const { qc, result } = setup(onRefreshResult);
        await qc.query(poQueries.detail("po-a"));
        detailMock.mockRejectedValue(new Error("offline"));
        let sent: unknown;

        await act(async () => { sent = await result.current.submit({ body: CANCEL_BODY }); });

        expect(sent).toMatchObject({ sent: true });
        await waitFor(() => expect(onRefreshResult).toHaveBeenCalledWith(false));
        expect(result.current.status).not.toBe("failure");
        expect(result.current.status).not.toBe("uncertain");
        expect(result.current.firstSendFailure).toBeNull();
    });

    test("a 409 refreshes the detail and rethrows", async () => {
        cancelPurchaseOrderPaymentMock.mockRejectedValueOnce(new ApiClientError(409, "PO sudah berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
        const { qc, result } = setup();
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");

        await act(async () => { await result.current.submit({ body: CANCEL_BODY }).catch(() => undefined); });

        await waitFor(() => expect(invalidateSpy).toHaveBeenCalledWith(expect.objectContaining({ queryKey: purchasePoKeys.detail("po-a") })));
        await waitFor(() => expect(detailMock).toHaveBeenCalledWith("po-a"));
    });

    test("a 422 does not refresh the detail", async () => {
        cancelPurchaseOrderPaymentMock.mockRejectedValueOnce(new ApiClientError(422, "Catatan wajib", { code: "VALIDATION_ERROR" }));
        const { qc, result } = setup();
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
        await act(async () => { await result.current.submit({ body: CANCEL_BODY }).catch(() => undefined); });
        expect(invalidateSpy).not.toHaveBeenCalledWith(expect.objectContaining({ queryKey: purchasePoKeys.detail("po-a") }));
        expect(detailMock).not.toHaveBeenCalled();
    });
});

describe("usePurchaseOrderTableState scope", () => {
    test("syncs the input when navigation changes the route search", () => {
        const onPatch = vi.fn();
        const { result, rerender } = renderHook(
            ({ searchValues }: { searchValues: { category: "LOCAL" | "IMPORT" | "FRAGRANCE"; search: string } }) =>
                usePurchaseOrderTableState({ mode: "draft", searchValues, onPatch }),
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
                () => usePurchaseOrderTableState({ mode: "draft", searchValues: { category: "LOCAL" }, onPatch }),
                { wrapper },
            );

            act(() => result.current.setSearch("katun"));
            await act(async () => vi.advanceTimersByTime(500));

            expect(onPatch).toHaveBeenCalledWith({ search: "katun", page: 1 });
        } finally {
            vi.useRealTimers();
        }
    });

    test.each([undefined, "ORDERED", "DRAFT"] as const)(
        "mode draft ignores incoming status %s and sends canonical scope",
        (status) => {
            const { result } = renderHook(
                () =>
                    usePurchaseOrderTableState({
                        mode: "draft",
                        searchValues: { status, category: "LOCAL" },
                        onPatch: vi.fn(),
                    }),
                { wrapper },
            );
            expect(result.current.mode).toBe("draft");
            expect(result.current.queryParams.scope).toBe("draft");
            expect(result.current.queryParams.status).toBeUndefined();
        },
    );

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

describe("approval preview hook", () => {
    beforeEach(() => {
        approvePurchaseOrderMock.mockReset();
        getPurchaseOrderApprovalPreviewMock.mockReset();
    });

    test("does not fetch while the dialog is closed", async () => {
        const { result } = renderHook(() => usePurchaseOrderApprovalPreview("po-a", 2, false), { wrapper });
        await waitFor(() => expect(result.current.fetchStatus).toBe("idle"));
        expect(getPurchaseOrderApprovalPreviewMock).not.toHaveBeenCalled();
    });

    test("a 409 on approve invalidates the preview so the rate reloads", async () => {
        approvePurchaseOrderMock.mockRejectedValueOnce(Object.assign(new Error("Kurs berubah"), { status: 409 }));
        detailMock.mockResolvedValue({ slug: "po-a", version: 2 });
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const qcWrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
        const { result } = renderHook(() => useActionPurchaseOrder(), { wrapper: qcWrapper });
        result.current.approve.mutate({ slug: "po-a", body: { expected_version: 2,idempotency_key: KEY, document: new File(["x"], "ttd.pdf", { type: "application/pdf" }) } });
        await waitFor(() => expect(approvePurchaseOrderMock).toHaveBeenCalledTimes(1));
        await waitFor(() => {
            const keys = invalidateSpy.mock.calls.flatMap((call) => {
                const filter = call[0];
                return filter && "queryKey" in filter && filter.queryKey ? [JSON.stringify(filter.queryKey)] : [];
            });
            expect(keys).toContain(JSON.stringify(purchasePoKeys.approvalPreview("po-a")));
        });
    });

    test("term document upload invalidates the PO detail", async () => {
        uploadTermDocumentMock.mockResolvedValueOnce({ slug: "potd-1" });
        detailMock.mockResolvedValue({ slug: "po-a", version: 3 });
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const qcWrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
        const { result } = renderHook(() => useActionPurchaseOrderTermDocument(), { wrapper: qcWrapper });
        await act(async () => {
            await result.current.upload.mutateAsync({ slug: "po-a", termSlug: "pot-1", file: new File(["%PDF-"], "a.pdf", { type: "application/pdf" }), document_type: "OTHER", title: "A", idempotency_key: crypto.randomUUID() });
        });
        expect(uploadTermDocumentMock).toHaveBeenCalledWith("po-a", "pot-1", expect.objectContaining({ title: "A" }));
        expect(invalidateSpy).toHaveBeenCalledWith(expect.objectContaining({ queryKey: purchasePoKeys.detail("po-a") }));
    });
});

describe("draft PO core hooks (BR2, BR13)", () => {
    beforeEach(() => {
        listMock.mockReset();
        historyMock.mockReset();
        replaceDraftMock.mockReset();
    });

    test("the PO feed sends the tab and keeps the page size of 25 (BR2)", async () => {
        listMock.mockResolvedValue({ items: [{ slug: "po-1" }], total: 1, page: 1, take: 25, query: {} });
        const { result } = renderHook(() => usePurchaseOrderInfinite({ tab: "waiting_approval" }), { wrapper });
        await waitFor(() => expect(result.current.data).toBeDefined());
        expect(listMock.mock.calls).toEqual([[{ tab: "waiting_approval", page: 1, take: 25 }]]);
    });

    test("the history waits for a slug (skipToken) and appends the next page of 20 (BR13)", async () => {
        historyMock
            .mockResolvedValueOnce({ items: [], total: 25, page: 1, take: 20 })
            .mockResolvedValueOnce({ items: [], total: 25, page: 2, take: 20 });
        const { result, rerender } = renderHook(({ slug }) => usePurchaseOrderHistory(slug), { wrapper, initialProps: { slug: null as string | null } });
        expect(result.current.fetchStatus).toBe("idle");
        await result.current.refetch();
        expect(historyMock).not.toHaveBeenCalled();
        rerender({ slug: "po-a" });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(result.current.hasNextPage).toBe(true);
        await act(async () => {
            await result.current.fetchNextPage();
        });
        expect(historyMock.mock.calls).toEqual([["po-a", { page: 1, take: 20 }], ["po-a", { page: 2, take: 20 }]]);
        await waitFor(() => expect(result.current.hasNextPage).toBe(false));
    });

    test("replace passes the change_reason to the service (BR13)", async () => {
        replaceDraftMock.mockResolvedValueOnce({ slug: "po-a", version: 2 });
        const { result } = renderHook(() => useFormPurchaseOrder(), { wrapper });
        const body = { supplier_slug: "sup", expected_version: 1, change_reason: "Harga baru", items: [] };
        await act(async () => {
            await result.current.replace.mutateAsync({ slug: "po-a", body });
        });
        expect(replaceDraftMock.mock.calls).toEqual([["po-a", body]]);
    });
});
