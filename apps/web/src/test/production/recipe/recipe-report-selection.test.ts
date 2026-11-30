/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider, type QueryClient as QueryClientType } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { createElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { useRecipeReport } from "@/features/production/recipe/use.recipe-report";
import { errorAtom } from "@/shared/store";

// AC23 (BR15): a selection that changed answers 409 and the user selects again; an export over 50,000 rows answers 400.
const service = vi.hoisted(() => ({
    exportCsv: vi.fn(),
    report: vi.fn(),
}));

vi.mock("@/features/production/recipe/recipe.service", () => service);

const GOR_ID = "00000000-0000-4000-8000-000000000001";
const SECOND_ID = "00000000-0000-4000-8000-000000000002";

function wrapperWith(client: QueryClientType, store: ReturnType<typeof createStore>) {
    return function Wrapper({ children }: { children: ReactNode }) {
        return createElement(QueryClientProvider, { client }, createElement(JotaiProvider, { store }, children));
    };
}

function setup() {
    const store = createStore();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const hook = renderHook(() => useRecipeReport({ recipe_state: "with_recipe" }, "recipes"), { wrapper: wrapperWith(client, store) });
    return { store, ...hook };
}

afterEach(() => {
    vi.clearAllMocks();
});

describe("recipe report selection after a changed selection (AC23)", () => {
    it("keeps the selected rows and asks the user to select again when the server answers 409", async () => {
        const { store, result } = setup();
        service.exportCsv.mockRejectedValueOnce(new ApiClientError(409, "Pilihan berubah", { code: "CONFLICT" }));
        act(() => result.current.onRowSelectionChange({ [GOR_ID]: true, [SECOND_ID]: true }));

        await act(async () => {
            await result.current.exportCsv("SELECTED");
        });

        expect(store.get(errorAtom).message).toContain("Pilih ulang");
        expect(result.current.selectedIds).toEqual([GOR_ID, SECOND_ID]);
    });

    it("shows the 50,000 row limit when the server answers 400 to a selected export", async () => {
        const { store, result } = setup();
        service.exportCsv.mockRejectedValueOnce(new ApiClientError(400, "Terlalu banyak baris", { code: "VALIDATION_ERROR" }));
        act(() => result.current.onRowSelectionChange({ [GOR_ID]: true }));

        await act(async () => {
            await result.current.exportCsv("SELECTED");
        });

        expect(store.get(errorAtom).message).toContain("50.000 baris");
        expect(result.current.selectedIds).toEqual([GOR_ID]);
    });
});
