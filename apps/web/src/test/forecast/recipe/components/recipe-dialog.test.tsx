/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const upsertMutate = vi.fn();
vi.mock("@/features/forecast/recipe/use.recipe", () => ({
    useRecipeDetail: () => ({ data: { fg_slug: "fg-a", description: null, items: [], item_count: 0 }, isLoading: false }),
    useFormRecipe: () => ({ upsert: { mutate: upsertMutate, isPending: false } }),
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

describe("RecipeDialog", () => {
    beforeEach(() => { hasWrite = true; });

    it("renders empty state with an 'add item' action when the FG has no recipe yet", () => {
        renderDialog();
        expect(screen.getByText(/Tambah Bahan Baku/i)).toBeDefined();
    });

    it("blocks submit with no items (schema validation)", () => {
        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /Simpan Resep/i }));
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
});
