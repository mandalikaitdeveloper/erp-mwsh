/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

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

    it("keeps the page chrome visible when the BOM list is empty", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });

        renderList();

        expect(await screen.findAllByText(/tidak ada data ditemukan/i)).toBeDefined();
        expect(screen.getByRole("heading", { name: /resep \(bom\)/i })).toBeDefined();
        expect(screen.getAllByPlaceholderText(/cari kode\/nama fg, barcode\/nama rm/i)).toBeDefined();
    });
});
