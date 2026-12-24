/** @vitest-environment jsdom */
import { describe, expect, test, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import * as candidatesService from "@/features/purchase/po/candidates/candidates.service";
import { act } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { errorAtom, notificationAtom } from "@/shared/store";
import { useActionBulkApproveWorkOrders, useDraftBulkApprove } from "@/features/purchase/po/candidates/use.candidates";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import type { ResponsePurchaseRmCandidateBulkApproveDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { bulkApproveResult } from "../fixtures";
import {
    expectRecommendationReadsFetchedAgain,
    expectRecommendationReadsNotFetchedAgain,
    observeRecommendationReads,
} from "@/test/forecast/recommendation/recommendation-reads";

// Hook test: only the service below it is mocked (FQ03). The request path and body are asserted in candidates.bulk.service.test.ts.
vi.mock("@/features/purchase/po/candidates/candidates.service");
const permissions = vi.hoisted(() => ({ denied: new Set<string>() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (key: string) => !permissions.denied.has(key) }) }));
const bulkMock = vi.mocked(candidatesService.approveCandidateWorkOrderBulk);
beforeEach(() => bulkMock.mockReset());

const partial: ResponsePurchaseRmCandidateBulkApproveDTO = {
    approved_count: 1,
    failed_count: 1,
    results: [
        bulkApproveResult(1, true),
        { work_order_id: 2, status: "FAILED", code: "NOT_DRAFT", message: "Work Order harus DRAFT untuk di-approve", work_order: null },
    ],
};

function seeded() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    qc.setQueryData(candidatesKeys.list("LOCAL", { month: 8, year: 2026 }), []);
    qc.setQueryData([...forecastRmKeys.all, "list", { page: 1 }], { items: [] });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    return { qc, wrapper };
}

