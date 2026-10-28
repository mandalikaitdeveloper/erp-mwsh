/** @vitest-environment jsdom */
import { describe, expect, test, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { apiFetch } from "@/lib/api";
import { useActionBulkApproveWorkOrders } from "@/features/purchase/po/candidates/use.candidates";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
const apiFetchMock = vi.mocked(apiFetch);
beforeEach(() => apiFetchMock.mockReset());

const partial = {
    approved_count: 1,
    failed_count: 1,
    results: [
        { work_order_id: 1, status: "APPROVED", code: null, message: null, work_order: { id: 1, version: 2, status: "APPROVED", quantity: 10, approved_by: "a@b.c", approved_at: null } },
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
        apiFetchMock.mockResolvedValueOnce(partial);
        const { qc, wrapper } = seeded();
        const { result } = renderHook(() => useActionBulkApproveWorkOrders("LOCAL"), { wrapper });
        const data = await result.current.mutateAsync({ rows: [{ work_order_id: 1, expected_version: 1 }, { work_order_id: 2, expected_version: 1 }] });
        expect(data.results[1]?.code).toBe("NOT_DRAFT");
        expect(apiFetchMock.mock.calls).toEqual([[
            "/purchase/po/candidates/general/local/work-order/approve-bulk",
            { method: "POST", json: { rows: [{ work_order_id: 1, expected_version: 1 }, { work_order_id: 2, expected_version: 1 }] } },
        ]]);
        await waitFor(() => {
            expect(qc.getQueryState(candidatesKeys.list("LOCAL", { month: 8, year: 2026 }))?.isInvalidated).toBe(true);
            expect(qc.getQueryState([...forecastRmKeys.all, "list", { page: 1 }])?.isInvalidated).toBe(true);
        });
    });

    test("a rejected call (400/403) leaves both caches untouched", async () => {
        apiFetchMock.mockRejectedValueOnce(new Error("403"));
        const { qc, wrapper } = seeded();
        const { result } = renderHook(() => useActionBulkApproveWorkOrders("LOCAL"), { wrapper });
        await result.current.mutateAsync({ rows: [{ work_order_id: 1, expected_version: 1 }] }).catch(() => undefined);
        expect(qc.getQueryState(candidatesKeys.list("LOCAL", { month: 8, year: 2026 }))?.isInvalidated).toBe(false);
        expect(qc.getQueryState([...forecastRmKeys.all, "list", { page: 1 }])?.isInvalidated).toBe(false);
    });
});
