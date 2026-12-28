// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { BlockerStrip } from "@/components/ui/blocker-strip";

describe("BlockerStrip (shared, text props)", () => {
    test("renders nothing without an item", () => {
        const { container } = render(<BlockerStrip items={[]} />);
        expect(container.textContent).toBe("");
    });

    test("renders one Alert with one list item per cause: lines, details, owners, and action", () => {
        render(
            <BlockerStrip
                items={[
                    { key: "a", lines: ["Cause A", "Cause A2"], details: ["Row 1"], owners: "Owner A", action: "Do A" },
                    { key: "b", lines: ["Cause B"], owners: "Owner B dan Owner C", action: "Do B" },
                ]}
            />,
        );
        const alert = screen.getByRole("alert");
        const items = within(alert).getAllByRole("listitem");
        expect(items).toHaveLength(2);
        expect(items[0]!.textContent).toContain("Cause A");
        expect(items[0]!.textContent).toContain("Cause A2");
        expect(items[0]!.textContent).toContain("Row 1");
        expect(items[0]!.textContent).toContain("Pemilik: Owner A. Aksi: Do A.");
        expect(items[1]!.textContent).toContain("Pemilik: Owner B dan Owner C. Aksi: Do B.");
    });

    test("the cause lines come before the owner and action line (color is never the only signal)", () => {
        render(<BlockerStrip items={[{ key: "a", lines: ["Cause A"], owners: "Owner A", action: "Do A" }]} />);
        const text = screen.getByRole("alert").textContent ?? "";
        expect(text.indexOf("Cause A")).toBeLessThan(text.indexOf("Pemilik: Owner A"));
    });
});
