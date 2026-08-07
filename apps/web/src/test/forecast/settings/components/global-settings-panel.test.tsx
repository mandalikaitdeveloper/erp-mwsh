/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, test, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => permissionState.permissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((p) => permissionState.permissions.has(p)),
        hasAll: (permissions: string[]) => permissions.every((p) => permissionState.permissions.has(p)),
    }),
}));

const updateGlobalSettingsMock = vi.fn();
const mockSetting: {
    forecast_method: "MODEL" | "PERCENTAGE";
    use_lead_time: boolean;
    sales_history_months: number;
    safety_window_months: number;
    fg_forecast_active: boolean;
    auto_selection_metric: "MAE" | "MAPE";
    auto_mape_threshold: number | null;
    updated_by: string;
    updated_at: Date;
} = {
    forecast_method: "MODEL",
    use_lead_time: true,
    sales_history_months: 3,
    safety_window_months: 4,
    fg_forecast_active: true,
    auto_selection_metric: "MAE",
    auto_mape_threshold: null,
    updated_by: "tester@example.com",
    updated_at: new Date("2026-07-30T00:00:00.000Z"),
};

const globalQueryState = vi.hoisted(() => ({
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
    percentages: [] as Array<{ month: number; value: number | null }>,
}));

const updatePercentagesMock = vi.fn();

vi.mock("@/features/forecast/settings/use.settings", () => ({
    useGlobalSettings: () => ({
        data: globalQueryState.isLoading || globalQueryState.isError ? undefined : mockSetting,
        isLoading: globalQueryState.isLoading,
        isError: globalQueryState.isError,
        isFetching: globalQueryState.isFetching,
        refetch: globalQueryState.refetch,
    }),
    useFormSettingsGlobal: () => ({
        mutate: updateGlobalSettingsMock,
        isPending: false,
    }),
    usePercentages: () => ({ data: globalQueryState.percentages ?? [] }),
    useFormSettingsPercentages: () => ({
        mutate: updatePercentagesMock,
        isPending: false,
    }),
}));

import { GlobalSettingsPanel } from "@/features/forecast/settings/components/global-settings-panel";

