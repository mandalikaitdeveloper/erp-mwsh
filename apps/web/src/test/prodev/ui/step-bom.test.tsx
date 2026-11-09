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
    useProdevRmOptions: () => ({ data: { items: [] }, isLoading: false }),
    useProdevReferenceBomLoader: () => loaders.loadBom,
}));

import { StepBom } from "@/features/prodev/components/projection-modal/step-bom";

const adopted = (slug: string, code: string | null): ResponseProdevFgOptionRowDTO => ({
    kind: "ADOPTED",
    reference_fg_slug: "ref-100",
    reference_fg_code: "R100-HOL",
    reference_fg_name: "SERENITY 100",
    reference_role: "MAIN_BOTTLE",
    fg: { fg_slug: slug, fg_code: code, fg_name: slug.toUpperCase(), suggested_role: "MAIN_BOTTLE" },
    suggested_code: null,
    is_extra: false,
});

const newFg: ResponseProdevFgOptionRowDTO = {
    kind: "NEW_FG",
    reference_fg_slug: "ref-2",
    reference_fg_code: "R2-HOL",
    reference_fg_name: "SERENITY 2",
    reference_role: "VIAL",
    fg: null,
    suggested_code: "R2-MAG",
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
    it("loads no reference BOM when it mounts, and asks its owner to copy only when the user clicks", async () => {
        const onCopy = vi.fn();
        render(<Harness rows={[adopted("aurora-100", null)]} onCopy={onCopy} />);

        expect(await screen.findByRole("tab", { name: "AURORA-100" })).toBeDefined();
        expect(loaders.loadBom).not.toHaveBeenCalled();
        expect(onCopy).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("button", { name: "Salin ulang dari referensi" }));

        expect(onCopy.mock.calls).toEqual([[0]]);
    });

    it("shows a tab per member: a new FG by its code and an adopted FG (AC32)", async () => {
        render(<Harness rows={[newFg, adopted("pu120e-mag", "PU120E-MAG")]} onCopy={vi.fn()} />);

        expect(await screen.findByRole("tab", { name: "R2-MAG" })).toBeDefined();
        expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["R2-MAG", "PU120E-MAG"]);
    });
});
