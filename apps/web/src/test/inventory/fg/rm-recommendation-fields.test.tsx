/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { FGBuilderFormValues } from "@/features/inventory/fg/builder/builder.schema";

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
        forecast_param: { z_value: 1.65, lead_time: 30, distribution_percentage: 0, safety_percentage: 0 },
        paired_rm: null as { slug: string; barcode: string | null; name: string; is_deleted: boolean } | null,
        count_fg_stock_in_rm_planning: undefined as boolean | undefined,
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
// The create RM Pasangan block is real here: the hint reads the choice it writes (A2). Its own tests: create-paired-rm.test.tsx.
vi.mock("@/features/inventory/rm/components/rm-picker", () => ({ RmPicker: () => null }));
vi.mock("@/features/inventory/fg/use.fg", () => ({
    useFormInventoryFG: () => ({
        create: { mutateAsync: vi.fn(), isPending: false },
        update: { mutateAsync: vi.fn(), isPending: false },
    }),
    useInventoryFG: () => inventoryDetailState,
    useFGPairedRmProposal: () => ({ data: undefined }),
}));
vi.mock("@/features/master/size/use.size-picker", () => ({ useSizeSelector: () => ({ options: [] }) }));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: () => ({ options: [] }) }));
vi.mock("@/features/master/fg-category/use.fg-category-picker", () => ({ useFGCategorySelector: () => ({ options: [] }) }));
vi.mock("@/components/ui/form/createable.combobox", () => ({ EnhancedCreatableCombobox: () => null }));

import { CreateFGBody } from "@/features/inventory/fg/components/form/create";
import { EditFGBody } from "@/features/inventory/fg/components/form/edit";
import { StepProduct } from "@/features/inventory/fg/builder/components/step-product";

const SECTION = "Rekomendasi RM";
const SWITCH = "Hitung stok FG di Rekomendasi RM";
const HINT = "Berlaku setelah FG punya RM pasangan.";

function renderBuilderStep(createPairedRM: boolean) {
    function Wrapper() {
        const form = useForm<FGBuilderFormValues>({
            defaultValues: { fg: { code: "FG_X", name: "X", size: 100, unit: "PCS" }, create_paired_rm: createPairedRM, has_recipe: false, recipe: null },
        });
        return <FormProvider {...form}><StepProduct /></FormProvider>;
    }
    render(<Wrapper />);
}

const switchState = () => screen.getByRole("switch", { name: SWITCH }).getAttribute("aria-checked");

// The keys that show the RM Pasangan block with all three choices (FG README PC1).
const PAIR = ["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write", "inventory:rm:read"];

function choosePair(label: string) {
    fireEvent.click(screen.getByRole("combobox", { name: "RM Pasangan" }));
    fireEvent.click(screen.getByRole("option", { name: label }));
}

describe("Rekomendasi RM section (paired FG stock setting)", () => {
    beforeEach(() => {
        Element.prototype.scrollIntoView = vi.fn();
        permissionState.permissions = new Set(["inventory:fg:write"]);
        inventoryDetailState.fg.paired_rm = null;
        inventoryDetailState.fg.count_fg_stock_in_rm_planning = undefined;
    });

    test("Create FG shows the section to inventory:fg:write alone, off, with the pair hint", () => {
        render(<CreateFGBody />);
        expect(screen.getByRole("heading", { name: SECTION })).toBeTruthy();
        expect(switchState()).toBe("false");
        expect(screen.getByText(HINT)).toBeTruthy();
        // The section does not need inventory:fg:forecast:write; "Parameter Perencanaan" does.
        expect(screen.queryByText("Parameter Perencanaan")).toBeNull();
    });

    test("Create FG hides the section without inventory:fg:write", () => {
        permissionState.permissions = new Set(["inventory:fg:read"]);
        render(<CreateFGBody />);
        expect(screen.queryByRole("heading", { name: SECTION })).toBeNull();
        expect(screen.queryByRole("switch", { name: SWITCH })).toBeNull();
    });

    test("Create FG shows the hint for Tanpa RM pasangan (ui.md item 3, AC22)", () => {
        permissionState.permissions = new Set(PAIR);
        render(<CreateFGBody />);
        expect(screen.getByRole("combobox", { name: "RM Pasangan" }).textContent).toContain("Tanpa RM pasangan");
        expect(screen.getByText(HINT)).toBeTruthy();
    });

    test.each(["Hubungkan RM yang ada", "Buat RM dari FG"])("Create FG hides the hint for %s and shows it again for Tanpa RM pasangan", (label) => {
        permissionState.permissions = new Set(PAIR);
        render(<CreateFGBody />);
        choosePair(label);
        expect(screen.getByRole("switch", { name: SWITCH })).toBeTruthy();
        expect(screen.queryByText(HINT)).toBeNull();
        choosePair("Tanpa RM pasangan");
        expect(screen.getByText(HINT)).toBeTruthy();
    });

    test("Create FG places the section after Parameter Perencanaan", () => {
        permissionState.permissions = new Set(["inventory:fg:write", "inventory:fg-forecast:write"]);
        render(<CreateFGBody />);
        const planning = screen.getByText("Parameter Perencanaan");
        const section = screen.getByRole("heading", { name: SECTION });
        expect(planning.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    test("Edit FG loads the stored value and shows the hint when the FG has no paired RM", () => {
        inventoryDetailState.fg.count_fg_stock_in_rm_planning = true;
        render(<EditFGBody slug="fg-a" />);
        expect(switchState()).toBe("true");
        expect(screen.getByText(HINT)).toBeTruthy();
    });

    test("Edit FG treats a missing stored value as off and hides the hint for a paired FG", () => {
        inventoryDetailState.fg.paired_rm = { slug: "rm-a", barcode: "FG-A", name: "Finish Good A", is_deleted: false };
        render(<EditFGBody slug="fg-a" />);
        expect(switchState()).toBe("false");
        expect(screen.queryByText(HINT)).toBeNull();
    });

    test("FG Builder product step shows the section to inventory:fg:write alone, off, with the hint", () => {
        renderBuilderStep(false);
        expect(screen.getByRole("heading", { name: SECTION })).toBeTruthy();
        expect(switchState()).toBe("false");
        expect(screen.getByText(HINT)).toBeTruthy();
    });

    test("FG Builder hides the hint when Buat RM pasangan is checked", () => {
        renderBuilderStep(true);
        expect(screen.getByRole("switch", { name: SWITCH })).toBeTruthy();
        expect(screen.queryByText(HINT)).toBeNull();
    });

    test("FG Builder hides the section without inventory:fg:write", () => {
        permissionState.permissions = new Set(["inventory:fg:read"]);
        renderBuilderStep(false);
        expect(screen.queryByRole("heading", { name: SECTION })).toBeNull();
    });
});
