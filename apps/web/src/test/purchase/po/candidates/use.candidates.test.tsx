/** @vitest-environment jsdom */
import { describe, expect, test, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { apiFetch } from "@/lib/api";
import {
    useActionAddRmCandidateToPo,
    useActionApproveCandidateWorkOrder,
    useFormCandidateCorrection,
    useActionDeleteCandidateCorrection,
    useRmCandidateSuppliers,
} from "@/features/purchase/po/candidates/use.candidates";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { ApiClientError } from "@/lib/api";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { fullDraftPoFixture } from "@/test/purchase/po/fixtures";
import {
    expectRecommendationReadsFetchedAgain,
    expectRecommendationReadsNotFetchedAgain,
    observeRecommendationReads,
} from "@/test/forecast/recommendation/recommendation-reads";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
const apiFetchMock = vi.mocked(apiFetch);
const ITEM_ID = "3f2b8a10-6c1d-4e55-9a7b-0d4c2e1f8a90";
const ROW = { workOrderId: 1, label: "SKU-A" };
const NO_GUARD = () => null;
const ADD_BODY = { supplier_slug: "sup-a", qty: 1, unit_price: 1000, currency: "IDR" as const, work_order_id: 1, expected_work_order_version: 1, month: 8, year: 2026 };
// Each test queues its own responses; a leftover queued value must not leak into the next test.
beforeEach(() => apiFetchMock.mockReset());
const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        {children}
    </QueryClientProvider>
);

describe("category-scoped candidate hooks", () => {
    test("supplier comparison uses the exact category endpoint", async () => {
        apiFetchMock.mockResolvedValueOnce({ item: { id: ITEM_ID, sku: "SKU-A", name: "Item A", type: "RM" }, item_unit: { id: 4, name: "KG" }, suppliers: [] });
        const { result } = renderHook(() => useRmCandidateSuppliers("IMPORT", ITEM_ID), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(apiFetchMock).toHaveBeenCalledWith(`/purchase/po/candidates/general/import/${ITEM_ID}/suppliers`);
    });

    test("add-to-draft keeps existing PO and candidate cache roots", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...fullDraftPoFixture, category: "FRAGRANCE" });
        const { result } = renderHook(() => useActionAddRmCandidateToPo(NO_GUARD), { wrapper });
        await act(async () => { await result.current.submit({ scope: "FRAGRANCE", itemId: ITEM_ID, ...ROW, body: ADD_BODY }); });
        expect(apiFetchMock).toHaveBeenCalledWith(
            `/purchase/po/candidates/fragrance/${ITEM_ID}/add-to-draft`,
            expect.objectContaining({ method: "POST", throwOnUnknownOutcome: true, json: expect.objectContaining({ idempotency_key: expect.stringMatching(/^[0-9a-f-]{36}$/) }) }),
        );
    });

    test("add-to-draft keeps the key and the payload of a lost answer for 'Kirim Ulang', and renews the key after success (FS10, P1-R1-F4)", async () => {
        apiFetchMock.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce({ ...fullDraftPoFixture, category: "FRAGRANCE" }).mockResolvedValueOnce({ ...fullDraftPoFixture, category: "FRAGRANCE" });
        const { result } = renderHook(() => useActionAddRmCandidateToPo(NO_GUARD), { wrapper });
        const keyOf = (call: number) => (apiFetchMock.mock.calls[call]?.[1] as { json: { idempotency_key: string } }).json.idempotency_key;
        await act(async () => { await result.current.submit({ scope: "FRAGRANCE", itemId: ITEM_ID, ...ROW, body: ADD_BODY }).catch(() => undefined); });
        expect(result.current.status).toBe("uncertain");
        // A changed payload cannot start a second command while the first is unknown.
        await act(async () => { await result.current.submit({ scope: "FRAGRANCE", itemId: ITEM_ID, ...ROW, body: { ...ADD_BODY, qty: 5 } }); });
        expect(apiFetchMock).toHaveBeenCalledTimes(1);
        await act(async () => { await result.current.resend(); });
        expect(keyOf(1)).toBe(keyOf(0));
        expect(apiFetchMock.mock.calls[1]?.[1]).toMatchObject({ json: { qty: 1 } });
        await act(async () => { await result.current.submit({ scope: "FRAGRANCE", itemId: ITEM_ID, ...ROW, body: ADD_BODY }); });
        expect(keyOf(2)).not.toBe(keyOf(1));
    });
});

