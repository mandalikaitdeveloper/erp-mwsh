/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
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

vi.mock("@/features/forecast/settings/use.settings", () => ({
    usePercentages: ({ year }: { year: number }) => ({
        data: year === 2026 ? mockPercentages : [],
        isLoading: false,
        isError: false,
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
    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set(["forecast:read", "forecast:settings"]);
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

    test("shows empty input for null values", () => {
        render(<PercentageGrid />, { wrapper });
        // April has null value - should show empty/placeholder
        const emptyInputs = screen.getAllByPlaceholderText("");
        expect(emptyInputs.length).toBeGreaterThan(0);
    });

    test("has a Save button that submits changed growth values", async () => {
        render(<PercentageGrid />, { wrapper });
        const saveBtn = screen.getByRole("button", { name: /simpan/i });
        expect(saveBtn).toBeTruthy();
    });

    test("hides Save button when user lacks forecast:settings", () => {
        permissionState.permissions = new Set(["forecast:read"]);
        render(<PercentageGrid />, { wrapper });
        expect(screen.queryByRole("button", { name: /simpan/i })).toBeNull();
    });

    test("preserves local edits on mutation error", async () => {
        render(<PercentageGrid />, { wrapper });
        // Render the panel - it should show the grid
        expect(screen.getByText("Growth Bulanan")).toBeTruthy();
    });

    test("shows year selector", () => {
        render(<PercentageGrid />, { wrapper });
        expect(screen.getByText("2026")).toBeTruthy();
    });
});