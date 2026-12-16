/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { afterEach, describe, expect, it, vi } from "vitest";

// The real loader shares one in-flight request per item id. A fake loader gives each call its own promise.
const loaders = vi.hoisted(() => ({ load: vi.fn() }));

vi.mock("@/features/prodev/use.option", () => ({
    useProdevReferenceRecipeLoader: () => loaders.load,
}));

import type { ProjectionFormValues } from "@/features/prodev/projection-form.schema";
import { useBomCopy } from "@/features/prodev/use.bom-copy";

const REF_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ITEM_1 = "11111111-1111-4111-8111-111111111111";
const KA = "33333333-3333-4333-8333-333333333333";
const KB = "44444444-4444-4444-8444-444444444444";

const recipe = (itemId: string, sku: string) => ({
    items: [
        {
            component_item_id: itemId,
            component_sku: sku,
            component_name: `Karton ${sku}`,
            component_unit: "PCS",
            component_type: "RM",
            quantity: 1,
            unit_id: null,
            unit: "PCS",
            use_size_calc: false,
            valid: true,
            invalid_reason: null,
            unit_options: [],
        },
    ],
});

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((r) => {
        resolve = r;
    });
    return { promise, resolve };
}

function setup() {
    return renderHook(() => {
        const form = useForm<ProjectionFormValues>({
            defaultValues: {
                members: [
                    {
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
                    },
                ],
            },
        });
        return { form, copy: useBomCopy(form) };
    });
}

function startTwoCopies(result: ReturnType<typeof setup>["result"]) {
    const first = deferred<ReturnType<typeof recipe>>();
    const second = deferred<ReturnType<typeof recipe>>();
    loaders.load.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    let copyOne!: Promise<void>;
    let copyTwo!: Promise<void>;
    act(() => {
        copyOne = result.current.copy.copyReference(0);
    });
    act(() => {
        copyTwo = result.current.copy.copyReference(0);
    });
    return { first, second, copyOne, copyTwo };
}

afterEach(() => vi.clearAllMocks());

describe("useBomCopy, overlapping copies of one row (BR7)", () => {
    it("keeps the result of the second copy when it resolves first and the older copy resolves later", async () => {
        const { result } = setup();
        const { first, second, copyOne, copyTwo } = startTwoCopies(result);

        await act(async () => {
            second.resolve(recipe(KB, "KB"));
            await copyTwo;
        });
        expect(result.current.form.getValues("members.0.bom.0.component_sku")).toBe("KB");
        expect(result.current.copy.copying.size).toBe(0);

        await act(async () => {
            first.resolve(recipe(KA, "KA"));
            await copyOne;
        });
        expect(result.current.form.getValues("members.0.bom.0.component_sku")).toBe("KB");
        expect(result.current.copy.copying.size).toBe(0);
    });

    it("clears the loading mark only after the latest copy of the row ends", async () => {
        const { result } = setup();
        const { first, second, copyOne, copyTwo } = startTwoCopies(result);

        await act(async () => {
            first.resolve(recipe(KA, "KA"));
            await copyOne;
        });
        expect(result.current.copy.copying.size).toBe(1);
        expect(result.current.form.getValues("members.0.bom")).toEqual([]);

        await act(async () => {
            second.resolve(recipe(KB, "KB"));
            await copyTwo;
        });
        expect(result.current.copy.copying.size).toBe(0);
        expect(result.current.form.getValues("members.0.bom.0.component_sku")).toBe("KB");
    });
});
