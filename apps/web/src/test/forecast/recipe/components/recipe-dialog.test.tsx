/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const upsertMutate = vi.fn();
vi.mock("@/features/forecast/recipe/use.recipe", () => ({
    useRecipe: () => ({ recipe: { fg_slug: "fg-a", description: null, items: [], item_count: 0 }, isLoading: false }),
    useFormRecipe: () => ({ upsert: { mutate: upsertMutate, isPending: false } }),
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
    it("renders empty state with an 'add item' action when the FG has no recipe yet", () => {
        renderDialog();
        expect(screen.getByText(/Tambah Bahan Baku/i)).toBeDefined();
    });

    it("blocks submit with no items (schema validation)", () => {
        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /Simpan Resep/i }));
        expect(upsertMutate).not.toHaveBeenCalled();
    });
});
