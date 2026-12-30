import { expect } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";

export function openActivity(title: string, index = 0) {
    const item = screen.getAllByText(title)[index]!.closest("li")!;
    const button = within(item).getByRole("button");
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    return item;
}

export function expectField(label: string, before: string, after: string) {
    const row = screen.getByRole("rowheader", { name: label }).closest("tr")!;
    expect(within(row).getAllByRole("cell").map((cell) => cell.textContent)).toEqual([before, after]);
}
