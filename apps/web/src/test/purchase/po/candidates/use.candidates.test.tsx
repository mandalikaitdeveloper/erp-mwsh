/** @vitest-environment jsdom */
import { describe, expect, test, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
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

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
const apiFetchMock = vi.mocked(apiFetch);
// Each test queues its own responses; a leftover queued value must not leak into the next test.
beforeEach(() => apiFetchMock.mockReset());
const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        {children}
    </QueryClientProvider>
);

describe("category-scoped candidate hooks", () => {
    test("supplier comparison uses the exact category endpoint", async () => {
        apiFetchMock.mockResolvedValueOnce({ rm_slug: "rm-a", rm_code: null, rm_name: "RM A", uom: "KG", suppliers: [] });
        const { result } = renderHook(() => useRmCandidateSuppliers("IMPORT", "rm-a"), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/general/import/rm-a/suppliers");
    });

    test("add-to-draft keeps existing PO and candidate cache roots", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...fullDraftPoFixture, category: "FRAGRANCE" });
        const { result } = renderHook(() => useActionAddRmCandidateToPo("FRAGRANCE", true), { wrapper });
        result.current.mutate({
            rmSlug: "rm-a",
            body: {
                supplier_slug: "sup-a",
                qty: 1,
                unit_price: 1000,
                currency: "IDR",
                work_order_id: 1,
                expected_work_order_version: 1,
                month: 8,
                year: 2026,
            },
        });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po/candidates/fragrance/rm-a/add-to-draft",
            expect.objectContaining({ method: "POST", json: expect.objectContaining({ idempotency_key: expect.stringMatching(/^[0-9a-f-]{36}$/) }) }),
        );
    });

    test("add-to-draft reuses the key for a retried payload and renews it after success (FS10)", async () => {
        const body = { supplier_slug: "sup-a", qty: 1, unit_price: 1000, currency: "IDR" as const, work_order_id: 1, expected_work_order_version: 1, month: 8, year: 2026 };
        apiFetchMock.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce({ ...fullDraftPoFixture, category: "FRAGRANCE" }).mockResolvedValueOnce({ ...fullDraftPoFixture, category: "FRAGRANCE" });
        const { result } = renderHook(() => useActionAddRmCandidateToPo("FRAGRANCE", true), { wrapper });
        const keyOf = (call: number) => (apiFetchMock.mock.calls[call]?.[1] as { json: { idempotency_key: string } }).json.idempotency_key;
        await result.current.mutateAsync({ rmSlug: "rm-a", body }).catch(() => undefined);
        await result.current.mutateAsync({ rmSlug: "rm-a", body });
        expect(keyOf(1)).toBe(keyOf(0));
        await result.current.mutateAsync({ rmSlug: "rm-a", body });
        expect(keyOf(2)).not.toBe(keyOf(1));
    });
});

describe("add-to-draft conflicts refresh what the buyer confirmed against", () => {
    const body = { supplier_slug: "sup-a", qty: 1, unit_price: 1000, currency: "IDR" as const, work_order_id: 1, expected_work_order_version: 1, month: 8, year: 2026 };
    const seeded = () => {
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        qc.setQueryData(candidatesKeys.list("FRAGRANCE", { month: 8, year: 2026 }), { items: [] });
        qc.setQueryData(candidatesKeys.suppliers("FRAGRANCE", "rm-a"), { suppliers: [] });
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
        const { result } = renderHook(() => useActionAddRmCandidateToPo("FRAGRANCE", true), { wrapper: client });
        await result.current.mutateAsync({ rmSlug: "rm-a", body }).catch(() => undefined);
        await waitFor(() => expect(qc.getQueryState(candidatesKeys.list("FRAGRANCE", { month: 8, year: 2026 }))?.isInvalidated).toBe(true));
        expect(qc.getQueryState(candidatesKeys.suppliers("FRAGRANCE", "rm-a"))?.isInvalidated).toBe(true);
        expect(qc.getQueryState(purchasePoKeys.list({}))?.isInvalidated).toBe(false);
    });

    test("another failure refreshes nothing and keeps the key for a retry", async () => {
        const { qc, client } = seeded();
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(500, "Gagal")).mockResolvedValueOnce({ ...fullDraftPoFixture, category: "FRAGRANCE" });
        const { result } = renderHook(() => useActionAddRmCandidateToPo("FRAGRANCE", true), { wrapper: client });
        await result.current.mutateAsync({ rmSlug: "rm-a", body }).catch(() => undefined);
        expect(qc.getQueryState(candidatesKeys.list("FRAGRANCE", { month: 8, year: 2026 }))?.isInvalidated).toBe(false);
        await result.current.mutateAsync({ rmSlug: "rm-a", body });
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
        await result.current.mutateAsync({ rmSlug: "rm-a", body: { work_order_id: 1, expected_version: 1, month: 8, year: 2026 } });
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/general/local/rm-a/work-order/approve", expect.objectContaining({ method: "POST" }));
        await waitFor(() => {
            expect(qc.getQueryState(candidatesKeys.list("LOCAL", { month: 8, year: 2026 }))?.isInvalidated).toBe(true);
            expect(qc.getQueryState([...forecastRmKeys.all, "list", { page: 1 }])?.isInvalidated).toBe(true);
        });
    });

    test("correction puts to the scoped endpoint and invalidates both caches", async () => {
        apiFetchMock.mockResolvedValueOnce({ quantity: 12, reason: null, version: 1, updated_by: "a@b.c", updated_at: null });
        const { qc, qcWrapper } = seededClient();
        const { result } = renderHook(() => useFormCandidateCorrection("FRAGRANCE"), { wrapper: qcWrapper });
        await result.current.mutateAsync({ rmSlug: "rm-a", body: { month: 8, year: 2026, quantity: 12, expected_version: 0 } });
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/fragrance/rm-a/correction", expect.objectContaining({ method: "PUT" }));
        await waitFor(() => {
            expect(qc.getQueryState(candidatesKeys.list("LOCAL", { month: 8, year: 2026 }))?.isInvalidated).toBe(true);
            expect(qc.getQueryState([...forecastRmKeys.all, "list", { page: 1 }])?.isInvalidated).toBe(true);
        });
    });

    test("delete correction sends DELETE to the scoped endpoint and invalidates both caches", async () => {
        apiFetchMock.mockResolvedValueOnce({ message: "Usulan koreksi dihapus" });
        const { qc, qcWrapper } = seededClient();
        const { result } = renderHook(() => useActionDeleteCandidateCorrection("LOCAL"), { wrapper: qcWrapper });
        await result.current.mutateAsync({ rmSlug: "rm-a", body: { month: 8, year: 2026, expected_version: 1 } });
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/candidates/general/local/rm-a/correction", expect.objectContaining({ method: "DELETE" }));
        await waitFor(() => {
            expect(qc.getQueryState(candidatesKeys.list("LOCAL", { month: 8, year: 2026 }))?.isInvalidated).toBe(true);
            expect(qc.getQueryState([...forecastRmKeys.all, "list", { page: 1 }])?.isInvalidated).toBe(true);
        });
    });
});
