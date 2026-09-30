/** @vitest-environment jsdom */
import { useEffect } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { RecipeItemRow } from "@/features/forecast/recipe/components/recipe-item-row";
import type { RequestFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";

vi.mock("@/features/inventory/rm/components/rm-picker", () => ({
    RmPicker: ({ excludeSlugs, selectedLabel }: { excludeSlugs: string[]; selectedLabel?: string }) => (
        <div data-testid="rm-picker" data-exclude={excludeSlugs.join(",")} data-selected-label={selectedLabel ?? ""} />
    ),
}));

interface HarnessProps {
    excludeSlugs?: string[];
    rmLabel?: string;
    quantityError?: string;
}

function Harness({ excludeSlugs = [], rmLabel, quantityError }: HarnessProps) {
    const form = useForm<RequestFGRecipeDTO>({ defaultValues: { items: [{ rm_slug: "", quantity: 5 }] } });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { setError } = form;
    useEffect(() => {
        if (quantityError) setError("items.0.quantity", { type: "manual", message: quantityError });
    }, [quantityError, setError]);
    const quantity = form.watch("items.0.quantity");
    return (
        <QueryClientProvider client={qc}>
            <RecipeItemRow control={form.control} index={0} onRemove={vi.fn()} excludeSlugs={excludeSlugs} rmLabel={rmLabel} />
            <output data-testid="qty-value">{String(quantity)}</output>
        </QueryClientProvider>
    );
}

describe("RecipeItemRow", () => {
    it("passes excludeSlugs through to RmPicker", () => {
        render(<Harness excludeSlugs={["rm-b", "rm-c"]} />);
        expect(screen.getByTestId("rm-picker").getAttribute("data-exclude")).toBe("rm-b,rm-c");
    });

    it("passes rmLabel to RmPicker as selectedLabel", () => {
        render(<Harness rmLabel="BC-X — RM X" />);
        expect(screen.getByTestId("rm-picker").getAttribute("data-selected-label")).toBe("BC-X — RM X");
    });

    it("shows the quantity validation message from form state", async () => {
        render(<Harness quantityError="Kuantitas harus lebih dari 0" />);
        await waitFor(() => expect(screen.getByText("Kuantitas harus lebih dari 0")).toBeDefined());
    });

    it("clears an emptied quantity (no coercion to 0) and keeps the input empty", () => {
        render(<Harness />);
        const input = screen.getByLabelText("Kuantitas bahan baku");
        fireEvent.change(input, { target: { value: "" } });
        expect(screen.getByTestId("qty-value").textContent).toBe("null");
        expect((input as HTMLInputElement).value).toBe("");
        fireEvent.change(input, { target: { value: "2.5" } });
        expect(screen.getByTestId("qty-value").textContent).toBe("2.5");
    });
});
