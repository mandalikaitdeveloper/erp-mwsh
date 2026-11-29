// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ItemSupplierFilter } from "@/features/item/components/item-supplier-filter";

// The filter reads the readable supplier list; this test checks only the search box of its popover.
vi.mock("@/features/item/use-item-supplier-options", () => ({
  useItemSupplierOptions: () => [{ slug: "pt-kaca-jaya", name: "PT Kaca Jaya", currency: "IDR", country: "Indonesia" }],
}));

// jsdom has no ResizeObserver; the Radix popover reads it.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
});

afterEach(() => {
  cleanup();
});

describe("ItemSupplierFilter search box (FU05, DS-A02)", () => {
  it("names the search box of the open list by its label", () => {
    render(<ItemSupplierFilter value={undefined} onChange={vi.fn()} />);

    fireEvent.click(screen.getByRole("combobox", { name: "Supplier" }));

    expect(screen.getByRole("combobox", { name: "Cari Supplier" })).toBeTruthy();
  });
});
