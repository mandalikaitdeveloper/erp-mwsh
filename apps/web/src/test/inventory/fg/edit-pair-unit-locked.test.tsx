/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { ApiClientError } from "@/lib/api";

globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
};

// FG paired RM link P12, AC14: the FG edit form shows 422 PAIR_UNIT_LOCKED on the unit field.
const MESSAGE = "Unit tidak bisa diubah: produk ini punya pasangan FG/RM";
const state = vi.hoisted(() => ({
    fg: {
        slug: "fg-a", code: "FG-A", name: "Finish Good A", gender: "UNISEX" as const, status: "ACTIVE" as const, size: 100,
        category: "EDP", unit: "PCS", description: null, is_others: false, forecast_param: null, paired_rm: null,
    },
    isLoading: false,
    updateMutateAsync: vi.fn(),
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => false, hasAny: () => false, hasAll: (keys: string[]) => keys.every((key) => key === "inventory:fg:write") }),
}));
vi.mock("@/features/inventory/fg/use.fg", () => ({
    useFormInventoryFG: () => ({ create: { mutateAsync: vi.fn(), isPending: false }, update: { mutateAsync: state.updateMutateAsync, isPending: false } }),
    useInventoryFG: () => state,
}));
vi.mock("@/features/inventory/fg/components/form/paired-rm-section", () => ({ PairedRmSection: () => null }));
vi.mock("@/features/master/size/use.size-picker", () => ({ useSizeSelector: () => ({ options: [] }) }));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: () => ({ options: [] }) }));
vi.mock("@/features/master/fg-category/use.fg-category-picker", () => ({ useFGCategorySelector: () => ({ options: [] }) }));

import { EditFGBody } from "@/features/inventory/fg/components/form/edit";

describe("EditFGBody — pair unit lock", () => {
    test("shows 422 PAIR_UNIT_LOCKED as a field error", async () => {
        state.updateMutateAsync.mockRejectedValueOnce(new ApiClientError(422, MESSAGE, { code: "PAIR_UNIT_LOCKED" }));
        render(<EditFGBody slug="fg-a" />);

        fireEvent.click(screen.getByRole("button", { name: "Update Produk" }));

        expect(await screen.findByText(MESSAGE)).toBeTruthy();
    });
});
