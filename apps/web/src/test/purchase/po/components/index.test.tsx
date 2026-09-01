// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const listMock = vi.fn();
const patchSearchMock = vi.fn();
let routeSearch: Record<string, unknown> = {};
const heldPermissions = new Set<string>();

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
    return { Link: MockLink, useNavigate: () => vi.fn(), useSearch: () => routeSearch };
});
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({
    has: (permission: string) => heldPermissions.has(permission),
    hasAny: (permissions: string[]) => permissions.some((permission) => heldPermissions.has(permission)),
}) }));
vi.mock("@/components/ui/usage/table.skeleton", () => ({ TableSkeleton: () => <div data-testid="table-skeleton" /> }));

import { apiFetch } from "@/lib/api";
import { PurchaseOrderListPage } from "@/features/purchase/po/components";

const apiFetchMock = vi.mocked(apiFetch);

const row = (slug: string, status: string) => ({
    slug,
    po_number: null,
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    category: "LOCAL",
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

function renderList(mode: "open" | "draft" = "open", category: "FRAGRANCE" | "IMPORT" | "LOCAL" = "LOCAL") {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={qc}>
            <PurchaseOrderListPage mode={mode} category={mode === "draft" ? category : undefined} onPatchSearch={patchSearchMock} />
        </QueryClientProvider>,
    );
}

describe("PurchaseOrderListPage", () => {
    beforeEach(() => listMock.mockReset());
    beforeEach(() => {
        apiFetchMock.mockReset();
        apiFetchMock.mockResolvedValue([]);
        patchSearchMock.mockReset();
        routeSearch = {};
        heldPermissions.clear();
        heldPermissions.add("purchase:po:local:read");
        heldPermissions.add("purchase:po:local:write");
    });

    test("renders the empty Open PO state when there are no rows", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        renderList();
        expect(await screen.findByText(/belum ada/i)).toBeDefined();
    });

    test("keeps page controls visible when the PO list is empty", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        renderList("draft");

        expect(await screen.findByText(/belum ada/i)).toBeDefined();
        expect(screen.getByRole("heading", { name: /purchase draft/i })).toBeDefined();
        expect(screen.getByPlaceholderText(/cari/i)).toBeDefined();
        expect(screen.getByRole("button", { name: /buat draft/i })).toBeDefined();
    });

    test("hides the Work Order candidate card and create button on the open PO page", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        renderList("open");

        expect(await screen.findByText(/belum ada/i)).toBeDefined();
        expect(screen.queryByText(/Kandidat RM Work Order/i)).toBeNull();
        expect(screen.queryByRole("button", { name: /buat po/i })).toBeNull();
    });

    test("embeds the matching Work Order candidate card on a category Draft page", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        renderList("draft", "LOCAL");

        expect(await screen.findByText(/Kandidat RM Work Order/i)).toBeDefined();
        expect(screen.queryByText(/^RM Perlu Diorder$/i)).toBeNull();
    });

    test("changing the month in the candidates card patches the shared po_month/po_year filter", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        renderList("draft", "LOCAL");
        await screen.findByText(/Kandidat RM Work Order/i);
        const now = new Date();

        const pickers = screen.getAllByRole("button", { name: /pilih bulan/i });
        fireEvent.click(pickers[0]);
        fireEvent.click(screen.getByRole("button", { name: /^agu$/i }));

        expect(patchSearchMock).toHaveBeenCalledWith({ po_month: 8, po_year: now.getFullYear(), page: 1 });
    });

    test("both month pickers show the same active period from the URL", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        routeSearch = { po_month: 8, po_year: 2026 };
        renderList("draft", "LOCAL");
        await screen.findByText(/Kandidat RM Work Order/i);

        expect(screen.getAllByRole("button", { name: /agustus 2026/i }).length).toBe(2);
    });

    test("draft page uses its own heading and empty state", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        renderList("draft");

        expect(await screen.findByRole("heading", { name: /purchase draft/i })).toBeDefined();
        expect(await screen.findByText(/belum ada draft/i)).toBeDefined();
        expect(screen.getByRole("button", { name: /buat draft/i })).toBeDefined();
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

    test("keeps loaded rows visible while a replacement list query fetches", async () => {
        listMock.mockResolvedValueOnce({
            items: [row("po-1", "ORDERED")], total: 1, page: 1, take: 25, query: {},
        });
        let resolveReplacement: ((value: { items: ReturnType<typeof row>[]; total: number; page: number; take: number; query: Record<string, never> }) => void) | undefined;
        listMock.mockImplementationOnce(() => new Promise((resolve) => { resolveReplacement = resolve; }));
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const view = render(
            <QueryClientProvider client={qc}>
                <PurchaseOrderListPage mode="open" onPatchSearch={patchSearchMock} />
            </QueryClientProvider>,
        );

        expect((await screen.findAllByText(/Supplier A/i)).length).toBeGreaterThan(0);
        routeSearch = { search: "katun" };
        view.rerender(
            <QueryClientProvider client={qc}>
                <PurchaseOrderListPage mode="open" onPatchSearch={patchSearchMock} />
            </QueryClientProvider>,
        );

        expect(screen.queryByTestId("table-skeleton")).toBeNull();
        expect(screen.getAllByText(/Supplier A/i).length).toBeGreaterThan(0);
        await act(async () => resolveReplacement?.({ items: [row("po-2", "ORDERED")], total: 1, page: 1, take: 25, query: {} }));
    });

    test("shows create only for the draft page's exact category write permission", async () => {
        listMock.mockResolvedValue({ items: [row("po-1", "DRAFT")], total: 1, page: 1, take: 25, query: {} });
        heldPermissions.clear();
        heldPermissions.add("purchase:po:import:write");
        const view = renderList("draft", "LOCAL");
        expect(await screen.findByRole("heading", { name: /purchase draft/i })).toBeDefined();
        expect(screen.queryByRole("button", { name: /buat draft/i })).toBeNull();

        heldPermissions.add("purchase:po:local:write");
        view.unmount();
        renderList("draft", "LOCAL");
        expect(await screen.findByRole("button", { name: /buat draft/i })).toBeDefined();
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
        routeSearch = { page: 2, take: 10, sort_by: "po_date", sort_order: "desc" };
        listMock.mockResolvedValue({ items: [row("po-1", "ORDERED")], total: 1, page: 2, take: 10, query: routeSearch });

        renderList();

        expect((await screen.findAllByText(/Supplier A/i)).length).toBeGreaterThan(0);
        expect(listMock).toHaveBeenCalledWith(expect.objectContaining({
            page: 2,
            take: 10,
        }));

        vi.useFakeTimers();
        try {
            fireEvent.change(screen.getByPlaceholderText(/cari/i), { target: { value: "katun" } });
            await act(async () => vi.advanceTimersByTime(500));
            expect(patchSearchMock).toHaveBeenCalledWith(expect.objectContaining({ page: 1, search: "katun" }));
        } finally {
            vi.useRealTimers();
        }
    });
});