describe("add-to-draft conflicts refresh what the buyer confirmed against", () => {
    const body = { supplier_slug: "sup-a", qty: 1, unit_price: 1000, currency: "IDR" as const, work_order_id: 1, expected_work_order_version: 1, month: 8, year: 2026 };
    const seeded = () => {
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        qc.setQueryData(candidatesKeys.list("FRAGRANCE", { month: 8, year: 2026 }), { items: [] });
        qc.setQueryData(candidatesKeys.suppliers("FRAGRANCE", ITEM_ID), { suppliers: [] });
        qc.setQueryData(purchasePoKeys.list({}), { items: [] });
        const client = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
        return { qc, client };
    };

    test.each([
        ["a stale Work Order version (409)", new ApiClientError(409, "Versi WO berubah", { code: "STALE_RM_WORK_ORDER" })],
        ["an allocation overflow", new ApiClientError(422, "Qty melebihi sisa", { code: "WORK_ORDER_ALLOCATION_OVERFLOW" })],
    ])("%s marks the WO rows and supplier quotes stale, and leaves the PO lists alone", async (_, error) => {
        const { qc, client } = seeded();
        apiFetchMock.mockRejectedValueOnce(error);
        const { result } = renderHook(() => useActionAddRmCandidateToPo(NO_GUARD), { wrapper: client });
        await act(async () => { await result.current.submit({ scope: "FRAGRANCE", itemId: ITEM_ID, ...ROW, body }).catch(() => undefined); });
        await waitFor(() => expect(qc.getQueryState(candidatesKeys.list("FRAGRANCE", { month: 8, year: 2026 }))?.isInvalidated).toBe(true));
        expect(qc.getQueryState(candidatesKeys.suppliers("FRAGRANCE", ITEM_ID))?.isInvalidated).toBe(true);
        expect(qc.getQueryState(purchasePoKeys.list({}))?.isInvalidated).toBe(false);
    });

    test("another failure refreshes nothing and keeps the key for a retry", async () => {
        const { qc, client } = seeded();
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(500, "Gagal")).mockResolvedValueOnce({ ...fullDraftPoFixture, category: "FRAGRANCE" });
        const { result } = renderHook(() => useActionAddRmCandidateToPo(NO_GUARD), { wrapper: client });
        await act(async () => { await result.current.submit({ scope: "FRAGRANCE", itemId: ITEM_ID, ...ROW, body }).catch(() => undefined); });
        expect(qc.getQueryState(candidatesKeys.list("FRAGRANCE", { month: 8, year: 2026 }))?.isInvalidated).toBe(false);
        await act(async () => { await result.current.resend(); });
        const keyOf = (call: number) => (apiFetchMock.mock.calls[call]?.[1] as { json: { idempotency_key: string } }).json.idempotency_key;
        expect(keyOf(1)).toBe(keyOf(0));
    });
});

describe("candidate Work Order approval and correction hooks", () => {
    function seededClient() {
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        qc.setQueryData(candidatesKeys.list("LOCAL", { month: 8, year: 2026 }), []);
        qc.setQueryData([...forecastRmKeys.all, "list", { page: 1 }], { items: [] });
        const qcWrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
        return { qc, qcWrapper };
    }

    test("approve posts to the scoped endpoint and invalidates candidates AND forecast-rm caches", async () => {
        apiFetchMock.mockResolvedValueOnce({ id: 1, version: 2, status: "APPROVED", quantity: 10, approved_by: "a@b.c", approved_at: null });
        const { qc, qcWrapper } = seededClient();
        const { result } = renderHook(() => useActionApproveCandidateWorkOrder("LOCAL"), { wrapper: qcWrapper });
        await result.current.mutateAsync({ itemId: ITEM_ID, body: { work_order_id: 1, expected_version: 1, month: 8, year: 2026 } });
        expect(apiFetchMock).toHaveBeenCalledWith(`/purchase/po/candidates/general/local/${ITEM_ID}/work-order/approve`, expect.objectContaining({ method: "POST" }));
        await waitFor(() => {
            expect(qc.getQueryState(candidatesKeys.list("LOCAL", { month: 8, year: 2026 }))?.isInvalidated).toBe(true);
            expect(qc.getQueryState([...forecastRmKeys.all, "list", { page: 1 }])?.isInvalidated).toBe(true);
        });
    });

    test("correction puts to the scoped endpoint and invalidates both caches", async () => {
        apiFetchMock.mockResolvedValueOnce({ quantity: 12, reason: null, version: 1, updated_by: "a@b.c", updated_at: null });
        const { qc, qcWrapper } = seededClient();
        const { result } = renderHook(() => useFormCandidateCorrection("FRAGRANCE"), { wrapper: qcWrapper });
        await result.current.mutateAsync({ itemId: ITEM_ID, body: { month: 8, year: 2026, quantity: 12, expected_version: 0 } });
        expect(apiFetchMock).toHaveBeenCalledWith(`/purchase/po/candidates/fragrance/${ITEM_ID}/correction`, expect.objectContaining({ method: "PUT" }));
        await waitFor(() => {
            expect(qc.getQueryState(candidatesKeys.list("LOCAL", { month: 8, year: 2026 }))?.isInvalidated).toBe(true);
            expect(qc.getQueryState([...forecastRmKeys.all, "list", { page: 1 }])?.isInvalidated).toBe(true);
        });
    });

    test("delete correction sends DELETE to the scoped endpoint and invalidates both caches", async () => {
        apiFetchMock.mockResolvedValueOnce({ message: "Usulan koreksi dihapus" });
        const { qc, qcWrapper } = seededClient();
        const { result } = renderHook(() => useActionDeleteCandidateCorrection("LOCAL"), { wrapper: qcWrapper });
        await result.current.mutateAsync({ itemId: ITEM_ID, body: { month: 8, year: 2026, expected_version: 1 } });
        expect(apiFetchMock).toHaveBeenCalledWith(`/purchase/po/candidates/general/local/${ITEM_ID}/correction`, expect.objectContaining({ method: "DELETE" }));
        await waitFor(() => {
            expect(qc.getQueryState(candidatesKeys.list("LOCAL", { month: 8, year: 2026 }))?.isInvalidated).toBe(true);
            expect(qc.getQueryState([...forecastRmKeys.all, "list", { page: 1 }])?.isInvalidated).toBe(true);
        });
    });
});

