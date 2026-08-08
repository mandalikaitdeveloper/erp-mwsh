/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { RecipeItemRow } from "@/features/forecast/recipe/components/recipe-item-row";
import type { RequestFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";

vi.mock("@/features/inventory/rm/components/rm-picker", () => ({
    RmPicker: ({ excludeSlugs }: { excludeSlugs: string[] }) => (
        <div data-testid="rm-picker" data-exclude={excludeSlugs.join(",")} />
    ),
}));

function Harness({ excludeSlugs }: { excludeSlugs: string[] }) {
    const form = useForm<RequestFGRecipeDTO>({ defaultValues: { items: [{ rm_slug: "", quantity: 0 }] } });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return (
        <QueryClientProvider client={qc}>
            <RecipeItemRow control={form.control} index={0} onRemove={vi.fn()} excludeSlugs={excludeSlugs} />
        </QueryClientProvider>
    );
}

describe("RecipeItemRow", () => {
    it("passes excludeSlugs through to RmPicker", () => {
        render(<Harness excludeSlugs={["rm-b", "rm-c"]} />);
        expect(screen.getByTestId("rm-picker").getAttribute("data-exclude")).toBe("rm-b,rm-c");
    });
});
