/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { FormProvider, useForm, type UseFormReturn } from "react-hook-form";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ResponseProdevFgOptionRowDTO } from "@erp/shared/prodev/options.schema";
import { emptyProjectionFormValues, fgOptionRowsToMembers, type ProjectionFormValues } from "@/features/prodev/projection-form.schema";

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= () => {};

const MATERIAL_ID = "00000000-0000-4000-8000-000000000901";
// A material with several conversion units: the item unit first with 1/1 (BR37).
const MATERIAL = {
    item_id: MATERIAL_ID,
    sku: "BTL-100",
    name: "Botol 100",
    unit: "PCS",
    type: "RM" as const,
    unit_options: [
        { unit_id: 1, name: "PCS", ratio: { n: "1", d: "1" } },
        { unit_id: 4, name: "KTP", ratio: { n: "1", d: "12" } },
        { unit_id: 7, name: "DUS", ratio: { n: "1", d: "144" } },
    ],
};

const loaders = vi.hoisted(() => ({ loadBom: vi.fn(), materials: [] as unknown[] }));

vi.mock("@/features/prodev/use.option", () => ({
    useProdevComponentOptions: () => ({ data: { items: loaders.materials }, isLoading: false }),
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

function Harness({
    rows,
    onCopy,
    withLine,
    onForm,
}: {
    rows: ResponseProdevFgOptionRowDTO[];
    onCopy: (index: number) => void;
    withLine?: boolean;
    onForm?: (form: UseFormReturn<ProjectionFormValues>) => void;
}) {
    const members = fgOptionRowsToMembers(rows);
    if (withLine && members[0]) {
        members[0].bom = [
            {
                component_item_id: MATERIAL_ID,
                component_sku: MATERIAL.sku,
                component_name: MATERIAL.name,
                component_unit: MATERIAL.unit,
                unit_options: MATERIAL.unit_options,
                quantity: 2,
                unit_id: null,
                use_size_calc: false,
            },
        ];
    }
    const form = useForm<ProjectionFormValues>({
        defaultValues: { ...emptyProjectionFormValues(), group_name: "Magnetism", members },
    });
    onForm?.(form);
    return (
        <FormProvider {...form}>
            <StepBom copying={new Set()} copyErrors={{}} onCopy={onCopy} />
        </FormProvider>
    );
}

beforeEach(() => {
    vi.clearAllMocks();
    loaders.materials = [];
});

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

    // FU08: the unit select of a line lists every conversion unit of the material (F1, BR37).
    it("lists the conversion units of the material, starts in the item unit, and keeps a picked unit in the form state", async () => {
        let form!: UseFormReturn<ProjectionFormValues>;
        render(
            <Harness
                rows={[adopted("00000000-0000-4000-8000-000000000503", "AURORA-100")]}
                onCopy={vi.fn()}
                withLine
                onForm={(value) => {
                    form = value;
                }}
            />,
        );
        const select = await screen.findByRole("combobox", { name: "Satuan baris 1" });
        expect(select.textContent).toContain("PCS");

        fireEvent.click(select);
        expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(
            expect.arrayContaining(["PCS", "KTP", "DUS"]),
        );
        fireEvent.click(await screen.findByRole("option", { name: "DUS" }));

        expect(screen.getByRole("combobox", { name: "Satuan baris 1" }).textContent).toContain("DUS");
        expect(form.getValues("members.0.bom.0.unit_id")).toBe(7);
    });

    it("sends the item unit as a null unit id when the user picks the first unit again", async () => {
        let form!: UseFormReturn<ProjectionFormValues>;
        render(
            <Harness
                rows={[adopted("00000000-0000-4000-8000-000000000504", "AURORA-100")]}
                onCopy={vi.fn()}
                withLine
                onForm={(value) => {
                    form = value;
                }}
            />,
        );
        fireEvent.click(await screen.findByRole("combobox", { name: "Satuan baris 1" }));
        fireEvent.click(await screen.findByRole("option", { name: "KTP" }));
        expect(form.getValues("members.0.bom.0.unit_id")).toBe(4);

        fireEvent.click(screen.getByRole("combobox", { name: "Satuan baris 1" }));
        fireEvent.click(await screen.findByRole("option", { name: "PCS" }));

        expect(form.getValues("members.0.bom.0.unit_id")).toBeNull();
    });

    it("picking a material with several units fills its unit list and resets the unit to the item unit", async () => {
        loaders.materials = [MATERIAL];
        let form!: UseFormReturn<ProjectionFormValues>;
        render(
            <Harness
                rows={[adopted("00000000-0000-4000-8000-000000000505", "AURORA-100")]}
                onCopy={vi.fn()}
                onForm={(value) => {
                    form = value;
                }}
            />,
        );
        fireEvent.click(await screen.findByRole("button", { name: "Tambah material" }));
        fireEvent.click(screen.getByRole("combobox", { name: "Material baris 1" }));
        fireEvent.click(await screen.findByRole("option", { name: /BTL-100/ }));

        expect(form.getValues("members.0.bom.0.unit_options")).toEqual(MATERIAL.unit_options);
        expect(form.getValues("members.0.bom.0.unit_id")).toBeNull();
        fireEvent.click(await screen.findByRole("combobox", { name: "Satuan baris 1" }));
        fireEvent.click(await screen.findByRole("option", { name: "KTP" }));

        expect(form.getValues("members.0.bom.0.unit_id")).toBe(4);
    });

    it("shows a tab per member by SKU: a new FG item and an adopted FG item", async () => {
        render(<Harness rows={[newFg, adopted("00000000-0000-4000-8000-000000000502", "PU120E-MAG")]} onCopy={vi.fn()} />);

        expect(await screen.findByRole("tab", { name: "R2-MAG" })).toBeDefined();
        expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["R2-MAG", "PU120E-MAG"]);
    });
});
