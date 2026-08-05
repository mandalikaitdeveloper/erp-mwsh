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
const mockSetting = {
    forecast_method: "MODEL" as const,
    use_lead_time: true,
    sales_history_months: 3,
    safety_window_months: 4,
    updated_by: "tester@example.com",
    updated_at: new Date("2026-07-30T00:00:00.000Z"),
};

const globalQueryState = vi.hoisted(() => ({
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
}));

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
    });

    test("renders MODEL as active and PERCENTAGE as disabled", () => {
        render(<GlobalSettingsPanel />, { wrapper });
        expect((screen.getByRole("button", { name: "MODEL" }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: "PERCENTAGE" }) as HTMLButtonElement).disabled).toBe(true);
    });

    test("shows disabled engine explanation text", () => {
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByText(/sedang dalam pengembangan/i)).toBeTruthy();
    });

    test("renders sales history and safety window with current values", () => {
        render(<GlobalSettingsPanel />, { wrapper });
        const inputs = screen.getAllByRole("spinbutton");
        expect(inputs.length).toBeGreaterThanOrEqual(2);
    });

    test("renders lead time toggle", () => {
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByRole("checkbox")).toBeTruthy();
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

    test("validates request schema and exposes field errors without submitting", async () => {
        render(<GlobalSettingsPanel />, { wrapper });
        fireEvent.change(screen.getByLabelText(/riwayat penjualan/i), { target: { value: "13" } });
        fireEvent.change(screen.getByLabelText(/window safety stock/i), { target: { value: "" } });
        fireEvent.submit(screen.getByRole("button", { name: /simpan pengaturan/i }).closest("form")!);
        await waitFor(() => expect(updateGlobalSettingsMock).not.toHaveBeenCalled());
        expect(screen.getAllByRole("alert").length).toBeGreaterThanOrEqual(2);
    });

    test("hides Save button when user lacks forecast:settings", () => {
        permissionState.permissions = new Set(["forecast:read"]);
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.queryByRole("button", { name: /simpan pengaturan/i })).toBeNull();
    });

    test("disables all form controls for read-only users", () => {
        permissionState.permissions = new Set(["forecast:read"]);
        render(<GlobalSettingsPanel />, { wrapper });
        expect((screen.getByLabelText(/riwayat penjualan/i) as HTMLInputElement).disabled).toBe(true);
        expect((screen.getByLabelText(/window safety stock/i) as HTMLInputElement).disabled).toBe(true);
        expect((screen.getByRole("checkbox") as HTMLButtonElement).disabled).toBe(true);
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
});
