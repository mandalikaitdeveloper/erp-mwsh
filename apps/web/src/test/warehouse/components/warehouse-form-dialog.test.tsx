/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { WarehouseFormDialog } from "@/features/warehouse/components/warehouse-form-dialog";

vi.mock("@/features/warehouse/use.warehouse", () => ({
    useWarehouseForm: () => ({
        create: { mutateAsync: vi.fn(), isPending: false },
        update: { mutateAsync: vi.fn(), isPending: false },
    }),
}));

describe("WarehouseFormDialog (F6)", () => {
    it("renders warehouse type options using shadcn buttons with aria-pressed", () => {
        render(
            <WarehouseFormDialog
                open={true}
                onOpenChange={vi.fn()}
            />,
        );

        // Find type buttons
        const rmButton = screen.getByRole("button", { name: /raw material/i });
        const fgButton = screen.getByRole("button", { name: /finished goods/i });

        expect(rmButton).toBeTruthy();
        expect(fgButton).toBeTruthy();

        // Must use shadcn Button (buttonVariants classes)
        expect(rmButton.className).toContain("inline-flex");
        expect(fgButton.className).toContain("inline-flex");

        // Default state: not pressed
        expect(rmButton.getAttribute("aria-pressed")).toBe("false");

        // Click to toggle
        act(() => {
            fireEvent.click(rmButton);
        });
        expect(rmButton.getAttribute("aria-pressed")).toBe("true");

        // Toggle again
        act(() => {
            fireEvent.click(rmButton);
        });
        expect(rmButton.getAttribute("aria-pressed")).toBe("false");

        // Form renders noValidate to allow Zod validation to handle inputs
        expect(rmButton.closest("form")?.noValidate).toBe(true);
    });
});

