// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderOpenByRmDTO } from "@erp/shared/purchase/po/open-by-rm.schema";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

const openByRmMock = vi.fn();
vi.mock("@/features/purchase/po/po.service", () => ({
    openByRm: (...args: string[]) => openByRmMock(...args),
}));
vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        Link: ({ to, params, children, className }: { to: string; params: { slug: string }; children: ReactNode; className?: string }) => (
            <a href={to.replace("$slug", params.slug)} className={className}>{children}</a>
        ),
    };
});

import { OpenPoDialog } from "@/features/forecast/rm/components/open-po-dialog";

const row: ResponseForecastRmDTO = {
    rm_slug: "rm-open",
    rm_code: "RM-OPEN",
    rm_name: "RM Open",
    z_value: 1.65,
    lead_time: 14,
    moq: 0,
    current_stock: 50,
    need_produce: 20,
    total_forecast: 100,
    safety_stock: 10,
    total_demand: 110,
    add_ss_ratio: 0,
    mape: 12.34,
    sales_history: [{ month: 1, year: 2026, actual_sales: 90 }],
    monthly_data: [
        { month: 1, year: 2026, base_forecast: 100, final_forecast: 100, trend: "STABLE", status: "DRAFT", is_actionable: true, additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0, system_ratio: 0, model_used: "AUTO", actual_sales: null, need_buy: true },
    ],
    safety_stock_summary: null,
    recipe_safety_stock_avg: 10,
    effective_safety_stock: 10,
    total_need: 100,
    total_need_horizon_effective: 1,
    net_stock: 40,
    open_po_quantity: 15,
    available_stock: 55,
    recommendation_quantity: 45,
    total_need_horizon: null,
    work_order_status: null,
    work_order_quantity: null,
};

const response: ResponsePurchaseOrderOpenByRmDTO = {
    rm: { slug: "rm-open", code: "RM-OPEN", name: "RM Open", uom: "KG" },
    ordered_qty: 20,
    net_received_qty: 3,
    cancelled_qty: 2,
    open_qty: 15,
    lines: [
        {
            po_slug: "po-202608-0001",
            po_number: "PO-202608-0001",
            po_date: new Date("2026-08-01T00:00:00.000Z"),
            status: "PARTIALLY_RECEIVED",
            supplier: { slug: "supplier-a", name: "Supplier A" },
            ordered_qty: 20,
            net_received_qty: 3,
            cancelled_qty: 2,
            open_qty: 15,
            uom: "KG",
        },
    ],
};

function renderDialog(dialogRow: ResponseForecastRmDTO | null, canReadPurchasePo = true) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    return render(<OpenPoDialog row={dialogRow} canReadPurchasePo={canReadPurchasePo} onOpenChange={vi.fn()} />, { wrapper });
}

describe("OpenPoDialog", () => {
    beforeEach(() => {
        openByRmMock.mockReset();
    });

    test("does not mount the Purchase query when unauthorized", () => {
        renderDialog(row, false);

        expect(openByRmMock).not.toHaveBeenCalled();
        expect(screen.getByText("Tidak memiliki akses Purchase PO.")).toBeTruthy();
    });

    test("renders loading, summary from open_qty, source lines, and PO detail link", async () => {
        openByRmMock.mockResolvedValue(response);
        renderDialog(row);

        expect(screen.getByText("Memuat rincian Open PO...")).toBeTruthy();
        await waitFor(() => expect(screen.getByText("Total Open PO")).toBeTruthy());

        expect(screen.getAllByText("15").length).toBeGreaterThan(0);
        expect(screen.getAllByText("Ordered").length).toBeGreaterThan(0);
        expect(screen.getByText("20")).toBeTruthy();
        expect(screen.getAllByText("Received").length).toBeGreaterThan(0);
        expect(screen.getByText("3")).toBeTruthy();
        expect(screen.getAllByText("Cancelled").length).toBeGreaterThan(0);
        expect(screen.getByText("2")).toBeTruthy();
        expect(screen.getByText("Agu 2026")).toBeTruthy();
        expect(screen.getByText("Supplier A")).toBeTruthy();
        expect(screen.getByRole("link", { name: "PO-202608-0001" }).getAttribute("href")).toBe("/purchase/po/po-202608-0001");
    });

    test("renders empty state when Open PO response has no lines", async () => {
        openByRmMock.mockResolvedValue({ ...response, open_qty: 0, lines: [] });
        renderDialog(row);

        await waitFor(() => expect(screen.getByText("Tidak ada PO terbuka untuk RM ini.")).toBeTruthy());
    });

    test("renders error state", async () => {
        openByRmMock.mockRejectedValue(new Error("boom"));
        renderDialog(row);

        await waitFor(() => expect(screen.getByText("Gagal memuat rincian Open PO.")).toBeTruthy());
    });
});
