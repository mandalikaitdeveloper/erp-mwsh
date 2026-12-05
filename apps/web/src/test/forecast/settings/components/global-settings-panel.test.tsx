/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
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
    outlet_service_level: number;
    warehouse_safety_stock_percentage: number;
    warehouse_safety?: WarehouseSafetyDTO;
    auto_selection_metric: "MAE" | "MAPE";
    auto_mape_threshold: number | null;
    auto_switch_margin?: number;
    updated_by: string;
    updated_at: Date;
} = {
    forecast_method: "MODEL",
    use_lead_time: true,
    sales_history_months: 3,
    safety_window_months: 4,
    fg_forecast_active: true,
    outlet_service_level: 80,
    warehouse_safety_stock_percentage: 20,
    warehouse_safety: {
        top6: { percentage: 30, sales_window_months: 3, application_months: 6 },
        others: { percentage: 20, sales_window_months: 2, application_months: 3 },
    },
    auto_selection_metric: "MAE",
    auto_mape_threshold: null,
    updated_by: "tester@example.com",
    updated_at: new Date("2026-07-30T00:00:00.000Z"),
};

const globalQueryState = vi.hoisted(() => ({
    setting: undefined as typeof mockSetting | undefined,
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
    growthFetching: false,
    growthError: false,
    percentages: [] as Array<{ month: number; value: number | null }>,
}));

const updatePercentagesMock = vi.fn();
const menuState = vi.hoisted(() => ({ failed: false, reload: vi.fn() }));

vi.mock("@/features/forecast/settings/use.settings", () => ({
    useGlobalSettings: () => ({
        data: globalQueryState.isLoading || globalQueryState.isError ? undefined : (globalQueryState.setting ?? mockSetting),
        isLoading: globalQueryState.isLoading,
        isError: globalQueryState.isError,
        isFetching: globalQueryState.isFetching,
        refetch: globalQueryState.refetch,
    }),
    useFormSettingsGlobal: () => ({
        mutate: updateGlobalSettingsMock,
        isPending: false,
        menuRefreshFailed: menuState.failed,
        reloadMenu: menuState.reload,
    }),
    usePercentages: () => ({ data: globalQueryState.percentages, isFetching: globalQueryState.growthFetching, isError: globalQueryState.growthError, isPending: false }),
    useFormSettingsPercentages: () => ({
        mutate: updatePercentagesMock,
        isPending: false,
    }),
}));

import { ApiClientError } from "@/lib/api";
import { WAREHOUSE_SAFETY_DEFAULTS, type WarehouseSafetyDTO } from "@erp/shared/forecast/settings/settings.schema";
import { GlobalSettingsPanel } from "@/features/forecast/settings/components/global-settings-panel";

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const store = createStore();
    return (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
}

