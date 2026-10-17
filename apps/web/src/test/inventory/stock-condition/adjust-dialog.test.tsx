/** @vitest-environment jsdom */
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { RMStockAdjustDialog } from "@/features/inventory/rm/stock/components/adjust-dialog";
import { FGStockAdjustDialog } from "@/features/inventory/fg/stock/components/adjust-dialog";
import * as rmStockHooks from "@/features/inventory/rm/stock/use.stock";
import * as fgStockHooks from "@/features/inventory/fg/stock/use.stock";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";

globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
} as any;
window.HTMLElement.prototype.scrollIntoView ??= () => {};

vi.mock("@/features/inventory/rm/stock/use.stock", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/inventory/rm/stock/use.stock")>();
    return {
        ...actual,
        useFormRMStockAdjust: vi.fn(),
        useRMStockLocationOptions: vi.fn(() => ({
            options: [{ value: "wh-1", label: "Gudang Utama" }],
            isLoading: false,
        })),
        useRMStockPickerOptions: vi.fn(() => ({
            options: [{ value: "rm-1", label: "Alkohol 96%" }],
            isLoading: false,
        })),
    };
});

vi.mock("@/features/inventory/fg/stock/use.stock", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/inventory/fg/stock/use.stock")>();
    return {
        ...actual,
        useFormFGStockAdjust: vi.fn(),
        useFGStockLocationOptions: vi.fn(() => ({
            options: [{ value: "wh-fg", label: "Gudang FG" }],
            isLoading: false,
        })),
    };
});

function renderWithProviders(ui: ReactNode) {
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const store = createStore();
    return render(
        <Provider store={store}>
            <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
        </Provider>,
    );
}

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("Stock Adjust Dialogs Production Path (F7)", () => {
    it("RMStockAdjustDialog allows 2-decimal step on qty input", () => {
        const mutateAsyncMock = vi.fn().mockResolvedValue({});
        vi.mocked(rmStockHooks.useFormRMStockAdjust).mockReturnValue({
            mutateAsync: mutateAsyncMock,
            isPending: false,
            idempotencyKey: "11111111-1111-4111-8111-111111111111",
        } as any);

        renderWithProviders(
            <RMStockAdjustDialog
                open={true}
                onOpenChange={vi.fn()}
                rmSlug="rm-1"
            />,
        );

        const qtyInput = screen.getByLabelText(/^qty/i);
        expect(qtyInput).toBeTruthy();
        expect(qtyInput.getAttribute("step")).toBe("0.01");
        expect(qtyInput.closest("form")?.noValidate).toBe(true);
    });


    it("RMStockAdjustDialog submits two-decimal qty 10.55 to mutateAsync payload", async () => {
        const mutateAsyncMock = vi.fn().mockResolvedValue({});
        vi.mocked(rmStockHooks.useFormRMStockAdjust).mockReturnValue({
            mutateAsync: mutateAsyncMock,
            isPending: false,
            idempotencyKey: "11111111-1111-4111-8111-111111111111",
        } as any);

        renderWithProviders(
            <RMStockAdjustDialog
                open={true}
                onOpenChange={vi.fn()}
                rmSlug="rm-1"
            />,
        );

        const locationTrigger = screen.getByRole("combobox", { name: /lokasi/i });
        fireEvent.click(locationTrigger);
        const optionItem = await screen.findByText("Gudang Utama");
        fireEvent.click(optionItem);

        const qtyInput = screen.getByLabelText(/^qty/i);
        fireEvent.change(qtyInput, { target: { value: "10.55" } });

        const reasonInput = screen.getByPlaceholderText(/wajib diisi/i);
        fireEvent.change(reasonInput, { target: { value: "Penyesuaian stok batch" } });

        const submitBtn = screen.getByRole("button", { name: /simpan/i });
        fireEvent.click(submitBtn);

        await waitFor(() => {
            expect(mutateAsyncMock).toHaveBeenCalledTimes(1);
        });

        const payload = mutateAsyncMock.mock.calls[0][0];
        expect(payload.qty).toBe(10.55);
        expect(payload.rm_slug).toBe("rm-1");
        expect(payload.reason).toBe("Penyesuaian stok batch");
    });

    it("FGStockAdjustDialog keeps integer step and rejects fraction with project error message", async () => {
        const mutateAsyncMock = vi.fn().mockResolvedValue({});
        vi.mocked(fgStockHooks.useFormFGStockAdjust).mockReturnValue({
            mutateAsync: mutateAsyncMock,
            isPending: false,
            idempotencyKey: "22222222-2222-4222-8222-222222222222",
        } as any);

        renderWithProviders(
            <FGStockAdjustDialog
                open={true}
                onOpenChange={vi.fn()}
                fgSlug="fg-1"
            />,
        );

        const qtyInput = screen.getByLabelText(/^qty/i);
        expect(qtyInput.getAttribute("step")).not.toBe("0.01");
        expect(qtyInput.closest("form")?.noValidate).toBe(true);

        const locationTrigger = screen.getByRole("combobox", { name: /lokasi/i });
        fireEvent.click(locationTrigger);
        const optionItem = await screen.findByText("Gudang FG");
        fireEvent.click(optionItem);

        // Enter decimal into FG dialog
        fireEvent.change(qtyInput, { target: { value: "10.55" } });

        const reasonInput = screen.getByPlaceholderText(/wajib diisi/i);
        fireEvent.change(reasonInput, { target: { value: "Penyesuaian FG" } });

        const submitBtn = screen.getByRole("button", { name: /simpan/i });
        fireEvent.click(submitBtn);

        await waitFor(() => {
            expect(screen.getByRole("alert")).toBeTruthy();
        });

        // Project error message for float input on integer field
        expect(screen.getByRole("alert").textContent).toContain("Invalid input: expected int, received number");
        expect(mutateAsyncMock).not.toHaveBeenCalled();
    });
});