const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
const store = createStore();
function wrapper({ children }: { children: ReactNode }) {
    return (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
}

describe("GlobalSettingsPanel", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set(["forecast:read", "forecast:settings"]);
        globalQueryState.isLoading = false;
        globalQueryState.isError = false;
        globalQueryState.isFetching = false;
        mockSetting.forecast_method = "MODEL";
        mockSetting.fg_forecast_active = true;
        mockSetting.auto_selection_metric = "MAE";
        mockSetting.auto_mape_threshold = null;
    });

    test("renders MODEL as active (pressed) by default", () => {
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByRole("button", { name: "MODEL" }).getAttribute("aria-pressed")).toBe("true");
        expect(screen.getByRole("button", { name: "PERCENTAGE" }).getAttribute("aria-pressed")).toBe("false");
    });

    test("shows growth grid when PERCENTAGE is selected", async () => {
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.queryByText("Growth Bulanan")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "PERCENTAGE" }));
        expect(screen.getByText("Growth Bulanan")).toBeTruthy();
        expect(screen.getByLabelText("Jan")).toBeTruthy();
    });

    test("initializes engine toggle from the persisted forecast_method", () => {
        mockSetting.forecast_method = "PERCENTAGE";
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByRole("button", { name: "PERCENTAGE" }).getAttribute("aria-pressed")).toBe("true");
        expect(screen.getByRole("button", { name: "MODEL" }).getAttribute("aria-pressed")).toBe("false");
    });

    test("submits forecast_method matching the selected engine toggle", async () => {
        render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "PERCENTAGE" }));
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0]).toMatchObject({ forecast_method: "PERCENTAGE" });
    });

    test("renders sales history and safety window with current values as comboboxes", () => {
        render(<GlobalSettingsPanel />, { wrapper });
        const comboboxes = screen.getAllByRole("combobox");
        expect(comboboxes.length).toBeGreaterThanOrEqual(2);
    });

    test("renders lead time toggle and the FG forecast active toggle", () => {
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByRole("checkbox", { name: /gunakan lead time/i })).toBeTruthy();
        expect(screen.getByRole("checkbox", { name: /fg forecast aktif/i })).toBeTruthy();
    });

    test("has a Save button that submits global settings", async () => {
        render(<GlobalSettingsPanel />, { wrapper });
        const saveBtn = screen.getByRole("button", { name: /simpan pengaturan/i });
        fireEvent.click(saveBtn);
        await waitFor(() => {
            expect(updateGlobalSettingsMock).toHaveBeenCalled();
        });
    });

    test("places validated fields and submit action in the same form", () => {
        render(<GlobalSettingsPanel />, { wrapper });
        const salesHistory = screen.getByLabelText(/riwayat penjualan/i);
        const save = screen.getByRole("button", { name: /simpan pengaturan/i });
        expect(salesHistory.closest("form")).toBe(save.closest("form"));
        expect(salesHistory.closest("form")).not.toBeNull();
    });

    test("validates request schema: valid defaults submit successfully", async () => {
        render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.submit(screen.getByRole("button", { name: /simpan pengaturan/i }).closest("form")!);
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
    });

    test("hides Save button when user lacks forecast:settings", () => {
        permissionState.permissions = new Set(["forecast:read"]);
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.queryByRole("button", { name: /simpan pengaturan/i })).toBeNull();
    });

    test("disables all form controls for read-only users", () => {
        permissionState.permissions = new Set(["forecast:read"]);
        mockSetting.auto_selection_metric = "MAPE";
        render(<GlobalSettingsPanel />, { wrapper });
        const salesCombobox = screen.getByLabelText(/riwayat penjualan/i);
        const safetyCombobox = screen.getByLabelText(/window safety stock/i);
        expect((salesCombobox as HTMLButtonElement).disabled).toBe(true);
        expect((safetyCombobox as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("checkbox", { name: /gunakan lead time/i }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("checkbox", { name: /fg forecast aktif/i }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: "MAE" }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: "MAPE" }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByLabelText(/batas ambang mape/i) as HTMLInputElement).disabled).toBe(true);
    });

    test("renders panel title", () => {
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByText("Global & Engine")).toBeTruthy();
    });

    test("shows a panel-level skeleton during the initial load", () => {
        globalQueryState.isLoading = true;
        const { container } = render(<GlobalSettingsPanel />, { wrapper });
        expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
    });

    test("shows an error state without a retry action", () => {
        globalQueryState.isError = true;
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByText("Pengaturan global gagal dimuat.")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /coba lagi/i })).toBeNull();
        expect(globalQueryState.refetch).not.toHaveBeenCalled();
    });

    test("shows a caption noting the lead-time toggle also applies to Forecast RM", () => {
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByText(/berlaku juga untuk forecast rm/i)).toBeTruthy();
    });

    test("submits fg_forecast_active toggled off", async () => {
        render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.click(screen.getByRole("checkbox", { name: /fg forecast aktif/i }));
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0]).toMatchObject({ fg_forecast_active: false });
    });

    test("shows the AUTO metric selector and MAPE threshold input only for the MODEL engine", () => {
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByRole("button", { name: "MAE" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "MAPE" })).toBeTruthy();
        expect(screen.queryByLabelText(/batas ambang mape/i)).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "MAPE" }));
        expect(screen.getByLabelText(/batas ambang mape/i)).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "PERCENTAGE" }));
        expect(screen.queryByLabelText(/batas ambang mape/i)).toBeNull();
    });

    test("defaults the AUTO metric selector to MAE and submits MAPE when switched", async () => {
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByRole("button", { name: "MAE" }).getAttribute("aria-pressed")).toBe("true");
        fireEvent.click(screen.getByRole("button", { name: "MAPE" }));
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0]).toMatchObject({ auto_selection_metric: "MAPE" });
    });

    test("submits a numeric auto_mape_threshold", async () => {
        render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "MAPE" }));
        fireEvent.change(screen.getByLabelText(/batas ambang mape/i), { target: { value: "12.5" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0]).toMatchObject({ auto_mape_threshold: 12.5 });
    });

    test("submits null auto_mape_threshold when cleared", async () => {
        mockSetting.auto_mape_threshold = 20;
        mockSetting.auto_selection_metric = "MAPE";
        render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.change(screen.getByLabelText(/batas ambang mape/i), { target: { value: "" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0]).toMatchObject({ auto_mape_threshold: null });
    });
});
