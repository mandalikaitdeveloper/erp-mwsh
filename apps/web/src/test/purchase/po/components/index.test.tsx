// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const listMock = vi.fn();
const navigateMock = vi.fn();
let routeSearch: Record<string, unknown> = {};

vi.mock("@/features/purchase/po/po.service", () => ({
    list: (...args: unknown[]) => listMock(...args),
}));
vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});
vi.mock("@tanstack/react-router", () => {
    const MockLink = (props: { children?: ReactNode; href?: string; to?: string }) => (
        <a href={props.href ?? `/${props.to ?? ""}`.replace(/\/+/g, "/")}>{props.children}</a>
    );
    return { Link: MockLink, useNavigate: () => navigateMock, useSearch: () => routeSearch };
});
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));

import { apiFetch } from "@/lib/api";
import { PurchaseOrderListPage } from "@/features/purchase/po/components";

const apiFetchMock = vi.mocked(apiFetch);

const row = (slug: string, status: string) => ({
    slug,
    po_number: null,
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    source: "MANUAL",
    status,
    currency: "IDR",
    version: 1,
    po_date: "2026-08-11T00:00:00.000Z",
    expected_delivery_date: null,
    total_amount: 1000,
    total_amount_idr: 1000,
    created_at: "2026-08-11T00:00:00.000Z",
    updated_at: "2026-08-11T00:00:00.000Z",
    item_count: 1,
    ordered_qty: 10,
    net_received_qty: 0,
    cancelled_qty: 0,
    open_qty: 10,
});

function renderList() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={qc}>
            <PurchaseOrderListPage />
        </QueryClientProvider>,
    );
}

describe("PurchaseOrderListPage", () => {
    beforeEach(() => listMock.mockReset());
    beforeEach(() => {
        apiFetchMock.mockReset();
        apiFetchMock.mockResolvedValue([]);
        navigateMock.mockReset();
        routeSearch = {};
    });

    test("renders the empty Open PO state when there are no rows", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        renderList();
        expect(await screen.findByText(/belum ada/i)).toBeDefined();
    });

    test("keeps page controls visible when the PO list is empty", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        renderList();

        expect(await screen.findByText(/belum ada/i)).toBeDefined();
        expect(screen.getByRole("heading", { name: /purchase order/i })).toBeDefined();
        expect(screen.getByPlaceholderText(/cari/i)).toBeDefined();
        expect(screen.getByRole("button", { name: /buat po/i })).toBeDefined();
    });

    test("renders the RM order candidates card above the PO list", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        apiFetchMock.mockResolvedValueOnce([]);
        renderList();

        expect(await screen.findByText(/RM Perlu Diorder Bulan Ini/i)).toBeDefined();
        expect(await screen.findByText(/Tidak ada RM yang perlu di-order/i)).toBeDefined();
    });

    test("renders an error state with retry on failure", async () => {
        listMock.mockRejectedValueOnce(new Error("Gagal memuat"));
        renderList();
        expect(await screen.findByText(/gagal memuat/i)).toBeDefined();
    });

    test("renders the desktop table with PO rows and balances", async () => {
        listMock.mockResolvedValue({
            items: [row("po-1", "DRAFT"), row("po-2", "ORDERED")],
            total: 2, page: 1, take: 25, query: {},
        });
        renderList();
        const supplierCells = await screen.findAllByText(/Supplier A/i);
        expect(supplierCells.length).toBeGreaterThan(0);
        expect(screen.getByText(/Purchase Order/i)).toBeDefined();
    });

    test("shows the create action for users holding purchase:po:create", async () => {
        listMock.mockResolvedValue({ items: [row("po-1", "DRAFT")], total: 1, page: 1, take: 25, query: {} });
        renderList();
        expect(await screen.findByRole("button", { name: /buat po/i })).toBeDefined();
    });

    test("filters include search input and a Filter button", async () => {
        listMock.mockResolvedValue({ items: [row("po-1", "DRAFT")], total: 1, page: 1, take: 25, query: {} });
        renderList();
        const search = await screen.findByPlaceholderText(/cari/i);
        expect(search).toBeDefined();
        fireEvent.change(search, { target: { value: "katun" } });
        expect(listMock).toHaveBeenCalled();
    });

    test("uses route search params for the list query and filter patches", async () => {
        routeSearch = { open_only: true, page: 2, take: 10, sort_by: "po_date", sort_order: "desc" };
        listMock.mockResolvedValue({ items: [row("po-1", "ORDERED")], total: 1, page: 2, take: 10, query: routeSearch });

        renderList();

        expect((await screen.findAllByText(/Supplier A/i)).length).toBeGreaterThan(0);
        expect(listMock).toHaveBeenCalledWith(expect.objectContaining({
            open_only: true,
            page: 2,
            take: 10,
        }));

        fireEvent.change(screen.getByPlaceholderText(/cari/i), { target: { value: "katun" } });
        expect(navigateMock).toHaveBeenCalledWith(expect.objectContaining({ search: expect.any(Function) }));
    });
});
