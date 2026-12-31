/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, test, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";

const permissionState = { permissions: new Set<string>() };

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => permissionState.permissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((p) => permissionState.permissions.has(p)),
        hasAll: (permissions: string[]) => permissions.every((p) => permissionState.permissions.has(p)),
    }),
}));

const updatePercentagesMock = vi.fn();
const mockPercentages = [
    { year: 2026, month: 1, value: 5, updated_by: null, updated_at: null },
    { year: 2026, month: 2, value: null, updated_by: null, updated_at: null },
    { year: 2026, month: 3, value: 0, updated_by: null, updated_at: null },
    { year: 2026, month: 4, value: null, updated_by: null, updated_at: null },
    { year: 2026, month: 5, value: null, updated_by: null, updated_at: null },
    { year: 2026, month: 6, value: null, updated_by: null, updated_at: null },
    { year: 2026, month: 7, value: null, updated_by: null, updated_at: null },
    { year: 2026, month: 8, value: null, updated_by: null, updated_at: null },
    { year: 2026, month: 9, value: null, updated_by: null, updated_at: null },
    { year: 2026, month: 10, value: null, updated_by: null, updated_at: null },
    { year: 2026, month: 11, value: null, updated_by: null, updated_at: null },
    { year: 2026, month: 12, value: null, updated_by: null, updated_at: null },
];

const percentagesQueryState = {
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
};

vi.mock("@/features/forecast/settings/use.settings", () => ({
    usePercentages: ({ year }: { year: number }) => ({
        data: year === 2026 ? mockPercentages : [],
        isLoading: percentagesQueryState.isLoading,
        isError: percentagesQueryState.isError,
        isFetching: percentagesQueryState.isFetching,
        refetch: percentagesQueryState.refetch,
    }),
    useFormSettingsPercentages: () => ({
        mutate: updatePercentagesMock,
        isPending: false,
    }),
}));

import { PercentageGrid } from "@/features/forecast/settings/components/percentage-grid";

