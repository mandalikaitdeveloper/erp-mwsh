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
import { useActionBulkApproveWorkOrders, useBulkApproveSelection, useDraftBulkApprove } from "@/features/purchase/po/candidates/use.candidates";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import type { ResponsePurchaseRmCandidateBulkApproveDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { bulkApproveResult } from "../fixtures";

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
});

describe("useBulkApproveSelection (AC24, AC25)", () => {
    const row = (id: number, category: "LOCAL" | "IMPORT" = "LOCAL") => ({ key: `rm-${id}`, workOrderId: id, version: 1, category });

    function setup() {
        const jotai = createStore();
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
        const wrapper = ({ children }: { children: ReactNode }) => (
            <Provider store={jotai}><QueryClientProvider client={qc}>{children}</QueryClientProvider></Provider>
        );
        return {
            jotai,
            ...renderHook(
                (props: { viewKey: string; eligible?: ReturnType<typeof row>[] }) => useBulkApproveSelection(props.viewKey, props.eligible),
                { wrapper, initialProps: { viewKey: "v1" } as { viewKey: string; eligible?: ReturnType<typeof row>[] } },
            ),
        };
    }

    test("a view change clears the selection and the notes (s2-F1)", () => {
        const { result, rerender } = setup();
        act(() => result.current.toggle(row(1)));
        rerender({ viewKey: "v2" });
        expect(result.current.selection.size).toBe(0);
    });

    test("a response that lands after a view change does not rewrite the new selection (s2-F2)", async () => {
        let resolve: (value: typeof partial) => void = () => undefined;
        bulkMock.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
        const { result, rerender } = setup();
        act(() => result.current.selectAll([row(1), row(2)]));
        let call: Promise<void> = Promise.resolve();
        act(() => { call = result.current.approve(); });
        // Frozen while pending: a toggle does nothing.
        act(() => result.current.toggle(row(3)));
        expect([...result.current.selection.keys()]).toEqual(["rm-1", "rm-2"]);
        rerender({ viewKey: "v2" });
        await act(async () => { resolve(partial); await call; });
        expect(result.current.selection.size).toBe(0);
        expect(result.current.failures.size).toBe(0);
    });

    // CODE fe r3 F5: a view change and a new eligible list in the same render. The reset wins: the reconcile must not
    // rebuild the old view's selection from a stale snapshot.
    test("a view change with a new eligible list in the same render leaves the selection and notes empty (fe r3 F5)", () => {
        const { result, rerender } = setup();
        act(() => result.current.selectAll([row(1), row(2)]));
        rerender({ viewKey: "v2", eligible: [row(1), { ...row(2), version: 5 }] });
        expect(result.current.selection.size).toBe(0);
        expect(result.current.failures.size).toBe(0);
    });

    test("a refetch drops rows no longer eligible and keeps an unchanged row (s2-F3)", () => {
        const { result, rerender } = setup();
        act(() => result.current.selectAll([row(1), row(2)]));
        rerender({ viewKey: "v1", eligible: [row(2)] });
        expect([...result.current.selection.values()]).toEqual([row(2)]);
    });

    // CODE fe r2 F1: a new version can carry another quantity. The user must tick it again, so approve never
    // sends a version the user did not see; the row shows why it left the selection.
    test("a refetch with a new version of a ticked WO removes it from the selection and notes why (fe r2 F1)", () => {
        const { result, rerender } = setup();
        act(() => result.current.selectAll([row(1), row(2)]));
        rerender({ viewKey: "v1", eligible: [row(1), { ...row(2), version: 5 }] });
        expect([...result.current.selection.values()]).toEqual([row(1)]);
        expect(result.current.failures.get(2)).toBe("Work Order berubah. Pilih lagi untuk approve");
    });

    test("a partial result toasts the counts, drops approved rows, and keeps failed rows with their note", async () => {
        bulkMock.mockResolvedValueOnce(partial);
        const { result, jotai } = setup();
        act(() => result.current.selectAll([row(1), row(2)]));
        await act(async () => { await result.current.approve(); });
        expect(bulkMock.mock.calls).toEqual([["LOCAL", { rows: [{ work_order_id: 1, expected_version: 1 }, { work_order_id: 2, expected_version: 1 }] }]]);
        expect(jotai.get(notificationAtom).message).toBe("1 disetujui, 1 gagal");
        expect([...result.current.selection.keys()]).toEqual(["rm-2"]);
        expect(result.current.failures.get(2)).toBe("Work Order harus DRAFT untuk di-approve");
    });

    test("a SELF_APPROVAL failed row keeps its checkbox and shows the row message (BR21)", async () => {
        const message = "Pembuat Work Order Prodev tidak boleh meng-approve sendiri";
        bulkMock.mockResolvedValueOnce({
            approved_count: 1,
            failed_count: 1,
            results: [bulkApproveResult(1, true), { work_order_id: 2, status: "FAILED", code: "SELF_APPROVAL", message, work_order: null }],
        });
        const { result, jotai } = setup();
        act(() => result.current.selectAll([row(1), row(2)]));
        await act(async () => { await result.current.approve(); });
        expect(jotai.get(notificationAtom).message).toBe("1 disetujui, 1 gagal");
        expect([...result.current.selection.keys()]).toEqual(["rm-2"]);
        expect(result.current.failures.get(2)).toBe(message);
    });

    test("approve does nothing with an empty selection", async () => {
        const { result } = setup();
        await act(async () => { await result.current.approve(); });
        expect(bulkMock.mock.calls).toEqual([]);
    });

    test("a rejected call keeps the whole selection and shows the error", async () => {
        bulkMock.mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak", null));
        const { result, jotai } = setup();
        act(() => result.current.toggle(row(1)));
        await act(async () => { await result.current.approve(); });
        expect([...result.current.selection.keys()]).toEqual(["rm-1"]);
        expect(jotai.get(errorAtom).message).toBe("Akses ditolak");
    });

    test("clear empties the selection and the notes", async () => {
        bulkMock.mockResolvedValueOnce(partial);
        const { result } = setup();
        act(() => result.current.selectAll([row(1), row(2)]));
        await act(async () => { await result.current.approve(); });
        act(() => result.current.clear());
        expect(result.current.selection.size).toBe(0);
        expect(result.current.failures.size).toBe(0);
    });
});

// wo-single-approval AC24, AC25, AB8: the Purchase Draft review of the shared selection (one category per panel).
describe("useDraftBulkApprove", () => {
    const candidate = (id: number, patch: Partial<ResponsePurchaseRmCandidateBucketDTO> = {}): ResponsePurchaseRmCandidateBucketDTO => ({
        rm_slug: `rm-${id}`, rm_code: `RM-${id}`, rm_name: `RM ${id}`, uom: "KG", month: 8, year: 2026, approved_qty: 0,
        work_order_id: id, work_order_version: 1, work_order_status: "DRAFT", work_order_quantity: id * 10, correction: null,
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
        expect(result.current.eligible).toEqual([{ key: "1", workOrderId: 1, version: 1, category: "LOCAL", name: "RM 1", code: "RM-1", quantity: 10 }]);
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