describe("GlobalSettingsPanel", () => {
    test("preserves dirty engine draft on server refresh and reloads explicitly", () => {
        const onEngineChange = vi.fn();
        const { rerender } = render(<GlobalSettingsPanel onEngineChange={onEngineChange} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "PERCENTAGE" }));
        globalQueryState.setting = { ...mockSetting, use_lead_time: false };
        rerender(<GlobalSettingsPanel onEngineChange={onEngineChange} />);
        expect(screen.getByRole("button", { name: "PERCENTAGE" }).getAttribute("aria-pressed")).toBe("true");
        expect(onEngineChange).toHaveBeenLastCalledWith("PERCENTAGE");
        expect(screen.getByRole("alert").textContent).toContain("Perubahan belum disimpan");
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang Pengaturan" }));
        expect(screen.getByRole("button", { name: "MODEL" }).getAttribute("aria-pressed")).toBe("true");
    });

    test("pristine settings follow server refresh without a conflict message", () => {
        const { rerender } = render(<GlobalSettingsPanel />, { wrapper });
        globalQueryState.setting = { ...mockSetting, forecast_method: "PERCENTAGE" };
        rerender(<GlobalSettingsPanel />);
        expect(screen.getByRole("button", { name: "PERCENTAGE" }).getAttribute("aria-pressed")).toBe("true");
        expect(screen.queryByRole("alert")).toBeNull();
    });

    test("own successful save clears dirty baseline; failed save retains draft", async () => {
        const { rerender } = render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "PERCENTAGE" }));
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        const options = updateGlobalSettingsMock.mock.calls[0]?.[1] as { onSuccess: (saved: typeof mockSetting) => void };
        const saved = { ...mockSetting, forecast_method: "PERCENTAGE" as const };
        act(() => options.onSuccess(saved));
        globalQueryState.setting = { ...saved, use_lead_time: false };
        rerender(<GlobalSettingsPanel />);
        expect(screen.queryByRole("alert")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "MODEL" }));
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalledTimes(2));
        const failedOptions = updateGlobalSettingsMock.mock.calls[1]?.[1] as { onError: (error: ApiClientError) => void };
        act(() => failedOptions.onError(new ApiClientError(409, "Settings conflict")));
        globalQueryState.setting = { ...saved, safety_window_months: 5 };
        rerender(<GlobalSettingsPanel />);
        expect(screen.getByRole("button", { name: "MODEL" }).getAttribute("aria-pressed")).toBe("true");
        expect(screen.getByRole("alert").textContent).toContain("Perubahan belum disimpan");
    });

    test("reverting a dirty draft to clean adopts the already observed latest server settings", () => {
        const { rerender } = render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "PERCENTAGE" }));
        globalQueryState.setting = { ...mockSetting, use_lead_time: false };
        rerender(<GlobalSettingsPanel />);
        expect(screen.getByRole("alert")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "MODEL" }));
        expect(screen.queryByRole("alert")).toBeNull();
        expect(screen.getByRole("checkbox", { name: /gunakan lead time/i }).getAttribute("data-state")).toBe("unchecked");
    });

    test("own global save completion preserves edits made during the request", async () => {
        const { rerender } = render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: "PERCENTAGE" }));
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        const options = updateGlobalSettingsMock.mock.calls[0]?.[1] as { onSuccess: (saved: typeof mockSetting) => void };
        fireEvent.click(screen.getByRole("button", { name: "MODEL" }));
        const saved = { ...mockSetting, forecast_method: "PERCENTAGE" as const };
        act(() => options.onSuccess(saved));
        globalQueryState.setting = saved; rerender(<GlobalSettingsPanel />);
        expect(screen.getByRole("button", { name: "MODEL" }).getAttribute("aria-pressed")).toBe("true");
        expect(screen.queryByRole("alert")).toBeNull();
    });

    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set(["forecast:read", "forecast:settings"]);
        globalQueryState.setting = undefined;
        globalQueryState.isLoading = false;
        globalQueryState.isError = false;
        globalQueryState.isFetching = false;
        globalQueryState.growthFetching = false;
        globalQueryState.growthError = false;
        globalQueryState.percentages = [];
        menuState.failed = false;
        mockSetting.forecast_method = "MODEL";
        mockSetting.use_lead_time = true;
        mockSetting.fg_forecast_active = true;
        mockSetting.auto_selection_metric = "MAE";
        mockSetting.auto_mape_threshold = null;
        mockSetting.auto_switch_margin = 2;
    });

    test("AC27: shows no menu alert while the menu refresh did not fail", () => {
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.queryByText("Pengaturan tersimpan, tetapi menu belum diperbarui.")).toBeNull();
        expect(screen.queryByRole("button", { name: "Muat Ulang" })).toBeNull();
    });

    test("AC27: a failed menu refresh after a confirmed save shows a warning Alert with Muat Ulang", () => {
        menuState.failed = true;
        render(<GlobalSettingsPanel />, { wrapper });
        const alert = screen.getByRole("alert");
        expect(alert.textContent).toContain("Pengaturan tersimpan, tetapi menu belum diperbarui.");
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
        expect(menuState.reload).toHaveBeenCalledTimes(1);
    });

    test("renders MODEL as active (pressed) by default", () => {
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByRole("button", { name: "MODEL" }).getAttribute("aria-pressed")).toBe("true");
        expect(screen.getByRole("button", { name: "PERCENTAGE" }).getAttribute("aria-pressed")).toBe("false");
    });

    test("selects PERCENTAGE, reveals growth controls, and saves the selected engine", async () => {
        const onEngineChange = vi.fn();
        render(<GlobalSettingsPanel onEngineChange={onEngineChange} />, { wrapper });
        const percentage = screen.getByRole("button", { name: "PERCENTAGE" });
        expect((percentage as HTMLButtonElement).disabled).toBe(false);
        fireEvent.click(percentage);
        expect(percentage.getAttribute("aria-pressed")).toBe("true");
        expect(screen.getByText("Growth Bulanan")).toBeTruthy();
        expect(screen.getAllByRole("spinbutton")).toHaveLength(12);
        expect(onEngineChange).toHaveBeenLastCalledWith("PERCENTAGE");
        expect(updateGlobalSettingsMock).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0]).toMatchObject({ forecast_method: "PERCENTAGE" });
    });

    test.each(["loading", "error"])("does not save previous year's draft while new year is %s", (state) => {
        mockSetting.forecast_method = "PERCENTAGE";
        globalQueryState.percentages = [{ month: 1, value: 15 }];
        const { rerender } = render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.change(screen.getByRole("spinbutton", { name: "Jan" }), { target: { value: "99" } });
        expect(screen.getByRole("button", { name: "Simpan Growth" }).hasAttribute("disabled")).toBe(false);
        globalQueryState.growthFetching = state === "loading";
        globalQueryState.growthError = state === "error";
        fireEvent.click(screen.getByRole("button", { name: "Tahun berikutnya" }));
        rerender(<GlobalSettingsPanel />);
        expect(screen.getByRole("button", { name: "Simpan Growth" }).hasAttribute("disabled")).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: "Simpan Growth" }));
        expect(updatePercentagesMock).not.toHaveBeenCalled();
        globalQueryState.growthFetching = false;
        globalQueryState.growthError = false;
        globalQueryState.percentages = [{ month: 1, value: 22 }];
        rerender(<GlobalSettingsPanel />);
        expect((screen.getByRole("spinbutton", { name: "Jan" }) as HTMLInputElement).value).toBe("22");
        fireEvent.change(screen.getByRole("spinbutton", { name: "Jan" }), { target: { value: "23" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Growth" }));
        expect(updatePercentagesMock.mock.calls[0][0]).toMatchObject({ year: new Date().getFullYear() + 1, values: [{ month: 1, value: 23 }] });
    });

    test("clears configured Growth with explicit null even when it is the only edit", () => {
        mockSetting.forecast_method = "PERCENTAGE";
        globalQueryState.percentages = [{ month: 1, value: 15 }];
        render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.change(screen.getByRole("spinbutton", { name: "Jan" }), { target: { value: "" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Growth" }));
        expect(updatePercentagesMock).toHaveBeenCalledOnce();
        expect(updatePercentagesMock.mock.calls[0][0]).toEqual({ year: new Date().getFullYear(), values: [{ month: 1, value: null }] });
    });

    test("saves mixed numeric and clear edits without rewriting untouched months", () => {
        mockSetting.forecast_method = "PERCENTAGE";
        globalQueryState.percentages = [{ month: 1, value: 15 }, { month: 2, value: 20 }, { month: 3, value: 30 }];
        render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.change(screen.getByRole("spinbutton", { name: "Jan" }), { target: { value: "" } });
        fireEvent.change(screen.getByRole("spinbutton", { name: "Feb" }), { target: { value: "0" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Growth" }));
        expect(updatePercentagesMock.mock.calls[0][0]).toEqual({ year: new Date().getFullYear(), values: [{ month: 1, value: null }, { month: 2, value: 0 }] });
    });

    test("saves numeric Growth without converting untouched blank months into null updates", () => {
        mockSetting.forecast_method = "PERCENTAGE";
        render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.change(screen.getByRole("spinbutton", { name: "Jan" }), { target: { value: "0" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Growth" }));
        expect(updatePercentagesMock.mock.calls[0][0]).toEqual({ year: new Date().getFullYear(), values: [{ month: 1, value: 0 }] });
    });

    test("preserves edited growth for same year during background refresh", () => {
        mockSetting.forecast_method = "PERCENTAGE";
        globalQueryState.percentages = [{ month: 1, value: 15 }];
        const { rerender } = render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.change(screen.getByRole("spinbutton", { name: "Jan" }), { target: { value: "99" } });
        globalQueryState.growthFetching = true;
        rerender(<GlobalSettingsPanel />);
        expect(screen.getByRole("button", { name: "Simpan Growth" }).hasAttribute("disabled")).toBe(true);
        globalQueryState.growthFetching = false;
        globalQueryState.percentages = [{ month: 1, value: 22 }];
        rerender(<GlobalSettingsPanel />);
        expect((screen.getByRole("spinbutton", { name: "Jan" }) as HTMLInputElement).value).toBe("99");
        expect(screen.getByRole("button", { name: "Simpan Growth" }).hasAttribute("disabled")).toBe(false);
    });

    test("initializes engine toggle from the persisted forecast_method", () => {
        mockSetting.forecast_method = "PERCENTAGE";
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByRole("button", { name: "PERCENTAGE" }).getAttribute("aria-pressed")).toBe("true");
        expect(screen.getByRole("button", { name: "MODEL" }).getAttribute("aria-pressed")).toBe("false");
    });

    test("disables Percentage while FG Forecast is inactive without changing MODEL", () => {
        mockSetting.fg_forecast_active = false;
        render(<GlobalSettingsPanel />, { wrapper });
        const percentage = screen.getByRole("button", { name: "PERCENTAGE" });
        expect((percentage as HTMLButtonElement).disabled).toBe(true);
        fireEvent.click(percentage);
        expect(screen.getByRole("button", { name: "MODEL" }).getAttribute("aria-pressed")).toBe("true");
        expect(screen.getByText("Aktifkan FG Forecast untuk memilih Percentage.")).toBeTruthy();
    });

    test("rejects turning FG off in Percentage and keeps the selected method", async () => {
        mockSetting.forecast_method = "PERCENTAGE";
        render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.click(screen.getByRole("checkbox", { name: /fg forecast aktif/i }));
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Mode Percentage hanya dapat dipakai saat FG Forecast aktif"));
        expect(updateGlobalSettingsMock).not.toHaveBeenCalled();
        expect(screen.getByRole("button", { name: "PERCENTAGE" }).getAttribute("aria-pressed")).toBe("true");
        fireEvent.click(screen.getByRole("button", { name: "MODEL" }));
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0]).toMatchObject({ forecast_method: "MODEL", fg_forecast_active: false });
    });

    test("submits forecast_method matching the selected engine toggle", async () => {
        render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0]).toMatchObject({ forecast_method: "MODEL" });
    });

    test("renders sales history and safety window with current values as comboboxes", () => {
        mockSetting.forecast_method = "PERCENTAGE";
        render(<GlobalSettingsPanel />, { wrapper });
        const comboboxes = screen.getAllByRole("combobox");
        expect(comboboxes.length).toBeGreaterThanOrEqual(2);
    });

    test("saves the chosen % Safety Gudang of a scope under warehouse_safety", async () => {
        // jsdom has no scrollIntoView; the option list calls it on open.
        Element.prototype.scrollIntoView = vi.fn();
        mockSetting.forecast_method = "PERCENTAGE";
        render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.click(screen.getByRole("combobox", { name: "% Safety Gudang Lainnya" }));
        fireEvent.click(await screen.findByRole("option", { name: "30%" }));
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0].warehouse_safety).toEqual({
            top6: { percentage: 30, sales_window_months: 3, application_months: 6 },
            others: { percentage: 30, sales_window_months: 2, application_months: 3 },
        });
    });

    test("shows the saved scope values", () => {
        mockSetting.forecast_method = "PERCENTAGE";
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByRole("combobox", { name: "% Safety Gudang Top 6" }).textContent).toContain("30%");
        expect(screen.getByRole("combobox", { name: "% Safety Gudang Lainnya" }).textContent).toContain("20%");
        expect(screen.getByRole("img", { name: "Bulan penerapan Lainnya: M1–M3" })).toBeTruthy();
    });

    test("lock window: a response without warehouse_safety shows the old percentage for both scopes and the default months", async () => {
        globalQueryState.setting = { ...mockSetting, forecast_method: "PERCENTAGE", warehouse_safety_stock_percentage: 40, warehouse_safety: undefined };
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByRole("combobox", { name: "% Safety Gudang Top 6" }).textContent).toContain("40%");
        expect(screen.getByRole("combobox", { name: "% Safety Gudang Lainnya" }).textContent).toContain("40%");
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0].warehouse_safety).toEqual({
            top6: { ...WAREHOUSE_SAFETY_DEFAULTS.top6, percentage: 40 },
            others: { ...WAREHOUSE_SAFETY_DEFAULTS.others, percentage: 40 },
        });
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
        mockSetting.forecast_method = "PERCENTAGE";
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
        mockSetting.fg_forecast_active = false;
        mockSetting.auto_selection_metric = "MAPE";
        render(<GlobalSettingsPanel />, { wrapper });
        // DS-O03: a value the user can never edit shows as plain text.
        expect(screen.queryByRole("combobox", { name: /rata-rata safety stock fc/i })).toBeNull();
        expect(screen.getByText("Rata-rata Safety Stock FC")).toBeTruthy();
        expect(screen.getByText("4 bulan")).toBeTruthy();
        expect((screen.getByRole("checkbox", { name: /gunakan lead time/i }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("checkbox", { name: /fg forecast aktif/i }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: "MODEL" }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: "PERCENTAGE" }) as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText("Metrik aktif: MAPE")).toBeTruthy();
        expect((screen.getByLabelText(/batas ambang mape/i) as HTMLInputElement).disabled).toBe(true);
    });

    test("shows the Percentage card values as plain text for read-only users, with no select", () => {
        permissionState.permissions = new Set(["forecast:read"]);
        mockSetting.forecast_method = "PERCENTAGE";
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.queryAllByRole("combobox")).toHaveLength(0);
        expect(screen.getByText("Riwayat penjualan")).toBeTruthy();
        expect(screen.getByText("Rata-rata Safety Stock FC")).toBeTruthy();
        expect(screen.getByRole("table")).toBeTruthy();
        expect(screen.getByRole("img", { name: "Bulan penerapan Top 6: M1–M6" })).toBeTruthy();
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
        expect(screen.getByText(/Forecast RM memakai alur perhitungan tersendiri/i)).toBeTruthy();
    });

    test("submits fg_forecast_active toggled off", async () => {
        render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.click(screen.getByRole("checkbox", { name: /fg forecast aktif/i }));
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0]).toMatchObject({ fg_forecast_active: false });
    });

    test("does not reset edited FG forecast state when onEngineChange identity changes", async () => {
        const firstOnEngineChange = vi.fn();
        const { rerender } = render(<GlobalSettingsPanel onEngineChange={firstOnEngineChange} />, { wrapper });
        fireEvent.click(screen.getByRole("checkbox", { name: /fg forecast aktif/i }));

        rerender(<GlobalSettingsPanel onEngineChange={vi.fn()} />);
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));

        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0]).toMatchObject({ fg_forecast_active: false });
    });

    test("shows derived MAE mode and hides MAPE threshold while FG Forecast is active", () => {
        mockSetting.fg_forecast_active = true;
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByText("Metrik aktif: MAE")).toBeTruthy();
        expect(screen.queryByLabelText(/batas ambang mape/i)).toBeNull();
        expect(screen.queryByRole("button", { name: "MAPE" })).toBeNull();
        expect((screen.getByRole("button", { name: "PERCENTAGE" }) as HTMLButtonElement).disabled).toBe(false);
    });

    test("shows derived MAPE mode and submits threshold while FG Forecast is inactive", async () => {
        mockSetting.fg_forecast_active = false;
        mockSetting.auto_selection_metric = "MAPE";
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByText("Metrik aktif: MAPE")).toBeTruthy();
        fireEvent.change(screen.getByLabelText(/batas ambang mape/i), { target: { value: "12.5" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0]).toMatchObject({
            fg_forecast_active: false,
            outlet_service_level: 80,
            auto_selection_metric: "MAPE",
            auto_mape_threshold: 12.5,
        });
    });

    test("submits null auto_mape_threshold when cleared", async () => {
        mockSetting.auto_mape_threshold = 20;
        mockSetting.fg_forecast_active = false;
        mockSetting.auto_selection_metric = "MAPE";
        render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.change(screen.getByLabelText(/batas ambang mape/i), { target: { value: "" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0]).toMatchObject({ auto_mape_threshold: null });
    });
});

