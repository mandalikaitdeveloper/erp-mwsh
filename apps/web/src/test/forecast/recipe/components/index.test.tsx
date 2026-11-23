/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
Element.prototype.scrollIntoView = vi.fn();
vi.mock("@/features/master/fg-category/use.fg-category-picker", () => ({
    useFGCategorySelector: () => ({ options: [{ value: "edp", label: "EDP" }], isLoading: false, isError: false, refetch: vi.fn() }),
}));
vi.mock("@/features/master/size/use.size-picker", () => ({
    useSizeSelector: () => ({ options: [{ value: "100", label: "100 ml" }], isLoading: false, isError: false, refetch: vi.fn() }),
}));

const listMock = vi.fn();
const navigateMock = vi.fn();

vi.mock("@/features/forecast/recipe/recipe.service", () => ({
    list: (...args: unknown[]) => listMock(...args),
    detail: vi.fn(),
    exportReportCsv: vi.fn(),
    report: vi.fn(),
    upsert: vi.fn(),
    destroy: vi.fn(),
}));

vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return { ...actual, useNavigate: () => navigateMock, useSearch: () => ({}) };
});

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: () => true, hasAny: () => true, hasAll: () => true }),
}));

import { RecipeList } from "@/features/forecast/recipe/components";
import { RecipeFilterDialog } from "@/features/forecast/recipe/components/recipe-filter-dialog";

const row = {
    fg_slug: "fg-a",
    fg_code: "FG-A",
    fg_name: "Finish Good A",
    fg_unit: "PCS",
    description: null,
    items: [],
    item_count: 0,
    updated_by: null,
    updated_at: new Date("2026-08-01T00:00:00.000Z"),
};

function renderList() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={qc}>
            <RecipeList />
        </QueryClientProvider>,
    );
}

describe("RecipeList", () => {
    beforeEach(() => {
        listMock.mockReset();
        navigateMock.mockReset();
    });

    it("renders a canonical BOM page header and filter row", async () => {
        listMock.mockResolvedValue({ items: [row], total: 1, page: 1, take: 25, query: {} });

        renderList();

        expect(await screen.findByRole("heading", { name: /resep \(bom\)/i })).toBeDefined();
        expect(screen.getByText(/kelola formula bahan baku/i)).toBeDefined();
        expect(screen.getAllByPlaceholderText(/cari kode\/nama fg, barcode\/nama rm/i)).toBeDefined();
        expect(screen.getByRole("tab", { name: /sudah ada resep/i })).toBeDefined();
        expect(await screen.findAllByText(/Finish Good A/i)).toBeDefined();
        expect(screen.getByRole("button", { name: /kelola resep/i })).toBeDefined();
    });

    it("shows the Discontinue badge in the recipes tab only on the DISCONTINUE row", async () => {
        listMock.mockResolvedValue({
            items: [{ ...row, fg_slug: "fg-d", fg_name: "FG Mati", fg_status: "DISCONTINUE" }, { ...row, fg_slug: "fg-a", fg_status: "ACTIVE" }, { ...row, fg_slug: "fg-n", fg_name: "FG Polos" }],
            total: 3, page: 1, take: 25, query: {},
        });

        renderList();

        await screen.findAllByText("FG Mati");
        const badges = screen.getAllByText("Discontinue");
        expect(badges).toHaveLength(1);
        expect(badges[0]?.closest("tr")?.textContent).toContain("FG Mati");
    });

    it("keeps the page chrome visible when the BOM list is empty", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });

        renderList();

        expect(await screen.findAllByText(/tidak ada data ditemukan/i)).toBeDefined();
        expect(screen.getByRole("heading", { name: /resep \(bom\)/i })).toBeDefined();
        expect(screen.getAllByPlaceholderText(/cari kode\/nama fg, barcode\/nama rm/i)).toBeDefined();
    });
});

describe("RecipeFilterDialog Status FG", () => {
    const renderDialog = (onApply = vi.fn(), values = {}) => {
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(<QueryClientProvider client={qc}><RecipeFilterDialog title="Resep" values={values} onApply={onApply} onReset={vi.fn()} /></QueryClientProvider>);
        return onApply;
    };
    const openDialog = () => fireEvent.click(screen.getByRole("button", { name: /filter produk/i }));

    it("lists Pending, Aktif, Favorit, Discontinue and no New Launching", async () => {
        renderDialog();
        openDialog();
        const dialog = await screen.findByRole("dialog");
        const field = within(dialog).getByRole("combobox", { name: "Status FG" });
        expect(field.textContent).toContain("Semua status");
        fireEvent.click(field);
        const options = (await screen.findAllByRole("option")).map((option) => option.textContent);
        expect(options).toEqual(["Pending", "Aktif", "Favorit", "Discontinue"]);
    });

    it("sends the chosen status on Terapkan", async () => {
        const onApply = renderDialog();
        openDialog();
        const dialog = await screen.findByRole("dialog");
        fireEvent.click(within(dialog).getByRole("combobox", { name: "Status FG" }));
        fireEvent.click(await screen.findByRole("option", { name: "Discontinue" }));
        fireEvent.click(within(dialog).getByRole("button", { name: /terapkan/i }));
        expect(onApply).toHaveBeenCalledWith({ fg_status: "DISCONTINUE" });
    });

    it("counts the status filter on the trigger", () => {
        renderDialog(vi.fn(), { fg_status: "DISCONTINUE" });
        expect(screen.getByRole("button", { name: /filter produk/i }).textContent).toContain("1");
    });
});
