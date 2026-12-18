/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import * as itemCategoryService from "@/features/item/category/category.service";
import { RmCategoryFilter } from "@/features/forecast/rm/components/rm-category-filter";

// rm-category-filter AC4, AC6: the "Kategori RM" multi-select of the Forecast RM filter row.
// The API filters by item category slugs (S12b finding 5), so the options come from the item category lookup.
vi.mock("@/features/item/category/category.service");
// jsdom has no ResizeObserver or scrollIntoView; the command list uses both (same stub as global-settings-panel.test.tsx).
class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
Element.prototype.scrollIntoView = vi.fn();
const listMock = vi.mocked(itemCategoryService.list);
const category = (id: number, slug: string, name: string) => ({ id, slug, name });

function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>;
}

// Braces: a function returned from beforeEach runs as teardown, and mockReset returns the mock.
beforeEach(() => {
    listMock.mockReset();
});
afterEach(cleanup);

describe("RmCategoryFilter", () => {
    test("loads the item categories, sorts them by name, and toggles an item category slug", async () => {
        listMock.mockResolvedValue([category(1, "label", "Label"), category(2, "botol", "Botol")]);
        const onToggle = vi.fn();
        render(<RmCategoryFilter value={["label"]} onToggle={onToggle} onClear={vi.fn()} />, { wrapper });
        const trigger = await screen.findByRole("combobox", { name: "Filter kategori RM" });
        expect(listMock).toHaveBeenCalledWith({ take: 100, search: undefined });
        await vi.waitFor(() => expect(trigger.textContent).toContain("1 kategori"));
        fireEvent.click(trigger);
        const options = await screen.findAllByRole("option");
        expect(options.map((option) => option.textContent)).toEqual(["Botol", "Label"]);
        fireEvent.click(options[0]!);
        expect(onToggle).toHaveBeenCalledWith("botol");
        fireEvent.click(options[1]!);
        expect(onToggle).toHaveBeenLastCalledWith("label");
    });

    test("shows Semua kategori without a choice, and Hapus pilihan clears a choice", async () => {
        listMock.mockResolvedValue([category(1, "botol", "Botol")]);
        const onClear = vi.fn();
        const { rerender } = render(<RmCategoryFilter value={[]} onToggle={vi.fn()} onClear={onClear} />, { wrapper });
        const trigger = await screen.findByRole("combobox", { name: "Filter kategori RM" });
        await vi.waitFor(() => expect(trigger.textContent).toContain("Semua kategori"));
        rerender(<RmCategoryFilter value={["botol", "kemasan"]} onToggle={vi.fn()} onClear={onClear} />);
        fireEvent.click(screen.getByRole("combobox", { name: "Filter kategori RM" }));
        expect(screen.getByRole("combobox", { name: "Filter kategori RM" }).textContent).toContain("2 kategori");
        fireEvent.click(await screen.findByRole("button", { name: "Hapus pilihan" }));
        expect(onClear).toHaveBeenCalledTimes(1);
    });

    test("says Memuat kategori and is disabled while loading", () => {
        listMock.mockReturnValue(new Promise(() => undefined));
        render(<RmCategoryFilter value={[]} onToggle={vi.fn()} onClear={vi.fn()} />, { wrapper });
        const trigger = screen.getByRole("combobox", { name: "Filter kategori RM" });
        expect(trigger.textContent).toContain("Memuat kategori");
        expect(trigger).toHaveProperty("disabled", true);
    });

    test("a failed lookup says so in the popover", async () => {
        listMock.mockRejectedValue(new Error("network"));
        render(<RmCategoryFilter value={[]} onToggle={vi.fn()} onClear={vi.fn()} />, { wrapper });
        const trigger = screen.getByRole("combobox", { name: "Filter kategori RM" });
        await vi.waitFor(() => expect(trigger).toHaveProperty("disabled", false));
        fireEvent.click(trigger);
        expect(await screen.findByText("Kategori gagal dimuat")).toBeDefined();
    });

    test("notes that only the first 100 show when the lookup reaches its cap (AC6)", async () => {
        listMock.mockResolvedValue(Array.from({ length: 100 }, (_, index) => category(index + 1, `kategori-${index + 1}`, `Kategori ${index + 1}`)));
        render(<RmCategoryFilter value={[]} onToggle={vi.fn()} onClear={vi.fn()} />, { wrapper });
        const trigger = await screen.findByRole("combobox", { name: "Filter kategori RM" });
        await vi.waitFor(() => expect(trigger).toHaveProperty("disabled", false));
        fireEvent.click(trigger);
        expect(await screen.findByText("Hanya 100 kategori pertama yang tampil")).toBeDefined();
    });
});
