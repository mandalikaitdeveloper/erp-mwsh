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
import { useInventoryUnit } from "@/features/master/unit/use.unit";

const listMock = vi.mocked(unitService.list);

function makeWrapper() {
    const store = createStore();
    const qc = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
    return { store, wrapper };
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
