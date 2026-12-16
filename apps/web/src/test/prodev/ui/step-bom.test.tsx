/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ResponseProdevFgOptionRowDTO } from "@erp/shared/prodev/options.schema";
import { emptyProjectionFormValues, fgOptionRowsToMembers, type ProjectionFormValues } from "@/features/prodev/projection-form.schema";

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= () => {};

const loaders = vi.hoisted(() => ({ loadBom: vi.fn() }));

vi.mock("@/features/prodev/use.option", () => ({
    useProdevComponentOptions: () => ({ data: { items: [] }, isLoading: false }),
    useProdevReferenceRecipeLoader: () => loaders.loadBom,
}));

import { StepBom } from "@/features/prodev/components/projection-modal/step-bom";

const REF_100 = "00000000-0000-4000-8000-000000000100";
const REF_2 = "00000000-0000-4000-8000-000000000002";

const adopted = (id: string, sku: string): ResponseProdevFgOptionRowDTO => ({
    kind: "ADOPTED",
    reference_item_id: REF_100,
    reference_sku: "R100-HOL",
    reference_name: "SERENITY 100",
    reference_role: "MAIN_BOTTLE",
    fg: { item_id: id, sku, name: "MAGNETISM", suggested_role: "MAIN_BOTTLE" },
    suggested_sku: null,
    is_extra: false,
});

const newFg: ResponseProdevFgOptionRowDTO = {
    kind: "NEW_FG",
    reference_item_id: REF_2,
    reference_sku: "R2-HOL",
    reference_name: "SERENITY 2",
    reference_role: "VIAL",
    reference_size: 2,
    fg: null,
    suggested_sku: "R2-MAG",
    is_extra: false,
};

function Harness({ rows, onCopy }: { rows: ResponseProdevFgOptionRowDTO[]; onCopy: (index: number) => void }) {
    const form = useForm<ProjectionFormValues>({
        defaultValues: { ...emptyProjectionFormValues(), group_name: "Magnetism", members: fgOptionRowsToMembers(rows) },
    });
    return (
        <FormProvider {...form}>
            <StepBom copying={new Set()} copyErrors={{}} onCopy={onCopy} />
        </FormProvider>
    );
}

beforeEach(() => vi.clearAllMocks());

describe("projection modal, BOM step", () => {
    it("loads no reference recipe when it mounts, and asks its owner to copy only when the user clicks", async () => {
        const onCopy = vi.fn();
        render(<Harness rows={[adopted("00000000-0000-4000-8000-000000000501", "AURORA-100")]} onCopy={onCopy} />);

        expect(await screen.findByRole("tab", { name: "AURORA-100" })).toBeDefined();
        expect(loaders.loadBom).not.toHaveBeenCalled();
        expect(onCopy).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("button", { name: "Salin ulang dari referensi" }));

        expect(onCopy.mock.calls).toEqual([[0]]);
    });

    it("shows a tab per member by SKU: a new FG item and an adopted FG item", async () => {
        render(<Harness rows={[newFg, adopted("00000000-0000-4000-8000-000000000502", "PU120E-MAG")]} onCopy={vi.fn()} />);

        expect(await screen.findByRole("tab", { name: "R2-MAG" })).toBeDefined();
        expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["R2-MAG", "PU120E-MAG"]);
    });
});