describe("GlobalSettingsPanel method scope (BR7-BR9)", () => {
    const WINDOW_INPUTS = [/riwayat penjualan/i, /rata-rata safety stock fc/i, /target layanan/i, /% safety gudang top 6/i, /% safety gudang lainnya/i];

    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set(["forecast:read", "forecast:settings"]);
        globalQueryState.setting = undefined;
        globalQueryState.isLoading = false;
        globalQueryState.isError = false;
        globalQueryState.growthFetching = false;
        globalQueryState.growthError = false;
        globalQueryState.percentages = [];
        menuState.failed = false;
        mockSetting.forecast_method = "MODEL";
        mockSetting.use_lead_time = true;
        mockSetting.fg_forecast_active = true;
        mockSetting.auto_selection_metric = "MAE";
        mockSetting.auto_mape_threshold = null;
        mockSetting.sales_history_months = 3;
        mockSetting.safety_window_months = 4;
    });

    test("AC12: Model with FG Forecast active hides all four inputs and the card", () => {
        render(<GlobalSettingsPanel />, { wrapper });
        for (const name of WINDOW_INPUTS) expect(screen.queryByLabelText(name)).toBeNull();
        expect(screen.queryByText("Jendela Waktu")).toBeNull();
        expect(screen.queryByRole("table")).toBeNull();
        expect(screen.getByRole("checkbox", { name: /gunakan lead time/i })).toBeTruthy();
    });

    test("AC13: Model with FG Forecast inactive shows only Rata-rata Safety Stock FC", () => {
        mockSetting.fg_forecast_active = false;
        mockSetting.auto_selection_metric = "MAPE";
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByLabelText(/rata-rata safety stock fc/i)).toBeTruthy();
        expect(screen.queryByLabelText(/riwayat penjualan/i)).toBeNull();
        expect(screen.queryByLabelText(/target layanan/i)).toBeNull();
        expect(screen.queryByLabelText(/% safety gudang/i)).toBeNull();
        expect(screen.queryByRole("table")).toBeNull();
        expect(screen.getByText("Bulan rata-rata pemakaian untuk Safety Stock RM dan Resep BOM saat FG Forecast nonaktif.")).toBeTruthy();
    });

    test("AC14: Percentage shows the steps, the inputs, the scope table, and the month bars", () => {
        mockSetting.forecast_method = "PERCENTAGE";
        render(<GlobalSettingsPanel />, { wrapper });
        for (const name of WINDOW_INPUTS) expect(screen.getByLabelText(name)).toBeTruthy();
        expect(screen.getByRole("list", { name: "Alur hitung" })).toBeTruthy();
        expect(screen.getByRole("columnheader", { name: "★ Top 6" })).toBeTruthy();
        expect(screen.getByRole("columnheader", { name: "Lainnya" })).toBeTruthy();
        expect(screen.getByRole("img", { name: "Bulan penerapan Lainnya: M1–M3" }).querySelectorAll('[data-marked="true"]')).toHaveLength(3);
        expect(screen.getByText("Safety Stock FC = rata-rata Forecast setelah stok di M1–M4 × % Safety per FG.")).toBeTruthy();
    });

    test("the card follows the unsaved method and FG Forecast fields", () => {
        mockSetting.forecast_method = "PERCENTAGE";
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByLabelText(/riwayat penjualan/i)).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "MODEL" }));
        expect(screen.queryByLabelText(/riwayat penjualan/i)).toBeNull();
        expect(screen.queryByText("Jendela Waktu")).toBeNull();
        fireEvent.click(screen.getByRole("checkbox", { name: /fg forecast aktif/i }));
        expect(screen.getByLabelText(/rata-rata safety stock fc/i)).toBeTruthy();
    });

    test("AC14: Model hides the scope table; hidden inputs keep their stored values in the PUT body", async () => {
        mockSetting.sales_history_months = 6;
        mockSetting.safety_window_months = 5;
        mockSetting.outlet_service_level = 90;
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.queryByLabelText(/riwayat penjualan/i)).toBeNull();
        expect(screen.queryByRole("table")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0]).toMatchObject({
            forecast_method: "MODEL",
            sales_history_months: 6,
            safety_window_months: 5,
            outlet_service_level: 90,
            warehouse_safety: {
                top6: { percentage: 30, sales_window_months: 3, application_months: 6 },
                others: { percentage: 20, sales_window_months: 2, application_months: 3 },
            },
        });
    });
});

