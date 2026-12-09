/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import * as candidatesService from "@/features/purchase/po/candidates/candidates.service";
import { errorAtom, notificationAtom } from "@/shared/store";
import { useRecommendationBulkApprove } from "@/features/forecast/rm/use.recommendation-bulk";
import { bulkApproveResponse, bulkApproveResult } from "@/test/purchase/po/fixtures";

// wo-single-approval AC24, AC25: the Recommendation review hook. Only the service below it is mocked (FQ03).
vi.mock("@/features/purchase/po/candidates/candidates.service");
const permissions = vi.hoisted(() => ({ denied: new Set<string>() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (key: string) => !permissions.denied.has(key) }) }));
const bulkMock = vi.mocked(candidatesService.approveCandidateWorkOrderBulk);

const PERIOD = { month: 8, year: 2026 };
const itemIdOf = (id: number) => `0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e${String(id).padStart(2, "0")}`;
const rowOf = (id: number, patch: Partial<ResponseForecastRmDTO> = {}, locked = false): ResponseForecastRmDTO => ({
    item_id: itemIdOf(id), sku: `RM-${id}`, name: `RM ${id}`, item_type: "RM",
    z_value: 1.65, lead_time: 14, moq: 0, current_stock: 50, need_produce: 20,
    total_forecast: 100, safety_stock: 10, total_demand: 110, add_ss_ratio: 0, safety_percentage: 0, mape: 12,
    sales_history: [], monthly_data: [], safety_stock_summary: null, recipe_safety_stock_avg: 55, effective_safety_stock: 10,
    total_need: 100, total_need_horizon_effective: 1, net_stock: 40, open_po_quantity: 15, open_po_monthly: [],
    available_stock: 55, recommendation_quantity: 45, total_need_horizon: null,
    work_order_status: "DRAFT", work_order_quantity: id * 10, work_order_id: id, work_order_version: 1,
    recommendation_correction: null,
    planning: {
        source: "FG_BOM", group: null, supplier_priority_valid: true, purchase_category: "LOCAL", work_order_id: id,
        hidden_at: null, effective_horizon: 1, safety_stock: 10, total_need: 1, total_need_two_months: 1, recommendation_quantity: 1,
        monthly: [{ ...PERIOD, source_need: 1, override_need: null, effective_need: 1, locked }],
    },
    ...patch,
});

function setup(rows: ResponseForecastRmDTO[], viewKey = "v1") {
    const jotai = createStore();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <Provider store={jotai}><QueryClientProvider client={qc}>{children}</QueryClientProvider></Provider>;
    const hook = renderHook(({ list, key }) => useRecommendationBulkApprove(list, key, PERIOD), { wrapper, initialProps: { list: rows, key: viewKey } });
    return { jotai, ...hook };
}

beforeEach(() => {
    bulkMock.mockReset();
    permissions.denied.clear();
});

describe("useRecommendationBulkApprove", () => {
    test("splits the selection into eligible WO and skipped rows with their reason", () => {
        permissions.denied.add("purchase:po:import:candidate-approve");
        const rows = [
            rowOf(1),
            rowOf(2, { work_order_status: null, work_order_id: null, work_order_version: null }),
            rowOf(3, { work_order_status: "APPROVED" }),
            rowOf(4, { recommendation_correction: { quantity: 5, reason: null, version: 1, updated_by: null, updated_at: null } }),
            rowOf(5, {}, true),
            rowOf(6, { planning: { ...rowOf(6).planning!, purchase_category: "IMPORT" } }),
        ];
        const { result } = setup(rows);
        expect(result.current.eligible).toEqual([{ key: itemIdOf(1), workOrderId: 1, version: 1, category: "LOCAL", name: "RM 1", code: "RM-1", quantity: 10 }]);
        expect(result.current.skipped.map((row) => [row.key, row.reason])).toEqual([
            [itemIdOf(2), "Belum ada Work Order"],
            [itemIdOf(3), "Work Order sudah disetujui"],
            [itemIdOf(4), "Work Order masih dalam koreksi"],
            [itemIdOf(5), "Periode WO sudah difinalisasi"],
            [itemIdOf(6), "Anda tidak memiliki izin approve kategori ini"],
        ]);
    });

    test("approves the confirmed WO, toasts the counts, and keeps the failure note per WO (AC25)", async () => {
        bulkMock.mockResolvedValueOnce(bulkApproveResponse([
            bulkApproveResult(1, true),
            { work_order_id: 2, status: "FAILED", code: "STALE_RM_WORK_ORDER", message: "Work Order berubah", work_order: null },
        ]));
        const rows = [rowOf(1), rowOf(2)];
        const { result, jotai } = setup(rows);
        let closed = false;
        await act(async () => { closed = await result.current.approve("LOCAL", result.current.eligible); });
        expect(closed).toBe(true);
        expect(bulkMock.mock.calls).toEqual([["LOCAL", { rows: [{ work_order_id: 1, expected_version: 1 }, { work_order_id: 2, expected_version: 1 }] }]]);
        expect(jotai.get(notificationAtom)?.message).toBe("1 disetujui, 1 gagal");
        expect(result.current.failures?.get(2)).toBe("Work Order berubah");
        expect(result.current.skipped.map((row) => row.reason)).toEqual(["Work Order sudah disetujui"]);
    });

    test("refuses a stale confirmation without a call (AB8)", async () => {
        const { result, rerender } = setup([rowOf(1)]);
        const confirmed = result.current.eligible;
        rerender({ list: [rowOf(1, { work_order_version: 2 })], key: "v1" });
        let closed = true;
        await act(async () => { closed = await result.current.approve("LOCAL", confirmed); });
        expect(closed).toBe(false);
        expect(bulkMock).not.toHaveBeenCalled();
    });

    test("a rejected call shows the error and keeps the dialog open", async () => {
        bulkMock.mockRejectedValueOnce(new Error("network"));
        const { result, jotai } = setup([rowOf(1)]);
        let closed = true;
        await act(async () => { closed = await result.current.approve("LOCAL", result.current.eligible); });
        expect(closed).toBe(false);
        expect(jotai.get(errorAtom)?.message).toBe("Gagal menyetujui Work Order");
    });

    // CODE branch r1 F1: a category filter change gives a new view key; the old result must not stay on the new view.
    test("a new view key drops the failure notes and the approved rows of the old view", async () => {
        bulkMock.mockResolvedValueOnce(bulkApproveResponse([
            bulkApproveResult(1, true),
            { work_order_id: 2, status: "FAILED", code: "STALE_RM_WORK_ORDER", message: "Work Order berubah", work_order: null },
        ]));
        const rows = [rowOf(1), rowOf(2)];
        const { result, rerender } = setup(rows);
        await act(async () => { await result.current.approve("LOCAL", result.current.eligible); });
        expect(result.current.failures?.get(2)).toBe("Work Order berubah");
        rerender({ list: rows, key: JSON.stringify(["user", "category_slugs=botol"]) });
        expect(result.current.failures).toBeUndefined();
        expect(result.current.eligible.map((row) => row.workOrderId)).toEqual([1, 2]);
    });
});

