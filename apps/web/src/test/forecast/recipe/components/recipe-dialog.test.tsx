/** @vitest-environment jsdom */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

beforeAll(() => {
    global.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
    };
});

type RecipeItem = {
    rm_slug: string;
    rm_name: string;
    rm_barcode: string | null;
    rm_unit: string | null;
    quantity: number;
    use_size_calc: boolean;
};
type DetailState = {
    data: { fg_slug: string; description: string | null; items: RecipeItem[]; item_count: number } | undefined;
    isFetching?: boolean;
    isLoading: boolean;
    isError: boolean;
};

const EMPTY_RECIPE: DetailState = {
    data: { fg_slug: "fg-a", description: null, items: [], item_count: 0 },
    isLoading: false,
    isError: false,
};
let detailState: DetailState = EMPTY_RECIPE;

const upsertMutate = vi.fn();
vi.mock("@/features/forecast/recipe/use.recipe", () => ({
    useRecipeDetail: () => detailState,
    useFormRecipe: () => ({ upsert: { mutate: upsertMutate, isPending: false } }),
}));

// RM list returns an empty page: any RM label must therefore come from the recipe detail.
vi.mock("@/features/inventory/rm/rm.queries", () => ({
    inventoryRmQueries: {
        list: (params: unknown) => ({
            queryKey: ["rm", params],
            queryFn: async () => ({ items: [], total: 0, page: 1, take: 50, query: params }),
        }),
    },
}));

let hasWrite = true;
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => hasWrite, hasAny: () => hasWrite, hasAll: () => hasWrite }),
}));

import { RecipeDialog } from "@/features/forecast/recipe/components/recipe-dialog";

function renderDialog() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={qc}>
            <RecipeDialog fgSlug="fg-a" fgName="FG A" open onOpenChange={vi.fn()} />
        </QueryClientProvider>,
    );
}

function buttonByName(name: RegExp): HTMLButtonElement {
    const el = screen.getByRole("button", { name });
    if (!(el instanceof HTMLButtonElement)) throw new Error("expected a <button>");
    return el;
}

describe("RecipeDialog", () => {
    beforeEach(() => {
        hasWrite = true;
        detailState = EMPTY_RECIPE;
        upsertMutate.mockClear();
    });

    it("renders empty state with an 'add item' action when the FG has no recipe yet", () => {
        renderDialog();
        expect(screen.getByText(/Tambah Bahan Baku/i)).toBeDefined();
    });

    it("blocks submit with no items (schema validation)", () => {
        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /Simpan Resep/i }));
        expect(upsertMutate).not.toHaveBeenCalled();
    });

    it("shows the items-level error when submitting with zero items", async () => {
        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /Simpan Resep/i }));
        await waitFor(() => expect(screen.getByText("Resep minimal punya 1 bahan baku")).toBeDefined());
        expect(upsertMutate).not.toHaveBeenCalled();
    });

    it("hides 'Tambah Bahan Baku' and 'Simpan Resep' for a read-only (no write perm) user", () => {
        hasWrite = false;
        renderDialog();
        expect(screen.queryByText(/Tambah Bahan Baku/i)).toBeNull();
        expect(screen.queryByRole("button", { name: /Simpan Resep/i })).toBeNull();
    });

    it("shows the description field and an empty-state message when there are no items", () => {
        renderDialog();
        expect(screen.getByText(/Keterangan/i)).toBeDefined();
        expect(screen.getByText(/Belum ada bahan baku/i)).toBeDefined();
    });

    it("while loading: shows a loading indicator, not the empty state, and disables actions", () => {
        detailState = { data: undefined, isLoading: true, isError: false };
        renderDialog();
        expect(screen.getByText("Memuat resep...")).toBeDefined();
        expect(screen.queryByText(/Belum ada bahan baku/i)).toBeNull();
        expect(buttonByName(/Simpan Resep/i).disabled).toBe(true);
        expect(buttonByName(/Tambah Bahan Baku/i).disabled).toBe(true);
    });

    it("on detail error: shows an error message and disables actions", () => {
        detailState = { data: undefined, isLoading: false, isError: true };
        renderDialog();
        expect(screen.getByText("Gagal memuat resep.")).toBeDefined();
        expect(screen.queryByText(/Belum ada bahan baku/i)).toBeNull();
        expect(buttonByName(/Simpan Resep/i).disabled).toBe(true);
        expect(buttonByName(/Tambah Bahan Baku/i).disabled).toBe(true);
    });


    it("blocks editing while cached detail is refreshing", () => {
        detailState = { ...EMPTY_RECIPE, isFetching: true };
        renderDialog();
        expect(buttonByName(/Simpan Resep/i).disabled).toBe(true);
        expect(buttonByName(/Tambah Bahan Baku/i).disabled).toBe(true);
        expect(screen.getByText("Memuat resep...")).toBeDefined();
    });

    it("blocks saving cached detail when the refresh fails", () => {
        detailState = { ...EMPTY_RECIPE, isError: true };
        renderDialog();
        expect(buttonByName(/Simpan Resep/i).disabled).toBe(true);
        expect(screen.getByText("Gagal memuat resep.")).toBeDefined();
    });

    it("labels an existing item from the recipe detail even when it is not in the RM page", async () => {
        detailState = {
            data: {
                fg_slug: "fg-a",
                description: null,
                items: [{ rm_slug: "rm-x", rm_name: "RM X", rm_barcode: "BC-X", rm_unit: "kg", quantity: 2, use_size_calc: false }],
                item_count: 1,
            },
            isLoading: false,
            isError: false,
        };
        renderDialog();
        await waitFor(() => expect(screen.getByText("BC-X — RM X")).toBeDefined());
        expect(screen.queryByText("rm-x")).toBeNull();
    });

    it("submits repeated RM rows in their original order", async () => {
        detailState = {
            data: {
                fg_slug: "fg-a",
                description: null,
                items: [
                    { rm_slug: "rm-x", rm_name: "RM X", rm_barcode: "BC-X", rm_unit: "kg", quantity: 1, use_size_calc: true },
                    { rm_slug: "rm-x", rm_name: "RM X", rm_barcode: "BC-X", rm_unit: "kg", quantity: 1, use_size_calc: false },
                    { rm_slug: "rm-x", rm_name: "RM X", rm_barcode: "BC-X", rm_unit: "kg", quantity: 5, use_size_calc: false },
                ],
                item_count: 3,
            },
            isLoading: false,
            isError: false,
        };
        renderDialog();

        fireEvent.click(screen.getByRole("button", { name: /Simpan Resep/i }));

        await waitFor(() => expect(upsertMutate).toHaveBeenCalledTimes(1));
        expect(upsertMutate).toHaveBeenCalledWith({
            fgSlug: "fg-a",
            body: {
                description: undefined,
                items: [
                    { rm_slug: "rm-x", quantity: 1, use_size_calc: true },
                    { rm_slug: "rm-x", quantity: 1, use_size_calc: false },
                    { rm_slug: "rm-x", quantity: 5, use_size_calc: false },
                ],
            },
        }, expect.anything());
    });
});
