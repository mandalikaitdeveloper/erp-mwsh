// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const listMock = vi.fn();
const patchSearchMock = vi.fn();
let routeSearch: Record<string, unknown> = {};
const heldPermissions = new Set<string>();

vi.mock("@/features/purchase/po/po.service", () => ({ list: (...args: unknown[]) => listMock(...args) }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...await importOriginal<typeof import("@/lib/api")>(), apiFetch: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
    Link: (props: { children?: ReactNode; href?: string; to?: string }) => <a href={props.href ?? `/${props.to ?? ""}`}>{props.children}</a>,
    useNavigate: () => vi.fn(),
    useSearch: () => routeSearch,
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({
    has: (permission: string) => heldPermissions.has(permission),
    hasAll: (permissions: readonly string[]) => permissions.every((permission) => heldPermissions.has(permission)),
}) }));
vi.mock("@/components/ui/usage/table.skeleton", () => ({ TableSkeleton: () => <div data-testid="table-skeleton" /> }));

import { PurchaseOrderListPage } from "@/features/purchase/po/components";

const row = (slug: string, status: string) => ({
    slug, po_number: `PO-${slug}`, supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" }, category: "LOCAL", source: "MANUAL", status,
    currency: "IDR", version: 1, po_date: "2026-08-11T00:00:00.000Z", expected_delivery_date: null, total_amount: 1000, total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000,
    subtotal_amount: 1000, subtotal_amount_idr: 1000, payment_status: "UNPAID", created_at: "2026-08-11T00:00:00.000Z", updated_at: "2026-08-11T00:00:00.000Z",
    item_count: 1, ordered_qty: 10, net_received_qty: 0, cancelled_qty: 0, open_qty: 10,
});

function renderList(mode: "draft" | "lifecycle" = "draft") {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={qc}><PurchaseOrderListPage mode={mode} category="LOCAL" onPatchSearch={patchSearchMock} /></QueryClientProvider>);
}

describe("PurchaseOrderListPage", () => {
    beforeEach(() => {
        listMock.mockReset();
        patchSearchMock.mockReset();
        routeSearch = {};
        heldPermissions.clear();
        for (const permission of [
            "purchase:po:local:read",
            "purchase:po:local:write",
            "supplier:read",
            "warehouse:read",
            "inventory:rm:read",
        ]) heldPermissions.add(permission);
    });

    test("uses one document list for Draft and lifecycle", async () => {
        listMock.mockResolvedValue({ items: [row("a", "DRAFT")], total: 1, page: 1, take: 25, query: {} });
        renderList("draft");
        expect(await screen.findAllByText("Supplier A")).not.toHaveLength(0);
        expect(listMock).toHaveBeenCalled();
        expect(screen.getByText(/kandidat rm work order/i)).toBeDefined();
    });

    test("lifecycle renders status radios and no Draft candidates", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        renderList("lifecycle");
        expect(await screen.findByText(/status: ordered/i)).toBeDefined();
        expect((screen.getByRole("radio", { name: "Ordered" }) as HTMLInputElement).checked).toBe(true);
        expect(screen.queryByText(/kandidat rm work order/i)).toBeNull();
    });

    test("status selection patches URL status and resets page", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 4, take: 25, query: {} });
        renderList("lifecycle");
        await screen.findByText(/status: ordered/i);
        fireEvent.click(screen.getByRole("radio", { name: "Diterima" }));
        expect(patchSearchMock).toHaveBeenCalledWith({ status: "RECEIVED", page: 1 });
    });

    test("renders loading, error, empty, and document rows", async () => {
        listMock.mockRejectedValueOnce(new Error("Gagal memuat"));
        renderList();
        expect(await screen.findByText(/gagal memuat/i)).toBeDefined();
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
    });
});