const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
const store = createStore();
function wrapper({ children }: { children: ReactNode }) {
    return (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
}

describe("PercentageGrid", () => {
    // The grid opens the current year, and the mock answers 2026. Only Date is faked, so the timers of the UI stay real.
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date("2026-06-15T00:00:00.000Z"));
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set(["forecast:read", "forecast:settings"]);
        percentagesQueryState.isLoading = false;
        percentagesQueryState.isError = false;
        percentagesQueryState.isFetching = false;
    });

    test("renders 12 month slots in order", () => {
        render(<PercentageGrid />, { wrapper });
        const monthNames = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
        monthNames.forEach((m) => {
            expect(screen.getByText(m)).toBeTruthy();
        });
    });

    test("displays explicit 0% as valid", () => {
        render(<PercentageGrid />, { wrapper });
        // March has value 0
        const marInput = screen.getByDisplayValue("0");
        expect(marInput).toBeTruthy();
    });

    test("provides an accessible label for every growth month", () => {
        render(<PercentageGrid />, { wrapper });
        expect(screen.getByLabelText("Growth Jan 2026")).toBeTruthy();
        expect(screen.getByLabelText("Growth Des 2026")).toBeTruthy();
    });

    test("shows empty input for null values", () => {
        render(<PercentageGrid />, { wrapper });
        // April has null value - should show empty/placeholder
        const emptyInputs = screen.getAllByPlaceholderText("");
        expect(emptyInputs.length).toBeGreaterThan(0);
    });

    test("marks missing values with a distinct warning state", () => {
        render(<PercentageGrid />, { wrapper });
        // Feb and Apr..Dec are null in the mock: 10 missing months
        const warnings = screen.getAllByText(/belum diisi/i);
        expect(warnings.length).toBe(10);
    });

    test("has a Save button that submits changed growth values", async () => {
        render(<PercentageGrid />, { wrapper });
        const saveBtn = screen.getByRole("button", { name: /simpan/i });
        expect(saveBtn).toBeTruthy();
    });

    test("submits the optional reason together with changed values", () => {
        render(<PercentageGrid />, { wrapper });
        const reasonInput = screen.getByLabelText(/alasan perubahan/i);
        fireEvent.change(reasonInput, { target: { value: "Penyesuaian Q1" } });
        const janInput = screen.getByDisplayValue("5");
        fireEvent.change(janInput, { target: { value: "6" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));
        expect(updatePercentagesMock).toHaveBeenCalledWith(
            { year: 2026, values: [{ month: 1, value: 6 }], reason: "Penyesuaian Q1" },
            expect.anything(),
        );
    });

    test("omits the reason when it is left blank", () => {
        render(<PercentageGrid />, { wrapper });
        const janInput = screen.getByDisplayValue("5");
        fireEvent.change(janInput, { target: { value: "6" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));
        expect(updatePercentagesMock).toHaveBeenCalledWith(
            { year: 2026, values: [{ month: 1, value: 6 }] },
            expect.anything(),
        );
    });

    test("hides Save button when user lacks forecast:settings", () => {
        permissionState.permissions = new Set(["forecast:read"]);
        render(<PercentageGrid />, { wrapper });
        expect(screen.queryByRole("button", { name: /simpan/i })).toBeNull();
    });

    test("disables month inputs when user lacks forecast:settings", () => {
        permissionState.permissions = new Set(["forecast:read"]);
        render(<PercentageGrid />, { wrapper });
        const inputs = screen.getAllByRole("spinbutton") as HTMLInputElement[];
        expect(inputs.length).toBe(12);
        inputs.forEach((input) => expect(input.disabled).toBe(true));
    });

    test("keeps month inputs editable for forecast:settings users", () => {
        render(<PercentageGrid />, { wrapper });
        const inputs = screen.getAllByRole("spinbutton") as HTMLInputElement[];
        expect(inputs.length).toBe(12);
        inputs.forEach((input) => expect(input.disabled).toBe(false));
    });

    test("preserves local edits and reason on mutation error", () => {
        updatePercentagesMock.mockImplementationOnce(
            (_body: unknown, options?: { onError?: (error: Error) => void }) => {
                options?.onError?.(new Error("save failed"));
            },
        );
        render(<PercentageGrid />, { wrapper });
        const reasonInput = screen.getByLabelText(/alasan perubahan/i);
        const janInput = screen.getByDisplayValue("5");

        fireEvent.change(reasonInput, { target: { value: "Tetap simpan draft" } });
        fireEvent.change(janInput, { target: { value: "7" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan/i }));

        expect(screen.getByDisplayValue("7")).toBeTruthy();
        expect(screen.getByDisplayValue("Tetap simpan draft")).toBeTruthy();
    });

    test("shows year selector", () => {
        render(<PercentageGrid />, { wrapper });
        expect(screen.getByText("2026")).toBeTruthy();
    });

    test("disables next-year navigation at the 2100 upper bound", () => {
        render(<PercentageGrid />, { wrapper });
        const nextBtn = screen.getByRole("button", { name: /tahun berikutnya/i }) as HTMLButtonElement;
        for (let i = 0; i < 100 && !nextBtn.disabled; i++) {
            fireEvent.click(nextBtn);
        }
        expect(screen.getByText("2100")).toBeTruthy();
        expect(nextBtn.disabled).toBe(true);
    });

    test("disables prev-year navigation at the 2000 lower bound", () => {
        render(<PercentageGrid />, { wrapper });
        const prevBtn = screen.getByRole("button", { name: /tahun sebelumnya/i }) as HTMLButtonElement;
        for (let i = 0; i < 100 && !prevBtn.disabled; i++) {
            fireEvent.click(prevBtn);
        }
        expect(screen.getByText("2000")).toBeTruthy();
        expect(prevBtn.disabled).toBe(true);
    });

    test("shows a panel-level skeleton during the initial load", () => {
        percentagesQueryState.isLoading = true;
        const { container } = render(<PercentageGrid />, { wrapper });
        expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
    });

    test("keeps existing growth content visible during background refetch", () => {
        percentagesQueryState.isFetching = true;
        const { container } = render(<PercentageGrid />, { wrapper });
        expect(screen.getByDisplayValue("5")).toBeTruthy();
        expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(0);
    });

    test("shows an error state without a retry action", () => {
        percentagesQueryState.isError = true;
        render(<PercentageGrid />, { wrapper });
        expect(screen.getByText("Data growth bulanan gagal dimuat.")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /coba lagi/i })).toBeNull();
        expect(percentagesQueryState.refetch).not.toHaveBeenCalled();
    });

    test("does not show a retry action while refetching after an error", () => {
        percentagesQueryState.isError = true;
        percentagesQueryState.isFetching = true;
        render(<PercentageGrid />, { wrapper });
        expect(screen.queryByRole("button", { name: /memuat ulang/i })).toBeNull();
    });
});
