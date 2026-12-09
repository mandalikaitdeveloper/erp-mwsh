// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});
let granted = new Set<string>();
vi.mock("@/features/auth/use.permissions", () => {
    const has = (key: string) => granted.has(key);
    return { usePermissions: () => ({ has, hasAny: (keys: string[]) => keys.some(has), hasAll: (keys: string[]) => keys.every(has) }) };
});

import { apiFetch } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { RecommendationWorkOrderDialog } from "@/features/forecast/rm/components/recommendation-work-order-dialog";

const apiFetchMock = vi.mocked(apiFetch);
const wrapper = ({ children }: { children: ReactNode }) =>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>;

const row = {
    item_id: "rm-a", sku: "RM-A", name: "RM A", uom: "KG",
    work_order_status: "DRAFT", work_order_quantity: 120, work_order_id: 7, work_order_version: 3,
    recommendation_correction: { quantity: 100, reason: "Buffer", version: 2, updated_by: null, updated_at: null },
    planning: { purchase_category: "IMPORT" },
} as unknown as ResponseForecastRmDTO;

beforeEach(() => { apiFetchMock.mockReset(); granted = new Set(); });

describe("RecommendationWorkOrderDialog", () => {
    test("renders nothing without a row", () => {
        render(<RecommendationWorkOrderDialog row={null} month={8} year={2026} onOpenChange={vi.fn()} />, { wrapper });
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    test("approves through the candidate endpoint of the row category with the row version and period", async () => {
        granted = new Set([PERMISSIONS.purchase.importCandidateApprove]);
        apiFetchMock.mockResolvedValueOnce({ id: 7, version: 4, status: "APPROVED", quantity: 120, approved_by: "a@b.c", approved_at: null });
        render(<RecommendationWorkOrderDialog row={row} month={8} year={2026} onOpenChange={vi.fn()} />, { wrapper });
        expect(screen.getByRole("dialog", { name: /Review Work Order RM A/ })).toBeTruthy();
        expect(screen.getByText(/^SKU RM-A · /)).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: /Setujui WO/ }));
        await waitFor(() => expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po/candidates/general/import/rm-a/work-order/approve",
            expect.objectContaining({ method: "POST", json: { work_order_id: 7, expected_version: 3, month: 8, year: 2026 } }),
        ));
    });

    test("saves a correction with the correction version", async () => {
        granted = new Set([PERMISSIONS.purchase.importCandidateCorrection]);
        apiFetchMock.mockResolvedValueOnce({ quantity: 90, reason: "Buffer", version: 3, updated_by: "a@b.c", updated_at: null });
        render(<RecommendationWorkOrderDialog row={row} month={8} year={2026} onOpenChange={vi.fn()} />, { wrapper });
        fireEvent.change(screen.getByLabelText(/Kuantitas koreksi/), { target: { value: "90" } });
        fireEvent.click(screen.getByRole("button", { name: /Simpan koreksi/ }));
        await waitFor(() => expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po/candidates/general/import/rm-a/correction",
            expect.objectContaining({ method: "PUT", json: { month: 8, year: 2026, quantity: 90, reason: "Buffer", expected_version: 2 } }),
        ));
    });

    test("after the approval the live row shows APPROVED without actions until the user closes it", () => {
        granted = new Set([PERMISSIONS.purchase.importCandidateApprove, PERMISSIONS.purchase.importCandidateCorrection]);
        render(<RecommendationWorkOrderDialog row={{ ...row, work_order_status: "APPROVED", work_order_version: 4 }} month={8} year={2026} onOpenChange={vi.fn()} />, { wrapper });
        expect(screen.getByText("APPROVED")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /Setujui WO/ })).toBeNull();
        expect(screen.queryByLabelText(/Kuantitas koreksi/)).toBeNull();
    });

    test("without a Work Order it offers only the correction and saves it through the candidate endpoint", async () => {
        granted = new Set([PERMISSIONS.purchase.importCandidateApprove, PERMISSIONS.purchase.importCandidateCorrection]);
        apiFetchMock.mockResolvedValueOnce({ quantity: 90, reason: "Buffer", version: 3, updated_by: "a@b.c", updated_at: null });
        const noWorkOrder = { ...row, work_order_status: null, work_order_id: null, work_order_version: null, work_order_quantity: null };
        render(<RecommendationWorkOrderDialog row={noWorkOrder} month={8} year={2026} onOpenChange={vi.fn()} />, { wrapper });
        expect(screen.getByRole("dialog", { name: /Koreksi Rekomendasi RM A/ })).toBeTruthy();
        expect(screen.getByText(/Belum ada Work Order/)).toBeTruthy();
        expect(screen.queryByRole("button", { name: /Setujui WO/ })).toBeNull();
        fireEvent.change(screen.getByLabelText(/Kuantitas koreksi/), { target: { value: "90" } });
        fireEvent.click(screen.getByRole("button", { name: /Simpan koreksi/ }));
        await waitFor(() => expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po/candidates/general/import/rm-a/correction",
            expect.objectContaining({ method: "PUT", json: { month: 8, year: 2026, quantity: 90, reason: "Buffer", expected_version: 2 } }),
        ));
    });

    test("renders nothing without a purchase category", () => {
        const view = render(<RecommendationWorkOrderDialog row={null} month={8} year={2026} onOpenChange={vi.fn()} />, { wrapper });
        expect(screen.queryByRole("dialog")).toBeNull();
        view.rerender(<RecommendationWorkOrderDialog row={{ ...row, planning: { ...row.planning!, purchase_category: null } }} month={8} year={2026} onOpenChange={vi.fn()} />);
        expect(screen.queryByRole("dialog")).toBeNull();
    });
});
