/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import * as forecastRmService from "@/features/forecast/rm/rm.service";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { useActionApproveRmWorkOrder, useActionDeleteRmCorrection, useFormRmCorrection } from "@/features/forecast/rm/use.recommendation-work-order";
import { observeRecommendationReads } from "@/test/forecast/recommendation/recommendation-reads";

// S3b-1 fix r1: only the service below the hooks is mocked (FQ03).
vi.mock("@/features/forecast/rm/rm.service");
const ITEM = "0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f";

function setup() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    return { qc, invalidate, wrapper };
}

beforeEach(() => vi.resetAllMocks());

describe("recommendation work order hooks", () => {
    test("approve calls the item service and refreshes the forecast and candidate caches", async () => {
        vi.mocked(forecastRmService.approveItemWorkOrder).mockResolvedValue({ id: 7, version: 4, status: "APPROVED", quantity: 1, approved_by: null, approved_at: null });
        const { invalidate, wrapper } = setup();
        const { result } = renderHook(() => useActionApproveRmWorkOrder(), { wrapper });
        await result.current.mutateAsync({ item_id: ITEM, body: { work_order_id: 7, expected_version: 3, month: 8, year: 2026 } });
        expect(forecastRmService.approveItemWorkOrder).toHaveBeenCalledWith(ITEM, { work_order_id: 7, expected_version: 3, month: 8, year: 2026 });
        await waitFor(() => expect(invalidate.mock.calls.map((call) => call[0]?.queryKey)).toEqual(expect.arrayContaining([forecastRmKeys.all, candidatesKeys.all])));
    });

    test("save and delete correction call the item service", async () => {
        vi.mocked(forecastRmService.saveItemCorrection).mockResolvedValue({ quantity: 9, reason: null, version: 3, updated_by: null, updated_at: null });
        vi.mocked(forecastRmService.deleteItemCorrection).mockResolvedValue({ message: "ok" });
        const { wrapper } = setup();
        const save = renderHook(() => useFormRmCorrection(), { wrapper });
        const remove = renderHook(() => useActionDeleteRmCorrection(), { wrapper });
        await save.result.current.mutateAsync({ item_id: ITEM, body: { month: 8, year: 2026, quantity: 9, reason: null, expected_version: 2 } });
        await remove.result.current.mutateAsync({ item_id: ITEM, body: { month: 8, year: 2026, expected_version: 3 } });
        expect(forecastRmService.saveItemCorrection).toHaveBeenCalledWith(ITEM, { month: 8, year: 2026, quantity: 9, reason: null, expected_version: 2 });
        expect(forecastRmService.deleteItemCorrection).toHaveBeenCalledWith(ITEM, { month: 8, year: 2026, expected_version: 3 });
    });

    // A legacy WO approve or correction changes the WO quantity and the totals of the Recommendation unit (BR14b, T19).
    test("approve, save correction, and delete correction each fetch the Recommendation reads again", async () => {
        vi.mocked(forecastRmService.approveItemWorkOrder).mockResolvedValue({ id: 7, version: 4, status: "APPROVED", quantity: 1, approved_by: null, approved_at: null });
        vi.mocked(forecastRmService.saveItemCorrection).mockResolvedValue({ quantity: 9, reason: null, version: 3, updated_by: null, updated_at: null });
        vi.mocked(forecastRmService.deleteItemCorrection).mockResolvedValue({ message: "ok" });
        const { qc, wrapper } = setup();
        const reads = observeRecommendationReads(qc);
        await reads.ready();
        const approve = renderHook(() => useActionApproveRmWorkOrder(), { wrapper });
        const save = renderHook(() => useFormRmCorrection(), { wrapper });
        const remove = renderHook(() => useActionDeleteRmCorrection(), { wrapper });

        await approve.result.current.mutateAsync({ item_id: ITEM, body: { work_order_id: 7, expected_version: 3, month: 8, year: 2026 } });
        await waitFor(() => { for (const read of Object.values(reads.reads)) expect(read).toHaveBeenCalledTimes(2); });
        await save.result.current.mutateAsync({ item_id: ITEM, body: { month: 8, year: 2026, quantity: 9, reason: null, expected_version: 2 } });
        await waitFor(() => { for (const read of Object.values(reads.reads)) expect(read).toHaveBeenCalledTimes(3); });
        await remove.result.current.mutateAsync({ item_id: ITEM, body: { month: 8, year: 2026, expected_version: 3 } });

        await waitFor(() => { for (const read of Object.values(reads.reads)) expect(read).toHaveBeenCalledTimes(4); });
        reads.stop();
    });
});
