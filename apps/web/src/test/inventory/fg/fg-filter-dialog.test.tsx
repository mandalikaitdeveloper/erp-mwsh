/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FGFilterDialog } from "@/features/inventory/fg/components/fg-filter-dialog";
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

function setup(props: Partial<Parameters<typeof FGFilterDialog>[0]> = {}) {
    const onApply = vi.fn();
    const onReset = vi.fn();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><FGFilterDialog activeCount={0} onApply={onApply} onReset={onReset} {...props} /></QueryClientProvider>);
    fireEvent.click(screen.getByRole("button", { name: /^Filter/ }));
    return { onApply, onReset, client };
}

async function select(name: string, label: string) {
    await waitFor(() => expect(screen.getByRole("combobox", { name }).hasAttribute("disabled")).toBe(false));
    fireEvent.click(screen.getByRole("combobox", { name }));
    fireEvent.click(await screen.findByRole("option", { name: label }));
}

describe("FG filter draft", () => {
    it.each(["DISCONTINUE", "NEW_LAUNCHING"])("selects and applies %s status", async (status) => {
        const { onApply } = setup();
        await select("Status", status);
        expect(onApply).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));
        expect(onApply).toHaveBeenCalledExactlyOnceWith({ status, gender: undefined, category_slug: undefined, size: undefined });
    });
    it("maps master slug/name and actual size into a single typed apply draft", async () => {
        const { onApply } = setup({ gender: "MEN", status: "ACTIVE" });
        await select("Kategori / tipe produk", "Parfum");
        await select("Ukuran", "50 ml");
        expect(onApply).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));
        expect(onApply).toHaveBeenCalledExactlyOnceWith({ gender: "MEN", status: "ACTIVE", category_slug: "parfum", size: 50 });
        expect(categories.list).toHaveBeenCalledWith({ take: 500 });
        expect(sizes.list).toHaveBeenCalledWith({ take: 500 });
    });
    it("cancel discards the draft and reopening restores URL values", async () => {
        const { onApply } = setup({ category_slug: "outside-batch", size: 150, activeCount: 2 });
        await select("Kategori / tipe produk", "Parfum");
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(onApply).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: /Filter/ }));
        expect(screen.getByRole("combobox", { name: "Kategori / tipe produk" }).textContent).toContain("outside-batch");
        expect(screen.getByRole("combobox", { name: "Ukuran" }).textContent).toContain("150 ml");
        fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));
        expect(onApply).toHaveBeenCalledExactlyOnceWith({ category_slug: "outside-batch", size: 150, gender: undefined, status: undefined });
    });
    it("clears category and size individually without applying until confirmed", async () => {
        const { onApply } = setup({ category_slug: "parfum", size: 50, activeCount: 2 });
        await waitFor(() => expect(screen.getByRole("combobox", { name: "Ukuran" }).hasAttribute("disabled")).toBe(false));
        for (const name of ["Kategori / tipe produk", "Ukuran"]) {
            fireEvent.click(screen.getByRole("combobox", { name }));
            fireEvent.click(await screen.findByRole("option", { name: "Hapus Filter..." }));
        }
        expect(onApply).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));
        expect(onApply).toHaveBeenCalledExactlyOnceWith({ category_slug: undefined, size: undefined, gender: undefined, status: undefined });
    });
    it("reset all invokes reset once without submitting the draft", () => {
        const { onApply, onReset } = setup({ category_slug: "parfum", size: 50, activeCount: 2 });
        fireEvent.click(screen.getByRole("button", { name: "Reset Semua" }));
        expect(onReset).toHaveBeenCalledTimes(1);
        expect(onApply).not.toHaveBeenCalled();
    });
    it("shows loading and retryable errors while retaining selected URL values", async () => {
        vi.mocked(categories.list).mockRejectedValueOnce(new Error("unavailable"));
        vi.mocked(sizes.list).mockRejectedValueOnce(new Error("unavailable"));
        setup({ category_slug: "outside-batch", size: 150, activeCount: 2 });
        expect(screen.getByText("Memuat kategori...")).toBeTruthy();
        expect(screen.getByText("Memuat ukuran...")).toBeTruthy();
        fireEvent.click(await screen.findByRole("button", { name: "Coba lagi kategori" }));
        fireEvent.click(await screen.findByRole("button", { name: "Coba lagi ukuran" }));
        await waitFor(() => expect(categories.list).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(sizes.list).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(screen.queryByText("Gagal memuat kategori.")).toBeNull());
        expect(screen.getByRole("combobox", { name: "Kategori / tipe produk" }).textContent).toContain("outside-batch");
        expect(screen.getByRole("combobox", { name: "Ukuran" }).textContent).toContain("150 ml");
    });
});
