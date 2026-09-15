/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";

vi.mock("@/features/master/unit/unit.service", () => ({
    list: vi.fn(),
    detail: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    deleteUnit: vi.fn(),
    bulkDelete: vi.fn(),
}));

import * as unitService from "@/features/master/unit/unit.service";
import { useInventoryUnit, useFormInventoryUnit, useActionInventoryUnit } from "@/features/master/unit/use.unit";

const listMock = vi.mocked(unitService.list);
const createMock = vi.mocked(unitService.create);
const updateMock = vi.mocked(unitService.update);
const deleteMock = vi.mocked(unitService.deleteUnit);
const bulkDeleteMock = vi.mocked(unitService.bulkDelete);

function makeWrapper() {
    const store = createStore();
    const qc = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    vi.spyOn(qc, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
    return { store, wrapper, qc };
}

afterEach(() => {
    vi.clearAllMocks();
});

describe("useInventoryUnit", () => {
    it("fetches list when params provided", async () => {
        const { wrapper } = makeWrapper();
        listMock.mockResolvedValueOnce({
            items: [{ id: 1, name: "Kilogram", slug: "kilogram" }],
            total: 1,
            page: 1,
            take: 25,
            query: { take: 25 },
        });

        const { result } = renderHook(() => useInventoryUnit({ take: 25 }), { wrapper });

        await waitFor(() => {
            expect(result.current.units?.items).toHaveLength(1);
        });
        expect(listMock).toHaveBeenCalledWith({ take: 25 });
    });
});

describe("useFormInventoryUnit", () => {
    it("create invalidates query with type all", async () => {
        const { wrapper, qc } = makeWrapper();
        createMock.mockResolvedValueOnce({ id: 1, name: "Kilogram", slug: "kilogram" });

        const { result } = renderHook(() => useFormInventoryUnit(), { wrapper });

        result.current.create.mutate({ name: "Kilogram" });

        await waitFor(() => {
            expect(result.current.create.isSuccess).toBe(true);
        });

        expect(createMock).toHaveBeenCalledWith({ name: "Kilogram" });
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["inventory.unit"], type: "all" });
    });

    it("update invalidates query with type all", async () => {
        const { wrapper, qc } = makeWrapper();
        updateMock.mockResolvedValueOnce({ id: 1, name: "Gram", slug: "gram" });

        const { result } = renderHook(() => useFormInventoryUnit(), { wrapper });

        result.current.update.mutate({ id: 1, body: { name: "Gram" } });

        await waitFor(() => {
            expect(result.current.update.isSuccess).toBe(true);
        });

        expect(updateMock).toHaveBeenCalledWith(1, { name: "Gram" });
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["inventory.unit"], type: "all" });
    });
});

describe("useActionInventoryUnit", () => {
    it("delete invalidates query with type all", async () => {
        const { wrapper, qc } = makeWrapper();
        deleteMock.mockResolvedValueOnce({ deleted: 1 });

        const { result } = renderHook(() => useActionInventoryUnit(), { wrapper });

        result.current.deleteUnit.mutate(1);

        await waitFor(() => {
            expect(result.current.deleteUnit.isSuccess).toBe(true);
        });

        expect(deleteMock).toHaveBeenCalledWith(1);
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["inventory.unit"], type: "all" });
    });

    it("bulk deletes and invalidates all unit queries", async () => {
        const { wrapper, qc } = makeWrapper();
        bulkDeleteMock.mockResolvedValueOnce({ deleted: 2 });

        const { result } = renderHook(() => useActionInventoryUnit(), { wrapper });

        result.current.bulkDelete.mutate([1, 2]);

        await waitFor(() => {
            expect(result.current.bulkDelete.isSuccess).toBe(true);
        });

        expect(bulkDeleteMock).toHaveBeenCalledWith([1, 2]);
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["inventory.unit"], type: "all" });
    });
});