describe("useActionBulkApproveWorkOrders (AC25)", () => {
    test("a partial result resolves with the per-row outcome and refreshes both screens", async () => {
        bulkMock.mockResolvedValueOnce(partial);
        const { qc, wrapper } = seeded();
        const { result } = renderHook(() => useActionBulkApproveWorkOrders(), { wrapper });
        const data = await result.current.mutateAsync({ scope: "LOCAL", body: { rows: [{ work_order_id: 1, expected_version: 1 }, { work_order_id: 2, expected_version: 1 }] } });
        expect(data.results[1]?.code).toBe("NOT_DRAFT");
        expect(bulkMock.mock.calls).toEqual([["LOCAL", { rows: [{ work_order_id: 1, expected_version: 1 }, { work_order_id: 2, expected_version: 1 }] }]]);
        await waitFor(() => {
            expect(qc.getQueryState(candidatesKeys.list("LOCAL", { month: 8, year: 2026 }))?.isInvalidated).toBe(true);
            expect(qc.getQueryState([...forecastRmKeys.all, "list", { page: 1 }])?.isInvalidated).toBe(true);
        });
    });

    test("a rejected call (400/403) leaves both caches untouched", async () => {
        bulkMock.mockRejectedValueOnce(new Error("403"));
        const { qc, wrapper } = seeded();
        const { result } = renderHook(() => useActionBulkApproveWorkOrders(), { wrapper });
        await result.current.mutateAsync({ scope: "LOCAL", body: { rows: [{ work_order_id: 1, expected_version: 1 }] } }).catch(() => undefined);
        expect(qc.getQueryState(candidatesKeys.list("LOCAL", { month: 8, year: 2026 }))?.isInvalidated).toBe(false);
        expect(qc.getQueryState([...forecastRmKeys.all, "list", { page: 1 }])?.isInvalidated).toBe(false);
    });

    test("a 200 fetches the Recommendation stage, blockers, totals, and history again (T20)", async () => {
        const { qc, wrapper } = seeded();
        const reads = observeRecommendationReads(qc);
        await reads.ready();
        const { result } = renderHook(() => useActionBulkApproveWorkOrders(), { wrapper });
        bulkMock.mockResolvedValueOnce(partial);

        await act(async () => { await result.current.mutateAsync({ scope: "LOCAL", body: { rows: [{ work_order_id: 1, expected_version: 1 }] } }); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    test("a rejected call fetches no Recommendation read again (T20)", async () => {
        const { qc, wrapper } = seeded();
        const reads = observeRecommendationReads(qc);
        await reads.ready();
        const { result } = renderHook(() => useActionBulkApproveWorkOrders(), { wrapper });
        bulkMock.mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak"));

        await act(async () => { await result.current.mutateAsync({ scope: "LOCAL", body: { rows: [{ work_order_id: 1, expected_version: 1 }] } }).catch(() => undefined); });

        expectRecommendationReadsNotFetchedAgain(reads);
        reads.stop();
    });
});

// wo-single-approval AC24, AC25, AB8: the Purchase Draft review of the shared selection (one category per panel).
describe("useDraftBulkApprove", () => {
    const candidate = (id: number, patch: Partial<ResponsePurchaseRmCandidateBucketDTO> = {}): ResponsePurchaseRmCandidateBucketDTO => ({
        item: { id: `item-${id}`, sku: `SKU-${id}`, name: `Item ${id}`, type: "RM" }, item_unit: { id: 4, name: "KG" },
        unit: { id: 4, name: "KG" }, item_unit_ratio: { n: "1", d: "1" }, item_unit_qty: 0, month: 8, year: 2026, approved_qty: 0,
        work_order_id: id, work_order_version: 1, work_order_released: true, work_order_status: "DRAFT", work_order_quantity: id * 10, correction: null,
        supplier_slug: "sup", supplier_name: "Sup", source: "LOCAL", unit_price: 1, currency: "IDR", min_buy: null, locked_rate: null,
        ...patch,
    });

    function setup(rows: ResponsePurchaseRmCandidateBucketDTO[], onApproved = vi.fn()) {
        const jotai = createStore();
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
        const wrapper = ({ children }: { children: ReactNode }) => (
            <Provider store={jotai}><QueryClientProvider client={qc}>{children}</QueryClientProvider></Provider>
        );
        const hook = renderHook(
            ({ list, viewKey }) => useDraftBulkApprove({ rows: list, category: "LOCAL", viewKey, onApproved }),
            { wrapper, initialProps: { list: rows, viewKey: "v1" } },
        );
        return { jotai, onApproved, ...hook };
    }

    beforeEach(() => permissions.denied.clear());

    test("splits the selected rows into eligible WO and skipped rows with their reason", () => {
        const { result } = setup([
            candidate(1),
            candidate(2, { work_order_status: "APPROVED" }),
            candidate(3, { correction: { quantity: 5, reason: null, version: 1, updated_by: null, updated_at: null } }),
        ]);
        expect(result.current.eligible).toEqual([{ key: "1", workOrderId: 1, version: 1, category: "LOCAL", name: "Item 1", code: "SKU-1", quantity: 10 }]);
        expect(result.current.eligible[0]).not.toHaveProperty("rm_name");
        expect(result.current.skipped.map((row) => [row.key, row.reason])).toEqual([
            ["2", "Work Order sudah disetujui"],
            ["3", "Work Order masih dalam koreksi"],
        ]);
    });

    test("without candidate-approve every DRAFT row is skipped with the permission reason", () => {
        permissions.denied.add("purchase:po:local:candidate-approve");
        const { result } = setup([candidate(1)]);
        expect(result.current.eligible).toEqual([]);
        expect(result.current.skipped.map((row) => row.reason)).toEqual(["Anda tidak memiliki izin approve kategori ini"]);
    });

    test("a refetch with a new version updates the eligible row, so a stale confirmation is refused (AB8)", async () => {
        const { result, rerender } = setup([candidate(1)]);
        const confirmed = result.current.eligible;
        rerender({ list: [candidate(1, { work_order_version: 2 })], viewKey: "v1" });
        expect(result.current.eligible[0]?.version).toBe(2);
        let closed = true;
        await act(async () => { closed = await result.current.approve("LOCAL", confirmed); });
        expect(closed).toBe(false);
        expect(bulkMock).not.toHaveBeenCalled();
    });

    test("a partial result toasts the counts, reports the approved WO, and keeps the failure note", async () => {
        bulkMock.mockResolvedValueOnce(partial);
        const { result, jotai, onApproved } = setup([candidate(1), candidate(2)]);
        let closed = false;
        await act(async () => { closed = await result.current.approve("LOCAL", result.current.eligible); });
        expect(closed).toBe(true);
        expect(bulkMock.mock.calls).toEqual([["LOCAL", { rows: [{ work_order_id: 1, expected_version: 1 }, { work_order_id: 2, expected_version: 1 }] }]]);
        expect(jotai.get(notificationAtom).message).toBe("1 disetujui, 1 gagal");
        expect(onApproved).toHaveBeenCalledWith([1]);
        expect(result.current.failures?.get(2)).toBe("Work Order harus DRAFT untuk di-approve");
    });

    test("a view change drops the notes of the old view", async () => {
        bulkMock.mockResolvedValueOnce(partial);
        const { result, rerender } = setup([candidate(1), candidate(2)]);
        await act(async () => { await result.current.approve("LOCAL", result.current.eligible); });
        rerender({ list: [candidate(1), candidate(2)], viewKey: "v2" });
        expect(result.current.failures).toBeUndefined();
    });

    test("a rejected call shows the error and keeps the dialog open", async () => {
        bulkMock.mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak"));
        const { result, jotai } = setup([candidate(1)]);
        let closed = true;
        await act(async () => { closed = await result.current.approve("LOCAL", result.current.eligible); });
        expect(closed).toBe(false);
        expect(jotai.get(errorAtom)?.message).toBe("Akses ditolak");
    });
});
