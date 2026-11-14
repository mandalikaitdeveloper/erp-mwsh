/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import * as rmCategoryService from "@/features/master/rm-category/rm-category.service";
import { RmCategoryFilter } from "@/features/forecast/rm/components/rm-category-filter";

// rm-category-filter AC4, AC6: the "Kategori RM" multi-select of the Forecast RM filter row.
vi.mock("@/features/master/rm-category/rm-category.service");
// jsdom has no ResizeObserver or scrollIntoView; the command list uses both (same stub as global-settings-panel.test.tsx).
class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
Element.prototype.scrollIntoView = vi.fn();
const listMock = vi.mocked(rmCategoryService.list);
const category = (slug: string, name: string) => ({ slug, name, created_at: new Date(), updated_at: new Date() });

function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>;
}

// Braces: a function returned from beforeEach runs as teardown, and mockReset returns the mock.
beforeEach(() => {
    listMock.mockReset();
});
afterEach(cleanup);

describe("RmCategoryFilter", () => {
    test("loads up to 500 categories, sorts them by name, and toggles a slug", async () => {
        listMock.mockResolvedValue({ items: [category("label", "Label"), category("botol", "Botol")], total: 2, page: 1, take: 500 });
        const onToggle = vi.fn();
        render(<RmCategoryFilter value={["label"]} onToggle={onToggle} onClear={vi.fn()} />, { wrapper });
        const trigger = await screen.findByRole("combobox", { name: "Filter kategori RM" });
        expect(listMock).toHaveBeenCalledWith({ take: 500 });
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
        listMock.mockResolvedValue({ items: [category("botol", "Botol")], total: 1, page: 1, take: 500 });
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

    test("notes that only the first 500 show when the master has more (AC6)", async () => {
        listMock.mockResolvedValue({ items: [category("botol", "Botol")], total: 501, page: 1, take: 500 });
        render(<RmCategoryFilter value={[]} onToggle={vi.fn()} onClear={vi.fn()} />, { wrapper });
        const trigger = await screen.findByRole("combobox", { name: "Filter kategori RM" });
        await vi.waitFor(() => expect(trigger).toHaveProperty("disabled", false));
        fireEvent.click(trigger);
        expect(await screen.findByText("Hanya 500 kategori pertama yang tampil")).toBeDefined();
    });
});
