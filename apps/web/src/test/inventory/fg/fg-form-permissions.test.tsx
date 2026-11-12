/** @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
};

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));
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
        forecast_param: {
            z_value: 1.65,
            lead_time: 30,
            distribution_percentage: 50,
            safety_percentage: 20,
        },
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
        update: { mutateAsync: vi.fn(), isPending: false },
    }),
    useInventoryFG: () => inventoryDetailState,
}));
vi.mock("@/features/master/size/use.size-picker", () => ({ useSizeSelector: () => ({ options: [] }) }));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: () => ({ options: [] }) }));
vi.mock("@/features/master/fg-category/use.fg-category-picker", () => ({ useFGCategorySelector: () => ({ options: [] }) }));
vi.mock("@/components/ui/form/createable.combobox", () => ({ EnhancedCreatableCombobox: () => null }));

import { CreateFGBody } from "@/features/inventory/fg/components/form/create";
import { EditFGBody } from "@/features/inventory/fg/components/form/edit";

describe("Inventory FG forecast field authority", () => {
    beforeEach(() => {
        permissionState.permissions = new Set();
    });

    test("inventory:fg:write alone cannot edit forecast parameters", () => {
        permissionState.permissions = new Set(["inventory:fg:write"]);
        render(<CreateFGBody />);
        expect(screen.queryByLabelText("DISTRIBUSI (%)")).toBeNull();
        expect(screen.queryByLabelText("SAFETY (%)")).toBeNull();
    });

    test("legacy fg-forecast permission alone does not expose misleading controls", () => {
        permissionState.permissions = new Set(["inventory:fg-forecast:write"]);
        render(<CreateFGBody />);
        expect(screen.queryByLabelText("DISTRIBUSI (%)")).toBeNull();
        expect(screen.queryByLabelText("SAFETY (%)")).toBeNull();
    });

    test("master and forecast read/write expose parameter controls when editing", () => {
        permissionState.permissions = new Set(["inventory:fg:write", "inventory:fg-forecast:write", "inventory:fg-forecast:read"]);
        render(<EditFGBody slug="fg-a" />);
        expect(screen.getByLabelText("DISTRIBUSI (%)")).toBeTruthy();
        expect(screen.getByLabelText("SAFETY (%)")).toBeTruthy();
    });
});
