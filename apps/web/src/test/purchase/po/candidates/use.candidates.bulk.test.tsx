/** @vitest-environment jsdom */
import { describe, expect, test, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiClientError, apiFetch } from "@/lib/api";
import { act } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { errorAtom, notificationAtom } from "@/shared/store";
import { useActionBulkApproveWorkOrders, useBulkApproveSelection } from "@/features/purchase/po/candidates/use.candidates";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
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
        const { result } = renderHook(() => useActionBulkApproveWorkOrders(), { wrapper });
        const data = await result.current.mutateAsync({ scope: "LOCAL", body: { rows: [{ work_order_id: 1, expected_version: 1 }, { work_order_id: 2, expected_version: 1 }] } });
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
        const { result } = renderHook(() => useActionBulkApproveWorkOrders(), { wrapper });
        await result.current.mutateAsync({ scope: "LOCAL", body: { rows: [{ work_order_id: 1, expected_version: 1 }] } }).catch(() => undefined);
        expect(qc.getQueryState(candidatesKeys.list("LOCAL", { month: 8, year: 2026 }))?.isInvalidated).toBe(false);
        expect(qc.getQueryState([...forecastRmKeys.all, "list", { page: 1 }])?.isInvalidated).toBe(false);
    });
});

describe("useBulkApproveSelection (AC24, AC25)", () => {
    const row = (id: number, category: "LOCAL" | "IMPORT" = "LOCAL") => ({ key: `rm-${id}`, workOrderId: id, version: 1, category });

    function setup() {
        const jotai = createStore();
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
        const wrapper = ({ children }: { children: ReactNode }) => (
            <Provider store={jotai}><QueryClientProvider client={qc}>{children}</QueryClientProvider></Provider>
        );
        return { jotai, ...renderHook(() => useBulkApproveSelection(), { wrapper }) };
    }

    test("a partial result toasts the counts, drops approved rows, and keeps failed rows with their note", async () => {
        apiFetchMock.mockResolvedValueOnce(partial);
        const { result, jotai } = setup();
        act(() => result.current.selectAll([row(1), row(2)]));
        await act(async () => { await result.current.approve(); });
        expect(apiFetchMock.mock.calls).toEqual([[
            "/purchase/po/candidates/general/local/work-order/approve-bulk",
            { method: "POST", json: { rows: [{ work_order_id: 1, expected_version: 1 }, { work_order_id: 2, expected_version: 1 }] } },
        ]]);
        expect(jotai.get(notificationAtom).message).toBe("1 disetujui, 1 gagal");
        expect([...result.current.selection.keys()]).toEqual(["rm-2"]);
        expect(result.current.failures.get(2)).toBe("Work Order harus DRAFT untuk di-approve");
    });

    test("approve does nothing with an empty selection", async () => {
        const { result } = setup();
        await act(async () => { await result.current.approve(); });
        expect(apiFetchMock.mock.calls).toEqual([]);
    });

    test("a rejected call keeps the whole selection and shows the error", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak", null));
        const { result, jotai } = setup();
        act(() => result.current.toggle(row(1)));
        await act(async () => { await result.current.approve(); });
        expect([...result.current.selection.keys()]).toEqual(["rm-1"]);
        expect(jotai.get(errorAtom).message).toBe("Akses ditolak");
    });

    test("clear empties the selection and the notes", async () => {
        apiFetchMock.mockResolvedValueOnce(partial);
        const { result } = setup();
        act(() => result.current.selectAll([row(1), row(2)]));
        await act(async () => { await result.current.approve(); });
        act(() => result.current.clear());
        expect(result.current.selection.size).toBe(0);
        expect(result.current.failures.size).toBe(0);
    });
});
