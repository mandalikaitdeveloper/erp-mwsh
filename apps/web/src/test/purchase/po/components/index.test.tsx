// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderLineDTO } from "@erp/shared/purchase/po/po.schema";
import { PERMISSIONS } from "@/shared/permissions";

const feedMock = vi.fn();
const linesFeedMock = vi.fn();
const patchSearchMock = vi.fn();
let routeSearch: Record<string, unknown> = {};
const heldPermissions = new Set<string>();

vi.mock("@/features/purchase/po/po.service", () => ({
    list: vi.fn(),
    listLines: vi.fn(),
    prodevSources: vi.fn().mockResolvedValue({ items: [] }),
}));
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

let mockHasNextPage = false;
let mockIsFetchingNextPage = false;
let lineRows: ResponsePurchaseOrderLineDTO[] = [];
const fetchNextPageMock = vi.fn();

vi.mock("@/features/purchase/po/use.po", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/purchase/po/use.po")>();
    return {
        ...actual,
        usePurchaseOrderInfinite: (query: Parameters<typeof actual.usePurchaseOrderInfinite>[0]) => {
            feedMock(query);
            return {
                data: { pages: [{ items: [row("a", query?.status ?? "DRAFT")], total: 10, page: 1, take: 25 }] },
                isLoading: false,
                isError: false,
                hasNextPage: mockHasNextPage,
                isFetchingNextPage: mockIsFetchingNextPage,
                fetchNextPage: fetchNextPageMock,
                refetch: vi.fn(),
            };
        },
        usePurchaseOrderLinesInfinite: (query: unknown) => {
            linesFeedMock(query);
            return {
                data: { pages: [{ items: lineRows, total: lineRows.length, page: 1, take: 25 }] },
                isLoading: false,
                isError: false,
                hasNextPage: false,
                isFetchingNextPage: false,
                fetchNextPage: vi.fn(),
                refetch: vi.fn(),
            };
        },
    };
});

import { PurchaseOrderListPage } from "@/features/purchase/po/components";

const row = (slug: string, status: string) => ({
    slug, po_number: `PO-${slug}`, supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" }, category: "LOCAL" as const, source: "MANUAL" as const, status,
    currency: "IDR", version: 1, po_date: new Date("2026-08-11T00:00:00.000Z"), expected_delivery_date: null, total_amount: 1000, total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000,
    subtotal_amount: 1000, subtotal_amount_idr: 1000, payment_status: "UNPAID", created_at: new Date("2026-08-11T00:00:00.000Z"), updated_at: new Date("2026-08-11T00:00:00.000Z"),
    item_count: 1, ordered_qty: 10, net_received_qty: 0, cancelled_qty: 0, open_qty: 10,
});

function renderList(search: Record<string, unknown> = { category: "LOCAL", status: "DRAFT" }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={qc}>
            <PurchaseOrderListPage search={search as never} onPatchSearch={patchSearchMock} />
        </QueryClientProvider>,
    );
}

function getListResults() {
    const results = screen.getByRole("table").closest<HTMLElement>('[data-slot="card-content"]');
    if (!results) throw new Error("Expected the PO table inside the results card");
    return within(results);
}

