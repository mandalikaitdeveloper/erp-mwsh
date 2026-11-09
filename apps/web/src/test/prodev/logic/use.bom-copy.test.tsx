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
    referenceBom: vi.fn(),
    rmOptions: vi.fn(),
    adoptableGroups: vi.fn(),
}));

import * as optionService from "@/features/prodev/option.service";
import type { ProjectionFormValues } from "@/features/prodev/projection-form.schema";
import { useBomCopy } from "@/features/prodev/use.bom-copy";

const service = vi.mocked(optionService);

type Member = ProjectionFormValues["members"][number];

const member = (overrides: Partial<Member>): Member => ({
    kind: "ADOPTED",
    code_edited: false,
    reference_fg_slug: "ref-a",
    reference_fg_code: "RA",
    reference_fg_name: "Reference A",
    role: null,
    fg_slug: "fg-1",
    fg_code: "F1",
    fg_name: "FG 1",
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

const REFERENCE_BOM = {
    items: [{ rm_slug: "rm-1", rm_name: "RM 1", quantity: 2, use_size_calc: false }],
};

afterEach(() => vi.clearAllMocks());

describe("useBomCopy", () => {
    it("copies the BOM of a new FG row, which has no slug yet, when the BOM step opens (AC32)", async () => {
        service.referenceBom.mockResolvedValueOnce(REFERENCE_BOM as never);
        const { result } = setup(member({ kind: "NEW_FG", fg_slug: "", fg_code: "PW110E-MAG", fg_name: "" }));

        act(() => result.current.copy.copyMissing());

        await waitFor(() => expect(result.current.form.getValues("members.0.bom")).toEqual(REFERENCE_BOM.items));
        expect(service.referenceBom.mock.calls).toEqual([["ref-a"]]);
    });

    it("writes the BOM when the row still has the same FG and reference", async () => {
        const pending = deferred<typeof REFERENCE_BOM>();
        service.referenceBom.mockReturnValueOnce(pending.promise as never);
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
        expect(row.bom).toEqual(REFERENCE_BOM.items);
        expect(row.bom_copied_from).toBe("Reference A");
        expect(result.current.copy.copying.size).toBe(0);
    });

    it("drops the response when the row reference changed during the request", async () => {
        const pending = deferred<typeof REFERENCE_BOM>();
        service.referenceBom.mockReturnValueOnce(pending.promise as never);
        const { result } = setup();

        let copying!: Promise<void>;
        act(() => {
            copying = result.current.copy.copyReference(0);
        });
        act(() => {
            result.current.form.setValue("members.0.reference_fg_slug", "ref-b");
            result.current.form.setValue("members.0.reference_fg_name", "Reference B");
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

    it("drops the response when the row FG changed during the request", async () => {
        const pending = deferred<typeof REFERENCE_BOM>();
        service.referenceBom.mockReturnValueOnce(pending.promise as never);
        const { result } = setup();

        let copying!: Promise<void>;
        act(() => {
            copying = result.current.copy.copyReference(0);
        });
        act(() => {
            result.current.form.setValue("members.0.fg_slug", "fg-2");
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
