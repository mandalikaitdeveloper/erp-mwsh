/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import { errorAtom, notificationAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";

const listMock = vi.fn();
const detailMock = vi.fn();
const createMock = vi.fn();
const updateMock = vi.fn();
const removeMock = vi.fn();
const previewMock = vi.fn();

vi.mock("@/features/forecast/settings/anchor-group.service", () => ({
    list: (...args: unknown[]) => listMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
    create: (...args: unknown[]) => createMock(...args),
    update: (...args: unknown[]) => updateMock(...args),
    remove: (...args: unknown[]) => removeMock(...args),
    deleteGroup: (...args: unknown[]) => removeMock(...args),
    delete: (...args: unknown[]) => removeMock(...args),
    preview: (...args: unknown[]) => previewMock(...args),
}));

import {
    useAnchorGroup,
    useAnchorGroups,
    useAnchorGroupPreview,
    useFormAnchorGroup,
    useActionAnchorGroup,
} from "@/features/forecast/settings/use.anchor-group";
import { ANCHOR_GROUP_KEY } from "@/features/forecast/settings/anchor-group.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";

function createTestWrapper() {
    const queryClient = new QueryClient({
        defaultOptions: {
            queries: { retry: false },
            mutations: { retry: false },
        },
    });
    const store = createStore();
    const wrapper = ({ children }: { children: ReactNode }) => (
        <JotaiProvider store={store}>
            <QueryClientProvider client={queryClient}>
                {children}
            </QueryClientProvider>
        </JotaiProvider>
    );
    return { wrapper, queryClient, store };
}

afterEach(() => {
    vi.clearAllMocks();
});

describe("useAnchorGroup (READ hook)", () => {
    it("fetches list when params are provided and id is not", async () => {
        const { wrapper } = createTestWrapper();
        const listData = { items: [{ id: 1, name: "Grup A" }], total: 1, page: 1, take: 20, query: {} };
        listMock.mockResolvedValueOnce(listData);

        const { result } = renderHook(() => useAnchorGroup({ page: 1, take: 20 }), { wrapper });

        await waitFor(() => expect(result.current.anchorGroups).toEqual(listData));
        expect(listMock).toHaveBeenCalledWith({ page: 1, take: 20 });
        expect(detailMock).not.toHaveBeenCalled();
    });

    it("fetches detail when valid id is provided and params are omitted", async () => {
        const { wrapper } = createTestWrapper();
        const detailData = { id: 7, name: "Grup Detail" };
        detailMock.mockResolvedValueOnce(detailData);

        const { result } = renderHook(() => useAnchorGroup(undefined, 7), { wrapper });

        await waitFor(() => expect(result.current.anchorGroup).toEqual(detailData));
        expect(detailMock).toHaveBeenCalledWith(7);
        expect(listMock).not.toHaveBeenCalled();
    });

    it("refetch calls only the active query", async () => {
        const { wrapper } = createTestWrapper();
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 20, query: {} });

        const { result } = renderHook(() => useAnchorGroup({ page: 1 }), { wrapper });
        await waitFor(() => expect(result.current.isLoading).toBe(false));

        await act(async () => {
            await result.current.refetch();
        });
        expect(listMock).toHaveBeenCalledTimes(2);
        expect(detailMock).not.toHaveBeenCalled();
    });
});

describe("useAnchorGroups and useAnchorGroupPreview", () => {
    it("useAnchorGroups fetches list data", async () => {
        const { wrapper } = createTestWrapper();
        const listData = { items: [{ id: 2, name: "Grup B" }], total: 1, page: 1, take: 20, query: {} };
        listMock.mockResolvedValueOnce(listData);

        const { result } = renderHook(() => useAnchorGroups({ page: 1 }), { wrapper });
        await waitFor(() => expect(result.current.data).toEqual(listData));
        expect(listMock).toHaveBeenCalledWith({ page: 1 });
    });

    it("useAnchorGroupPreview fetches preview for valid id and params", async () => {
        const { wrapper } = createTestWrapper();
        const previewData = { group_id: 3, group_name: "Grup Preview", month: 10, year: 2026, members: [] };
        previewMock.mockResolvedValueOnce(previewData);

        const { result } = renderHook(() => useAnchorGroupPreview(3, { month: 10, year: 2026 }), { wrapper });
        await waitFor(() => expect(result.current.data).toEqual(previewData));
        expect(previewMock).toHaveBeenCalledWith(3, { month: 10, year: 2026 });
    });
});