describe("Stock Adjust Dialogs non-field API error (UIT U24)", () => {
    const roleMessage = "Saldo gudang QC_INCOMING hanya berubah melalui dokumen QC";
    const roleError = () =>
        new ApiClientError(400, roleMessage, {
            status: "error",
            code: "WAREHOUSE_STOCK_ROLE_INVALID",
            message: roleMessage,
        });

    async function fillAndSubmit(locationLabel: string, reason: string) {
        fireEvent.click(screen.getByRole("combobox", { name: /lokasi/i }));
        fireEvent.click(await screen.findByText(locationLabel));
        fireEvent.change(screen.getByLabelText(/^qty/i), { target: { value: "5" } });
        fireEvent.change(screen.getByPlaceholderText(/wajib diisi/i), { target: { value: reason } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));
    }

    it("RMStockAdjustDialog shows the API message for a 400 without field details", async () => {
        const mutateAsyncMock = vi.fn().mockRejectedValue(roleError());
        const onOpenChange = vi.fn();
        vi.mocked(rmStockHooks.useFormRMStockAdjust).mockReturnValue({
            mutateAsync: mutateAsyncMock,
            isPending: false,
            idempotencyKey: "33333333-3333-4333-8333-333333333333",
        } as any);

        renderWithProviders(<RMStockAdjustDialog open={true} onOpenChange={onOpenChange} rmSlug="rm-1" />);
        await fillAndSubmit("Gudang Utama", "Koreksi Q1");

        await waitFor(() => expect(mutateAsyncMock).toHaveBeenCalledTimes(1));
        expect(await screen.findByText(roleMessage)).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    it("FGStockAdjustDialog shows the API message for a 400 without field details", async () => {
        const mutateAsyncMock = vi.fn().mockRejectedValue(roleError());
        const onOpenChange = vi.fn();
        vi.mocked(fgStockHooks.useFormFGStockAdjust).mockReturnValue({
            mutateAsync: mutateAsyncMock,
            isPending: false,
            idempotencyKey: "44444444-4444-4444-8444-444444444444",
        } as any);

        renderWithProviders(<FGStockAdjustDialog open={true} onOpenChange={onOpenChange} fgSlug="fg-1" />);
        await fillAndSubmit("Gudang FG", "Koreksi FG");

        await waitFor(() => expect(mutateAsyncMock).toHaveBeenCalledTimes(1));
        expect(await screen.findByText(roleMessage)).toBeTruthy();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });
});
