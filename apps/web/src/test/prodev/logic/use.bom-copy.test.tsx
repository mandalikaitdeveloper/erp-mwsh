/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { useForm } from "react-hook-form";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/prodev/option.service", () => ({
    fgOptions: vi.fn(),
    referenceGroups: vi.fn(),
    referenceMembers: vi.fn(),
    referenceRecipe: vi.fn(),
    componentOptions: vi.fn(),
    adoptableGroups: vi.fn(),
}));

import * as optionService from "@/features/prodev/option.service";
import type { ProjectionFormValues } from "@/features/prodev/projection-form.schema";
import { useBomCopy } from "@/features/prodev/use.bom-copy";

const service = vi.mocked(optionService);
const REF_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const REF_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ITEM_1 = "11111111-1111-4111-8111-111111111111";
const ITEM_2 = "22222222-2222-4222-8222-222222222222";
const KA = "33333333-3333-4333-8333-333333333333";

type Member = ProjectionFormValues["members"][number];

const member = (overrides: Partial<Member>): Member => ({
    kind: "ADOPTED",
    sku_edited: false,
    reference_item_id: REF_A,
    reference_sku: "RA",
    reference_name: "Reference A",
    reference_size: null,
    role: null,
    item_id: ITEM_1,
    sku: "F1",
    name: "FG 1",
    included: true,
    is_extra: false,
    is_manual: false,
    bom: [],
    bom_copied_from: null,
    ...overrides,
});

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((r) => {
        resolve = r;
    });
    return { promise, resolve };
}

function setup(initial: Member = member({})) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    return renderHook(
        () => {
            const form = useForm<ProjectionFormValues>({ defaultValues: { members: [initial] } });
            return { form, copy: useBomCopy(form) };
        },
        { wrapper },
    );
}

const UNIT_OPTIONS = [
    { unit_id: 1, name: "KG", ratio: { n: "1", d: "1" } },
    { unit_id: 4, name: "PCS", ratio: { n: "1", d: "232" } },
];
const REFERENCE_BOM = {
    items: [
        {
            component_item_id: KA,
            component_sku: "KA",
            component_name: "Karton A",
            component_unit: "KG",
            component_type: "RM",
            quantity: 2,
            unit_id: 4,
            unit: "PCS",
            use_size_calc: true,
            valid: true,
            invalid_reason: null,
            unit_options: UNIT_OPTIONS,
        },
    ],
};
// The form line that the recipe line becomes: unit, unit list, and "Hitung per ukuran" stay (AC10).
const COPIED_LINES = [
    {
        component_item_id: KA,
        component_sku: "KA",
        component_name: "Karton A",
        component_unit: "KG",
        unit_options: UNIT_OPTIONS,
        quantity: 2,
        unit_id: 4,
        use_size_calc: true,
    },
];

afterEach(() => vi.clearAllMocks());

describe("useBomCopy", () => {
    it("copies the recipe of a new FG row, which has no item id yet, when the BOM step opens (AC10)", async () => {
        service.referenceRecipe.mockResolvedValueOnce(REFERENCE_BOM as never);
        const { result } = setup(member({ kind: "NEW_FG", item_id: "", sku: "PW110E-MAG", name: "" }));

        act(() => result.current.copy.copyMissing());

        await waitFor(() => expect(result.current.form.getValues("members.0.bom")).toEqual(COPIED_LINES));
        expect(service.referenceRecipe.mock.calls).toEqual([[REF_A]]);
    });

    it("writes the BOM when the row still has the same FG item and reference", async () => {
        const pending = deferred<typeof REFERENCE_BOM>();
        service.referenceRecipe.mockReturnValueOnce(pending.promise as never);
        const { result } = setup();

        let copying!: Promise<void>;
        act(() => {
            copying = result.current.copy.copyReference(0);
        });
        await act(async () => {
            pending.resolve(REFERENCE_BOM);
            await copying;
        });

        const row = result.current.form.getValues("members.0");
        expect(row.bom).toEqual(COPIED_LINES);
        expect(row.bom_copied_from).toBe("Reference A");
        expect(result.current.copy.copying.size).toBe(0);
    });

    it("drops the response when the row reference changed during the request", async () => {
        const pending = deferred<typeof REFERENCE_BOM>();
        service.referenceRecipe.mockReturnValueOnce(pending.promise as never);
        const { result } = setup();

        let copying!: Promise<void>;
        act(() => {
            copying = result.current.copy.copyReference(0);
        });
        act(() => {
            result.current.form.setValue("members.0.reference_item_id", REF_B);
            result.current.form.setValue("members.0.reference_name", "Reference B");
        });
        await act(async () => {
            pending.resolve(REFERENCE_BOM);
            await copying;
        });

        const row = result.current.form.getValues("members.0");
        expect(row.bom).toEqual([]);
        expect(row.bom_copied_from).toBeNull();
        expect(result.current.copy.copying.size).toBe(0);
        expect(result.current.copy.copyErrors).toEqual({});
    });

    it("drops the response when the row FG item changed during the request", async () => {
        const pending = deferred<typeof REFERENCE_BOM>();
        service.referenceRecipe.mockReturnValueOnce(pending.promise as never);
        const { result } = setup();

        let copying!: Promise<void>;
        act(() => {
            copying = result.current.copy.copyReference(0);
        });
        act(() => {
            result.current.form.setValue("members.0.item_id", ITEM_2);
        });
        await act(async () => {
            pending.resolve(REFERENCE_BOM);
            await copying;
        });

        const row = result.current.form.getValues("members.0");
        expect(row.bom).toEqual([]);
        expect(row.bom_copied_from).toBeNull();
        expect(result.current.copy.copying.size).toBe(0);
    });
});