describe("useFormAnchorGroup (WRITE hook)", () => {
    it("create invalidates [ANCHOR_GROUP_KEY] and planning queries, and emits notification", async () => {
        const { wrapper, queryClient, store } = createTestWrapper();
        const planningKey = [...forecastRmKeys.all, "list", { page: 1 }];
        queryClient.setQueryData(planningKey, { items: [] });
        const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
        const createdGroup = { id: 10, name: "Created" };
        createMock.mockResolvedValueOnce(createdGroup);

        const { result } = renderHook(() => useFormAnchorGroup(), { wrapper });

        await act(async () => {
            await result.current.create.mutateAsync({
                name: "Created",
                anchor_rm_slug: "rm-1",
                anchor_unit_label: "lembar",
                units_per_pack: 10,
                reference_packs: 1,
                reference_stock_quantity: 100,
                members: [{ rm_slug: "rm-2", yield_per_anchor_unit: 1 }],
            });
        });

        expect(createMock).toHaveBeenCalled();
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: [ANCHOR_GROUP_KEY], type: "all" });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: forecastRmKeys.all, type: "all" });
        expect(queryClient.getQueryState(planningKey)?.isInvalidated).toBe(true);
        expect(store.get(notificationAtom)).toEqual({
            title: "Grup Anchor",
            message: "Grup anchor berhasil ditambahkan",
        });
    });

    it("update invalidates [ANCHOR_GROUP_KEY] and planning queries, and emits notification", async () => {
        const { wrapper, queryClient, store } = createTestWrapper();
        const planningKey = [...forecastRmKeys.all, "list", { page: 1 }];
        queryClient.setQueryData(planningKey, { items: [] });
        const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
        const updatedGroup = { id: 10, name: "Updated" };
        updateMock.mockResolvedValueOnce(updatedGroup);

        const { result } = renderHook(() => useFormAnchorGroup(), { wrapper });

        await act(async () => {
            await result.current.update.mutateAsync({
                id: 10,
                body: {
                    name: "Updated",
                    anchor_rm_slug: "rm-1",
                    anchor_unit_label: "lembar",
                    units_per_pack: 10,
                    reference_packs: 1,
                    reference_stock_quantity: 100,
                    members: [{ rm_slug: "rm-2", yield_per_anchor_unit: 1 }],
                },
            });
        });

        expect(updateMock).toHaveBeenCalledWith(10, {
            name: "Updated",
            anchor_rm_slug: "rm-1",
            anchor_unit_label: "lembar",
            units_per_pack: 10,
            reference_packs: 1,
            reference_stock_quantity: 100,
            members: [{ rm_slug: "rm-2", yield_per_anchor_unit: 1 }],
        });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: [ANCHOR_GROUP_KEY], type: "all" });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: forecastRmKeys.all, type: "all" });
        expect(queryClient.getQueryState(planningKey)?.isInvalidated).toBe(true);
        expect(store.get(notificationAtom)).toEqual({
            title: "Grup Anchor",
            message: "Grup anchor berhasil diperbarui",
        });
    });
});

describe("useActionAnchorGroup (ACTION hook)", () => {
    it("remove invalidates [ANCHOR_GROUP_KEY] and planning queries, and emits notification", async () => {
        const { wrapper, queryClient, store } = createTestWrapper();
        const planningKey = [...forecastRmKeys.all, "list", { page: 1 }];
        queryClient.setQueryData(planningKey, { items: [] });
        const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
        removeMock.mockResolvedValueOnce(undefined);

        const { result } = renderHook(() => useActionAnchorGroup(), { wrapper });

        await act(async () => {
            await result.current.remove.mutateAsync(15);
        });

        expect(removeMock).toHaveBeenCalledWith(15);
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: [ANCHOR_GROUP_KEY], type: "all" });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: forecastRmKeys.all, type: "all" });
        expect(queryClient.getQueryState(planningKey)?.isInvalidated).toBe(true);
        expect(store.get(notificationAtom)).toEqual({
            title: "Grup Anchor",
            message: "Grup anchor berhasil dihapus",
        });
    });

    it("remove error sets errorAtom", async () => {
        const { wrapper, store } = createTestWrapper();
        const error = new ApiClientError(409, "Tidak dapat menghapus grup");
        removeMock.mockRejectedValueOnce(error);

        const { result } = renderHook(() => useActionAnchorGroup(), { wrapper });

        await act(async () => {
            try {
                await result.current.remove.mutateAsync(15);
            } catch {
                // expected
            }
        });

        expect(store.get(errorAtom)).toEqual({
            message: "Tidak dapat menghapus grup",
        });
    });
});