describe("GlobalSettingsPanel auto switch margin (AC15, AC25)", () => {
    beforeEach(() => {
        updateGlobalSettingsMock.mockReset();
        permissionState.permissions = new Set(["forecast:settings:manage", "forecast:settings"]);
        globalQueryState.setting = undefined;
        mockSetting.forecast_method = "MODEL";
        mockSetting.fg_forecast_active = false;
        mockSetting.auto_selection_metric = "MAPE";
        mockSetting.auto_mape_threshold = null;
        mockSetting.auto_switch_margin = 2;
    });

    test("shows the margin input with its help text only while FG Forecast is inactive", () => {
        const { unmount } = render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByLabelText(/margin ganti model/i)).toBeTruthy();
        expect(screen.getByText(/model terbaik lebih akurat lebih dari margin ini/i)).toBeTruthy();
        expect(screen.getByText(/model periode lalu langsung diganti bila mape-nya di atas ambang/i)).toBeTruthy();
        unmount();
        mockSetting.fg_forecast_active = true;
        mockSetting.auto_selection_metric = "MAE";
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.queryByLabelText(/margin ganti model/i)).toBeNull();
    });

    test("starts from the stored margin and always sends it", async () => {
        mockSetting.auto_switch_margin = 7;
        render(<GlobalSettingsPanel />, { wrapper });
        expect((screen.getByLabelText(/margin ganti model/i) as HTMLInputElement).value).toBe("7");
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0]).toMatchObject({ auto_switch_margin: 7 });
    });

    test("falls back to the default 2 when the response has no margin", async () => {
        mockSetting.auto_switch_margin = undefined;
        render(<GlobalSettingsPanel />, { wrapper });
        expect((screen.getByLabelText(/margin ganti model/i) as HTMLInputElement).value).toBe("2");
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0]).toMatchObject({ auto_switch_margin: 2 });
    });

    test("sends the edited margin, and 0 turns the rule off", async () => {
        render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.change(screen.getByLabelText(/margin ganti model/i), { target: { value: "0" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0]).toMatchObject({ auto_switch_margin: 0 });
    });

    test("keeps the stored margin in the payload while FG Forecast is active", async () => {
        mockSetting.fg_forecast_active = true;
        mockSetting.auto_selection_metric = "MAE";
        mockSetting.auto_switch_margin = 7;
        render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        expect(updateGlobalSettingsMock.mock.calls[0]?.[0]).toMatchObject({ auto_switch_margin: 7 });
    });

    test("rejects a margin below 0 on the client and does not call the API", async () => {
        render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.change(screen.getByLabelText(/margin ganti model/i), { target: { value: "-1" } });
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(screen.getByText("Margin harus 0 sampai 100, maksimal 2 desimal.")).toBeTruthy());
        expect(updateGlobalSettingsMock).not.toHaveBeenCalled();
    });

    test("maps a 422 on auto_switch_margin to the field", async () => {
        render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: /simpan pengaturan/i }));
        await waitFor(() => expect(updateGlobalSettingsMock).toHaveBeenCalled());
        const options = updateGlobalSettingsMock.mock.calls[0]?.[1] as { onError: (error: ApiClientError) => void };
        act(() =>
            options.onError(
                new ApiClientError(422, "Validation failed", {
                    details: [{ path: ["auto_switch_margin"], message: "Number must be less than or equal to 100" }],
                }),
            ),
        );
        await waitFor(() => expect(screen.getByText("Margin harus 0 sampai 100, maksimal 2 desimal.")).toBeTruthy());
    });
});
