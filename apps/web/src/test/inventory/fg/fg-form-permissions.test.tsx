/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
};

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));
const updateMutation = vi.hoisted(() => vi.fn());
const inventoryDetailState = vi.hoisted(() => ({
    fg: {
        slug: "fg-a",
        code: "FG-A",
        name: "Finish Good A",
        gender: "UNISEX" as const,
        status: "ACTIVE" as const,
        size: 100,
        category: "EDP",
        unit: "PCS",
        description: null,
        is_others: false,
    },
    isLoading: false,
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => permissionState.permissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((permission) => permissionState.permissions.has(permission)),
        hasAll: (permissions: string[]) => permissions.every((permission) => permissionState.permissions.has(permission)),
    }),
}));
// The RM pasangan section has its own tests (paired-rm-section.test.tsx).
vi.mock("@/features/inventory/fg/components/form/paired-rm-section", () => ({ PairedRmSection: () => null }));
// The RM Pasangan block of Tambah Produk has its own tests (create-paired-rm.test.tsx).
vi.mock("@/features/inventory/fg/components/form/create-paired-rm-fields", () => ({ CreatePairedRmFields: () => null }));
vi.mock("@/features/inventory/fg/use.fg", () => ({
    useFormInventoryFG: () => ({
        create: { mutateAsync: vi.fn(), isPending: false },
        update: { mutateAsync: updateMutation, isPending: false },
    }),
    useInventoryFG: () => inventoryDetailState,
}));
vi.mock("@/features/master/size/use.size-picker", () => ({ useSizeSelector: () => ({ options: [] }) }));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: () => ({ options: [] }) }));
vi.mock("@/features/master/fg-category/use.fg-category-picker", () => ({ useFGCategorySelector: () => ({ options: [] }) }));
vi.mock("@/components/ui/form/createable.combobox", () => ({ EnhancedCreatableCombobox: () => null }));

import { CreateFGBody } from "@/features/inventory/fg/components/form/create";
import { EditFGBody } from "@/features/inventory/fg/components/form/edit";

const ALL_FORECAST_KEYS = [
    "inventory:fg:write",
    "inventory:fg-forecast:read",
    "inventory:fg-forecast:write",
    "forecast:read",
    "forecast:settings",
];
const REMOVED_LABELS = ["Z-VALUE", "LEAD TIME (HARI)", "DISTRIBUSI (%)", "SAFETY (%)"];

// S8 BR13, AC19: the old FG master has no Forecast Group and no forecast parameter field, whatever the keys are.
describe("Inventory FG form has no forecast field (BR13, AC19)", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set(ALL_FORECAST_KEYS);
        updateMutation.mockResolvedValue(inventoryDetailState.fg);
    });

    test("the create form shows no Forecast Grouping, no Parameter Perencanaan, and no parameter label", () => {
        render(<CreateFGBody />);
        expect(screen.queryByText("Forecast Grouping")).toBeNull();
        expect(screen.queryByText("Parameter Perencanaan")).toBeNull();
        for (const label of REMOVED_LABELS) expect(screen.queryByLabelText(label)).toBeNull();
    });

    test("the edit form shows no Forecast Grouping, no Parameter Perencanaan, and no parameter label", () => {
        render(<EditFGBody slug="fg-a" />);
        expect(screen.queryByText("Forecast Grouping")).toBeNull();
        expect(screen.queryByText("Parameter Perencanaan")).toBeNull();
        for (const label of REMOVED_LABELS) expect(screen.queryByLabelText(label)).toBeNull();
    });

    test("the edit save sends no forecast field", async () => {
        render(<EditFGBody slug="fg-a" />);
        fireEvent.click(screen.getByRole("button", { name: "Update Produk" }));
        await waitFor(() => expect(updateMutation).toHaveBeenCalledTimes(1));
        const body = updateMutation.mock.calls[0]?.[0].body;
        for (const field of ["z_value", "lead_time", "distribution_percentage", "safety_percentage", "forecast_group", "forecast_group_change"]) {
            expect(body).not.toHaveProperty(field);
        }
    });
});