describe("PurchaseOrderListPage", () => {
    beforeEach(() => {
        feedMock.mockReset();
        linesFeedMock.mockReset();
        patchSearchMock.mockReset();
        fetchNextPageMock.mockReset();
        mockHasNextPage = false;
        mockIsFetchingNextPage = false;
        lineRows = [];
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

    test("AC1: category tabs only show categories the user can read", async () => {
        // User has only local read
        renderList({ category: "LOCAL", status: "DRAFT" });
        expect(screen.getByRole("tab", { name: "Lokal" })).toBeDefined();
        expect(screen.queryByRole("tab", { name: "Fragrance" })).toBeNull();
        expect(screen.queryByRole("tab", { name: "Impor" })).toBeNull();

        // Now grant fragrance read as well
        cleanup();
        heldPermissions.add("purchase:po:fragrance:read");
        renderList({ category: "LOCAL", status: "DRAFT" });
        expect(screen.getByRole("tab", { name: "Fragrance" })).toBeDefined();
        expect(screen.getByRole("tab", { name: "Lokal" })).toBeDefined();
        expect(screen.queryByRole("tab", { name: "Impor" })).toBeNull();
    });

    test("AC3: tab Draf renders WO card and hides view mode toggle", async () => {
        renderList({ category: "LOCAL", status: "DRAFT" });
        expect(screen.getByText(/kebutuhan dari wo/i)).toBeDefined();
        // View mode toggle should not be present
        expect(screen.queryByRole("button", { name: /per po/i })).toBeNull();
        expect(screen.queryByRole("button", { name: /per item/i })).toBeNull();
    });

    test("the create action requires both category write and lookup permissions", () => {
        renderList();
        expect(screen.queryByRole("button", { name: "Buat PO" })).toBeNull();

        cleanup();
        heldPermissions.add(PERMISSIONS.master.chargeCategoryRead);
        renderList();
        expect(screen.getByRole("button", { name: "Buat PO" })).toBeDefined();

        cleanup();
        heldPermissions.delete(PERMISSIONS.purchase.localWrite);
        renderList();
        expect(screen.queryByRole("button", { name: "Buat PO" })).toBeNull();
    });

    test("changing category patches only the selected category", () => {
        heldPermissions.add(PERMISSIONS.purchase.importRead);
        renderList({ category: "LOCAL", status: "ORDERED", page: 3, take: 50 });

        fireEvent.mouseDown(screen.getByRole("tab", { name: "Impor" }));

        expect(patchSearchMock.mock.calls).toEqual([[{ category: "IMPORT" }]]);
    });

    test("AC3: lifecycle tab renders view mode toggle and hides WO card", async () => {
        renderList({ category: "LOCAL", status: "ORDERED" });
        expect(screen.queryByText(/kebutuhan dari wo/i)).toBeNull();
        // View mode toggle should be present
        expect(screen.getByRole("button", { name: /per po/i })).toBeDefined();
    });

    test("Per PO shows loaded orders and Muat lagi without page controls", () => {
        mockHasNextPage = true;
        renderList({ category: "LOCAL", status: "ORDERED" });
        fireEvent.click(screen.getByRole("button", { name: "Per PO" }));

        const results = getListResults();
        expect(results.getByRole("cell", { name: "PO-a" })).toBeDefined();
        expect(results.getByRole("button", { name: "Muat lagi" })).toBeDefined();
        expect(results.queryByRole("combobox", { hidden: true })).toBeNull();
    });

    test("AC4 & FU04: renders virtual rows and visible 'Muat lagi' button with loading and hide behavior", async () => {
        mockHasNextPage = true;
        renderList({ category: "LOCAL", status: "DRAFT" });
        const loadMoreBtn = screen.getByRole("button", { name: /muat lagi/i });
        expect(loadMoreBtn).toBeDefined();
        fireEvent.click(loadMoreBtn);
        expect(fetchNextPageMock).toHaveBeenCalledTimes(1);

        // When hasNextPage is false, button is hidden
        cleanup();
        mockHasNextPage = false;
        const { queryByRole } = renderList({ category: "LOCAL", status: "DRAFT" });
        expect(queryByRole("button", { name: /muat lagi/i })).toBeNull();
    });

    test("FD04/FU06: infinite feed key and tab patches carry no page or take", () => {
        renderList({ category: "LOCAL", status: "DRAFT", page: 3, take: 50 });
        const draftQuery = feedMock.mock.calls.at(-1)?.[0] as Record<string, unknown>;
        expect(draftQuery).not.toHaveProperty("page");
        expect(draftQuery).not.toHaveProperty("take");

        cleanup();
        renderList({ category: "LOCAL", status: "ORDERED", page: 3, take: 50 });
        const documentQuery = feedMock.mock.calls.at(-1)?.[0] as Record<string, unknown>;
        expect(documentQuery).not.toHaveProperty("page");
        expect(documentQuery).not.toHaveProperty("take");

        fireEvent.mouseDown(screen.getByRole("tab", { name: "Diterima" }));
        expect(patchSearchMock).toHaveBeenCalledWith({ status: "RECEIVED" });
    });

    test("FD04: Per Item feed key carries no page or take", () => {
        renderList({ category: "LOCAL", status: "ORDERED", page: 3, take: 50 });
        fireEvent.click(screen.getByRole("button", { name: /per item/i }));
        const query = linesFeedMock.mock.calls.at(-1)?.[0] as Record<string, unknown>;
        expect(query).not.toHaveProperty("page");
        expect(query).not.toHaveProperty("take");
    });

    test("Per Item shows loaded materials and the feed count without page controls", () => {
        heldPermissions.add(PERMISSIONS.purchase.fragranceRead);
        lineRows = [{
            po: {
                slug: "po-a",
                po_number: "PO-A",
                category: "FRAGRANCE",
                status: "PARTIALLY_RECEIVED",
                currency: "IDR",
                po_date: new Date("2026-08-11T00:00:00.000Z"),
                supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
            },
            line: {
                slug: "line-a",
                rm: { slug: "bergamot", code: "RM-A", name: "Bergamot", uom: "KG", item_kind: "ROLE", fg_role: false },
                ordered_qty: 10, net_received_qty: 4, missing_qty: 0, cancelled_qty: 0, open_qty: 6,
                unit_price: 1000, unit_price_idr: 1000, line_total: 10000, line_total_idr: 10000,
                expected_delivery_date: null, estimated_arrival_date: null, notes: null,
            },
            continues_from_previous: false,
            continues_on_next: false,
        }];

        renderList({ category: "FRAGRANCE", status: "PARTIALLY_RECEIVED" });
        fireEvent.click(screen.getByRole("button", { name: "Per Item" }));

        const results = getListResults();
        expect(results.getByRole("cell", { name: /Bergamot/ })).toBeDefined();
        const feedCount = results.getByText(
            (_, element) => element?.textContent === "Menampilkan 1 dari 1",
            { selector: "p" },
        );
        expect(feedCount.getAttribute("aria-live")).toBe("polite");
        expect(results.queryByRole("combobox", { hidden: true })).toBeNull();
    });
});
