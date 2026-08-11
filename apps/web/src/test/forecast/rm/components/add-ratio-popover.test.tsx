// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { AddRatioPopover } from "@/features/forecast/rm/components/add-ratio-popover";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;

const manualMutate = vi.fn();
vi.mock("@/features/forecast/rm/use.rm", () => ({
    useFormForecastRmManualUpdate: () => ({ mutate: manualMutate, isPending: false }),
}));

const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
function wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const month: ResponseForecastRmDTO["monthly_data"][number] = {
    month: 1,
    year: 2026,
    base_forecast: 100,
    final_forecast: 120,
    trend: "UP",
    status: "DRAFT",
    is_actionable: true,
    additional_ratio: 5,
    safety_stock_ratio: 15,
    add_ss_ratio: 3,
    system_ratio: 25,
    model_used: "ETS",
    actual_sales: null,
    need_buy: false,
};

describe("AddRatioPopover (RM)", () => {
    beforeEach(() => vi.clearAllMocks());

    test("renders calculated final and opens preview on click", async () => {
        render(
            <AddRatioPopover rm_slug="kain-katun" rm_name="Kain Katun" month={month}>
                <button>120</button>
            </AddRatioPopover>,
            { wrapper },
        );
        fireEvent.click(screen.getByRole("button"));
        expect(await screen.findByText(/final forecast/i)).toBeTruthy();
        expect(screen.getByText(/Kain Katun/)).toBeTruthy();
    });

    test("submits additional_ratio scoped to rm_slug, not fg_slug", async () => {
        manualMutate.mockImplementation((_body, opts) => opts?.onSuccess?.());
        render(
            <AddRatioPopover rm_slug="kain-katun" rm_name="Kain Katun" month={month}>
                <button>120</button>
            </AddRatioPopover>,
            { wrapper },
        );
        fireEvent.click(screen.getByRole("button"));
        const input = await screen.findByPlaceholderText("0");
        fireEvent.change(input, { target: { value: "10" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));
        await waitFor(() =>
            expect(manualMutate).toHaveBeenCalledWith(
                expect.objectContaining({ rm_slug: "kain-katun", month: 1, year: 2026, additional_ratio: 10 }),
                expect.anything(),
            ),
        );
    });

    test("read-only when finalized", async () => {
        render(
            <AddRatioPopover rm_slug="kain-katun" rm_name="Kain Katun" month={{ ...month, status: "FINALIZED" }}>
                <button>120</button>
            </AddRatioPopover>,
            { wrapper },
        );
        fireEvent.click(screen.getByRole("button", { name: "120" }));
        expect(await screen.findByText("Penyesuaian Forecast RM")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /simpan/i })).toBeNull();
        const input = screen.getByLabelText("Add Ratio");
        input.focus();
        const form = input.closest("form");
        if (!form) throw new Error("Add Ratio form not rendered");
        await act(async () => {
            fireEvent.submit(form);
        });
        expect(manualMutate).not.toHaveBeenCalled();
    });
});
