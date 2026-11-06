/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fgOptionRowsToMembers, type ProjectionFormValues } from "@/features/prodev/projection-form.schema";

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= () => {};

const loaders = vi.hoisted(() => ({ loadBom: vi.fn() }));

vi.mock("@/features/prodev/use.option", () => ({
    useProdevRmOptions: () => ({ data: { items: [] }, isLoading: false }),
    useProdevReferenceBomLoader: () => loaders.loadBom,
}));

import { StepBom } from "@/features/prodev/components/projection-modal/step-bom";

const fg = (slug: string) => ({ fg_slug: slug, fg_code: null, fg_name: slug.toUpperCase(), suggested_role: "MAIN_BOTTLE" as const });

function Harness({ onCopy }: { onCopy: (index: number) => void }) {
    const form = useForm<ProjectionFormValues>({
        defaultValues: {
            group_name: "Aurora",
            reference_group_id: "g1",
            launch_month: 1,
            launch_year: 2027,
            horizon: 3,
            members: fgOptionRowsToMembers([
                {
                    reference_fg_slug: "ref-100",
                    reference_fg_code: "R100",
                    reference_fg_name: "SERENITY 100",
                    reference_role: "MAIN_BOTTLE",
                    fg: fg("aurora-100"),
                    is_extra: false,
                },
            ]),
        },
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
        render(<Harness onCopy={onCopy} />);

        expect(await screen.findByRole("tab", { name: "AURORA-100" })).toBeDefined();
        expect(loaders.loadBom).not.toHaveBeenCalled();
        expect(onCopy).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("button", { name: "Salin ulang dari referensi" }));

        expect(onCopy.mock.calls).toEqual([[0]]);
    });
});
