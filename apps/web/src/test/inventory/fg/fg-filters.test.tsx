/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FGFilters } from "@/features/inventory/fg/components/fg-filters";
import * as categories from "@/features/master/fg-category/fg-category.service";
import * as sizes from "@/features/master/size/size.service";

vi.mock("@/features/master/fg-category/fg-category.service", () => ({ list: vi.fn() }));
vi.mock("@/features/master/size/size.service", () => ({ list: vi.fn() }));

beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = vi.fn();
    vi.mocked(categories.list).mockResolvedValue({ items: [{ slug: "parfum", name: "Parfum" }], total: 1, page: 1, take: 500 });
    vi.mocked(sizes.list).mockResolvedValue({ items: [{ size: 50 }], total: 1, page: 1, take: 500 });
});
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.unstubAllGlobals(); });

function setup(props: Partial<Parameters<typeof FGFilters>[0]> = {}) {
    const onChange = vi.fn();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><FGFilters showStatus isTrashMode={false} onChange={onChange} {...props} /></QueryClientProvider>);
    return { onChange };
}

async function select(name: string, label: string) {
    await waitFor(() => expect(screen.getByRole("combobox", { name }).hasAttribute("disabled")).toBe(false));
    fireEvent.click(screen.getByRole("combobox", { name }));
    fireEvent.click(await screen.findByRole("option", { name: label }));
}

describe("FG inline filters", () => {
    it("applies each change immediately as a partial URL filter", async () => {
        const { onChange } = setup({ gender: "MEN" });
        await select("Status Produk", "New Launching");
        await select("Kategori Produk", "Parfum");
        await select("Ukuran", "50 ml");

        expect(onChange.mock.calls).toEqual([
            [{ status: "NEW_LAUNCHING" }],
            [{ category_slug: "parfum" }],
            [{ size: 50 }],
        ]);
        expect(categories.list).toHaveBeenCalledWith({ take: 500 });
        expect(sizes.list).toHaveBeenCalledWith({ take: 500 });
    });

    it("can filter discontinued products in the trash", async () => {
        const { onChange } = setup({ isTrashMode: true });
        await select("Status Produk", "Discontinue");
        expect(onChange).toHaveBeenCalledExactlyOnceWith({ status: "DISCONTINUE" });
    });

    it("omits the redundant status filter when the view fixes the status", () => {
        setup({ showStatus: false, status: "DISCONTINUE" });
        expect(screen.queryByRole("combobox", { name: "Status Produk" })).toBeNull();
    });

    it("clears individual filters without changing the other filters", async () => {
        const { onChange } = setup({ category_slug: "parfum", size: 50 });
        await select("Kategori Produk", "Hapus Filter...");
        await select("Ukuran", "Hapus Filter...");
        expect(onChange.mock.calls).toEqual([[{ category_slug: undefined }], [{ size: undefined }]]);
    });

    it("retries unavailable options and retains selected values outside the option lists", async () => {
        vi.mocked(categories.list).mockRejectedValueOnce(new Error("unavailable"));
        vi.mocked(sizes.list).mockRejectedValueOnce(new Error("unavailable"));
        setup({ category_slug: "outside-batch", size: 150 });

        expect(screen.getByRole("combobox", { name: "Ukuran" })).toHaveProperty("disabled", true);
        fireEvent.click(await screen.findByRole("button", { name: "Muat Ulang Kategori" }));
        fireEvent.click(await screen.findByRole("button", { name: "Muat Ulang Ukuran" }));
        await waitFor(() => expect(screen.queryByRole("button", { name: "Muat Ulang Ukuran" })).toBeNull());
        expect(categories.list).toHaveBeenCalledTimes(2);
        expect(sizes.list).toHaveBeenCalledTimes(2);
        expect(screen.getByRole("combobox", { name: "Kategori Produk" }).textContent).toContain("outside-batch");
        expect(screen.getByRole("combobox", { name: "Ukuran" }).textContent).toContain("150 ml");
    });
});