const RECOMMENDATION_READS_CALLS = [
    [{ queryKey: ["forecast.recommendation"], type: "all" }],
    [{ queryKey: ["purchase.po.recommendation-approval"] }],
];

// The Kandidat WO writers change the WO stage, the quantity, and the history of a Recommendation unit (BR16, BR22).
describe("Recommendation reads after a Kandidat WO writer (T20)", () => {
    const addBody = { supplier_slug: "sup-a", qty: 1, unit_price: 1000, currency: "IDR" as const, work_order_id: 1, expected_work_order_version: 1, month: 8, year: 2026 };
    const writers = [
        {
            name: "add-to-draft",
            // S2-R2-F2: the exact calls, both arguments. The Recommendation reads come last, after the old list.
            calls: [[{ queryKey: ["purchase-po-candidates"], type: "all" }], [{ queryKey: ["purchase-po"], type: "all" }], ...RECOMMENDATION_READS_CALLS],
            answer: { ...fullDraftPoFixture, category: "FRAGRANCE" },
            mount: (client: QueryClient) => {
                const result = mountWith(client, () => useActionAddRmCandidateToPo(NO_GUARD));
                return () => result.current.submit({ scope: "FRAGRANCE", itemId: ITEM_ID, ...ROW, body: addBody });
            },
        },
        {
            name: "approve",
            calls: [[{ queryKey: ["purchase-po-candidates"], type: "all" }], [{ queryKey: ["forecast-rm"], type: "all" }], ...RECOMMENDATION_READS_CALLS],
            answer: { id: 1, version: 2, status: "APPROVED", quantity: 10, approved_by: "a@b.c", approved_at: null },
            mount: (client: QueryClient) => {
                const result = mountWith(client, () => useActionApproveCandidateWorkOrder("LOCAL"));
                return () => result.current.mutateAsync({ itemId: ITEM_ID, body: { work_order_id: 1, expected_version: 1, month: 8, year: 2026 } });
            },
        },
        {
            name: "correction",
            calls: [[{ queryKey: ["purchase-po-candidates"], type: "all" }], [{ queryKey: ["forecast-rm"], type: "all" }], ...RECOMMENDATION_READS_CALLS],
            answer: { quantity: 12, reason: null, version: 1, updated_by: "a@b.c", updated_at: null },
            mount: (client: QueryClient) => {
                const result = mountWith(client, () => useFormCandidateCorrection("FRAGRANCE"));
                return () => result.current.mutateAsync({ itemId: ITEM_ID, body: { month: 8, year: 2026, quantity: 12, expected_version: 0 } });
            },
        },
        {
            name: "correction delete",
            calls: [[{ queryKey: ["purchase-po-candidates"], type: "all" }], [{ queryKey: ["forecast-rm"], type: "all" }], ...RECOMMENDATION_READS_CALLS],
            answer: { message: "Usulan koreksi dihapus" },
            mount: (client: QueryClient) => {
                const result = mountWith(client, () => useActionDeleteCandidateCorrection("LOCAL"));
                return () => result.current.mutateAsync({ itemId: ITEM_ID, body: { month: 8, year: 2026, expected_version: 1 } });
            },
        },
    ];
    function mountWith<T>(client: QueryClient, hook: () => T): { current: T } {
        return renderHook(hook, { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> }).result;
    }
    const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

    test.each(writers)("$name fetches the stage, blockers, totals, and history again", async ({ answer, mount }) => {
        const client = newClient();
        const reads = observeRecommendationReads(client);
        await reads.ready();
        const send = mount(client);
        apiFetchMock.mockResolvedValueOnce(answer);

        await act(async () => { await send(); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    test.each(writers)("$name invalidates exactly its old list plus the Recommendation reads", async ({ answer, mount, calls }) => {
        const client = newClient();
        const invalidate = vi.spyOn(client, "invalidateQueries");
        const send = mount(client);
        apiFetchMock.mockResolvedValueOnce(answer);

        await act(async () => { await send(); });

        expect(invalidate.mock.calls).toEqual(calls);
    });

    test.each(writers)("a refused $name fetches no Recommendation read again", async ({ mount }) => {
        const client = newClient();
        const reads = observeRecommendationReads(client);
        await reads.ready();
        const send = mount(client);
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(500, "Gagal"));

        await act(async () => { await send().catch(() => undefined); });

        expectRecommendationReadsNotFetchedAgain(reads);
        reads.stop();
    });
});
