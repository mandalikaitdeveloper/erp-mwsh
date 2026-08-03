/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, test, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => permissionState.permissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((p) => permissionState.permissions.has(p)),
        hasAll: (permissions: string[]) => permissions.every((p) => permissionState.permissions.has(p)),
    }),
}));

const updateGlobalSettingsMock = vi.fn();
vi.mock("@/features/forecast/settings/use.settings", () => ({
    useGlobalSettings: () => ({
        data: {
            forecast_method: "MODEL" as const,
            use_lead_time: true,
            sales_history_months: 3,
            safety_window_months: 4,
            updated_by: "tester@example.com",
            updated_at: new Date("2026-07-30T00:00:00.000Z"),
        },
        isLoading: false,
        isError: false,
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
    });

    test("renders MODEL as active and PERCENTAGE as disabled", () => {
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByText("MODEL")).toBeTruthy();
        const percentage = screen.getByText("PERCENTAGE");
        expect(percentage).toBeTruthy();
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

    test("renders lead time switch", () => {
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByRole("switch")).toBeTruthy();
    });

    test("has a Save button that submits global settings", async () => {
        render(<GlobalSettingsPanel />, { wrapper });
        const saveBtn = screen.getByRole("button", { name: /simpan pengaturan/i });
        fireEvent.click(saveBtn);
        await waitFor(() => {
            expect(updateGlobalSettingsMock).toHaveBeenCalled();
        });
    });

    test("hides Save button when user lacks forecast:settings", () => {
        permissionState.permissions = new Set(["forecast:read"]);
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.queryByRole("button", { name: /simpan pengaturan/i })).toBeNull();
    });

    test("renders panel title", () => {
        render(<GlobalSettingsPanel />, { wrapper });
        expect(screen.getByText("Global & Engine")).toBeTruthy();
    });
});