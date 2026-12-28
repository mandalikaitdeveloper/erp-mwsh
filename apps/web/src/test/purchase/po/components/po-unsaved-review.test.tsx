// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { PoUnsavedReview } from "@/features/purchase/po/components/form/po-unsaved-review";

afterEach(cleanup);

// Moved from po-wizard-summary.test.tsx (N10): PoUnsavedReview stays in the one-page editor after a stale-version reload.
describe("PoUnsavedReview", () => {
    const differences = [{ label: "Catatan", mine: "Segera", saved: "-" }];

    test("names each change and offers keep and discard", () => {
        const onKeep = vi.fn();
        const onDiscard = vi.fn();
        render(<PoUnsavedReview differences={differences} onKeepMine={onKeep} onDiscard={onDiscard} />);
        const region = screen.getByRole("region", { name: "Perubahan Anda yang belum tersimpan" });
        expect(within(region).getByText("Catatan")).toBeDefined();
        expect(within(region).getByText("Anda: Segera")).toBeDefined();
        expect(within(region).getByText("Tersimpan: -")).toBeDefined();
        fireEvent.click(within(region).getByRole("button", { name: "Pakai perubahan saya" }));
        fireEvent.click(within(region).getByRole("button", { name: "Buang perubahan saya" }));
        expect(onKeep).toHaveBeenCalledTimes(1);
        expect(onDiscard).toHaveBeenCalledTimes(1);
    });

    test("is not an alert, so it never replaces the conflict notice", () => {
        render(<PoUnsavedReview differences={differences} onKeepMine={vi.fn()} onDiscard={vi.fn()} />);
        expect(screen.queryByRole("alert")).toBeNull();
    });

    test("shows nothing when nothing differs", () => {
        const { container } = render(<PoUnsavedReview differences={[]} onKeepMine={vi.fn()} onDiscard={vi.fn()} />);
        expect(container.textContent).toBe("");
    });
});
