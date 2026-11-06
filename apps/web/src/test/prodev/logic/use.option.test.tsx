/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/prodev/option.service", () => ({
    fgOptions: vi.fn(),
    referenceGroups: vi.fn(),
    referenceMembers: vi.fn(),
    referenceBom: vi.fn(),
    rmOptions: vi.fn(),
}));

import * as optionService from "@/features/prodev/option.service";
import {
    useProdevFgOptionRowsLoader,
    useProdevFgOptions,
    useProdevReferenceBomLoader,
    useProdevReferenceGroups,
    useProdevReferenceMembers,
    useProdevRmOptions,
} from "@/features/prodev/use.option";

const GROUP = "0b9e4a52-1f0c-4a6e-8b7e-2f5d3c1a9e10";
const PAGE = { items: [], total: 0, page: 1, take: 20 };
const service = vi.mocked(optionService);

function makeWrapper() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    return { qc, wrapper };
}

afterEach(() => vi.clearAllMocks());

describe("prodev option hooks", () => {
    it("loads reference groups with the search text, and no search param when it is empty", async () => {
        service.referenceGroups.mockResolvedValue({ ...PAGE, query: { page: 1, take: 20 } });
        const { wrapper } = makeWrapper();

        renderHook(() => useProdevReferenceGroups("sere"), { wrapper });
        renderHook(() => useProdevReferenceGroups(""), { wrapper });

        await waitFor(() => expect(service.referenceGroups).toHaveBeenCalledTimes(2));
        expect(service.referenceGroups.mock.calls).toEqual([
            [{ page: 1, take: 20, search: "sere" }],
            [{ page: 1, take: 20, search: undefined }],
        ]);
    });

    it("loads reference members only when a group is chosen", async () => {
        service.referenceMembers.mockResolvedValue({ ...PAGE, query: { page: 1, take: 100 } });
        const { wrapper } = makeWrapper();

        renderHook(() => useProdevReferenceMembers(undefined), { wrapper });
        renderHook(() => useProdevReferenceMembers(""), { wrapper });
        renderHook(() => useProdevReferenceMembers(GROUP), { wrapper });

        await waitFor(() => expect(service.referenceMembers).toHaveBeenCalledTimes(1));
        expect(service.referenceMembers.mock.calls).toEqual([[GROUP, { page: 1, take: 100 }]]);
    });

    it("loads the step-2 rows on demand with the trimmed group name and the reference group", async () => {
        service.fgOptions.mockResolvedValue({ ...PAGE, query: { page: 1, take: 100 }, rows: [] });
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useProdevFgOptionRowsLoader(), { wrapper });

        await expect(result.current({ groupName: " Aurora ", referenceGroupId: GROUP })).resolves.toEqual([]);

        expect(service.fgOptions.mock.calls).toEqual([
            [{ page: 1, take: 100, group_name: "Aurora", reference_group_id: GROUP }],
        ]);
    });

    it("reads the step-2 rows fresh on every call", async () => {
        service.fgOptions.mockResolvedValue({ ...PAGE, query: { page: 1, take: 100 }, rows: [] });
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useProdevFgOptionRowsLoader(), { wrapper });

        await result.current({ groupName: "Aurora", referenceGroupId: GROUP });
        await result.current({ groupName: "Aurora", referenceGroupId: GROUP });

        expect(service.fgOptions).toHaveBeenCalledTimes(2);
    });

    it("loads the NEW_LAUNCHING FG list with the search text", async () => {
        service.fgOptions.mockResolvedValue({ ...PAGE, query: { page: 1, take: 50 } });
        const { wrapper } = makeWrapper();

        renderHook(() => useProdevFgOptions("aur"), { wrapper });

        await waitFor(() => expect(service.fgOptions).toHaveBeenCalledTimes(1));
        expect(service.fgOptions.mock.calls).toEqual([[{ page: 1, take: 50, search: "aur" }]]);
    });

    it("loads RM options with the search text", async () => {
        service.rmOptions.mockResolvedValue({ ...PAGE, query: { page: 1, take: 50 } });
        const { wrapper } = makeWrapper();

        renderHook(() => useProdevRmOptions("gula"), { wrapper });

        await waitFor(() => expect(service.rmOptions).toHaveBeenCalledTimes(1));
        expect(service.rmOptions.mock.calls).toEqual([[{ page: 1, take: 50, search: "gula" }]]);
    });

    it("loads a reference BOM on demand and caches it by FG", async () => {
        const bom = { fg_slug: "ref-1", fg_code: null, fg_name: "R", items: [], item_count: 0 };
        service.referenceBom.mockResolvedValue(bom);
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useProdevReferenceBomLoader(), { wrapper });

        await expect(result.current("ref-1")).resolves.toEqual(bom);
        await expect(result.current("ref-1")).resolves.toEqual(bom);

        expect(service.referenceBom.mock.calls).toEqual([["ref-1"]]);
    });

    it("rejects with the service error when a reference BOM fails", async () => {
        service.referenceBom.mockRejectedValue(new Error("BOM referensi terlalu besar"));
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useProdevReferenceBomLoader(), { wrapper });

        await expect(result.current("ref-big")).rejects.toThrow("BOM referensi terlalu besar");
    });
});
