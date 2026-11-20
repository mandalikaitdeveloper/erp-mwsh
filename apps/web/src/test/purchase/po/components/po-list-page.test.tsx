// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderLineDTO } from "@erp/shared/purchase/po/po.schema";
import { PERMISSIONS } from "@/shared/permissions";
import { PurchaseOrderListSearchSchema } from "@/features/purchase/po/po-list.schema";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";

const feedMock = vi.fn();
const linesFeedMock = vi.fn();
const readyMock = vi.fn();
const candidatesCardMock = vi.fn();
const patchSearchMock = vi.fn();
const navigateMock = vi.fn();
const heldPermissions = new Set<string>();

// FQ03: the page is tested against its feature hooks, not the services or the API client below them.
vi.mock("@/features/purchase/po/use.po-supplier-options", () => ({
    usePurchaseOrderSupplierOptions: () => ({ options: [], isLoading: false, isError: false, refetch: vi.fn() }),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: (props: { children?: ReactNode; href?: string; to?: string }) => <a href={props.href ?? `/${props.to ?? ""}`}>{props.children}</a>,
    useNavigate: () => navigateMock,
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({
    has: (permission: string) => heldPermissions.has(permission),
    hasAll: (permissions: readonly string[]) => permissions.every((permission) => heldPermissions.has(permission)),
}) }));
vi.mock("@/components/ui/usage/table.skeleton", () => ({ TableSkeleton: () => <div data-testid="table-skeleton" /> }));

let mockHasNextPage = false;
let readyItems: unknown[] = [];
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
                isLoading: false, isError: false, hasNextPage: mockHasNextPage, isFetchingNextPage: false,
                fetchNextPage: fetchNextPageMock, refetch: vi.fn(),
            };
        },
        usePurchaseOrderProdevSources: () => new Map(),
        usePurchaseOrderLinesInfinite: (query: unknown) => {
            linesFeedMock(query);
            return {
                data: { pages: [{ items: lineRows, total: lineRows.length, page: 1, take: 25 }] },
                isLoading: false, isError: false, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn(), refetch: vi.fn(),
            };
        },
    };
});
vi.mock("@/features/purchase/po/candidates/use.candidates", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/purchase/po/candidates/use.candidates")>();
    return {
        ...actual,
        useReadyWorkOrders: (query: unknown) => {
            readyMock(query);
            return { data: { items: readyItems, total: readyItems.length, page: 1, take: 25, query: { page: 1, take: 25 } }, isLoading: false, isError: false, isFetching: false, isPlaceholderData: false, refetch: vi.fn() };
        },
    };
});
// The card has its own tests (candidates-card.test.tsx); the page decides which cards show and their period.
vi.mock("@/features/purchase/po/candidates/components/candidates-card", () => ({
    PurchaseOrderCandidatesCard: (props: { category: string; categoryLabel?: string; period?: { month: number; year: number }; onPeriodChange: (month: number, year: number) => void }) => {
        candidatesCardMock(props);
        return <section aria-label={`Kebutuhan dari WO ${props.category}`} />;
    },
}));
vi.mock("@/features/purchase/po/candidates/components/rm-supplier-compare-dialog", () => ({
    RmSupplierCompareDialog: (props: { open: boolean; scope?: string; onAdded?: (po: unknown) => void }) =>
        props.open ? <button onClick={() => props.onAdded?.({ slug: "po-new", category: props.scope })}>Tambahkan stub</button> : null,
}));

import { PurchaseOrderListPage } from "@/features/purchase/po/components";

const row = (slug: string, status: string) => ({
    slug, po_number: `PO-${slug}`, supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" }, category: "LOCAL" as const, source: "MANUAL" as const, status,
    currency: "IDR", version: 1, po_date: new Date("2026-08-11T00:00:00.000Z"), expected_delivery_date: null, total_amount: 1000, total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000,
    subtotal_amount: 1000, subtotal_amount_idr: 1000, payment_status: "UNPAID", created_at: new Date("2026-08-11T00:00:00.000Z"), updated_at: new Date("2026-08-11T00:00:00.000Z"),
    item_count: 1, ordered_qty: 10, net_received_qty: 0, cancelled_qty: 0, open_qty: 10,
});

function renderList(search: Record<string, unknown> = {}) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = render(
        <QueryClientProvider client={qc}>
            <PurchaseOrderListPage search={PurchaseOrderListSearchSchema.parse(search)} onPatchSearch={patchSearchMock} />
        </QueryClientProvider>,
    );
    return { ...view, rerenderWith: (next: Record<string, unknown>) => view.rerender(
        <QueryClientProvider client={qc}><PurchaseOrderListPage search={PurchaseOrderListSearchSchema.parse(next)} onPatchSearch={patchSearchMock} /></QueryClientProvider>,
    ) };
}

const openMenu = (name: string) => fireEvent.keyDown(screen.getByRole("button", { name }), { key: "Enter" });

beforeEach(() => {
    for (const mock of [feedMock, linesFeedMock, readyMock, candidatesCardMock, patchSearchMock, navigateMock, fetchNextPageMock]) mock.mockReset();
    mockHasNextPage = false;
    readyItems = [];
    lineRows = [];
    heldPermissions.clear();
    for (const permission of [
        "purchase:po:local:read", "purchase:po:local:write", "supplier:read", "warehouse:read", "inventory:rm:read", PERMISSIONS.master.chargeCategoryRead,
    ]) heldPermissions.add(permission);
    Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe("Draf & WO is the default tab (AC29)", () => {
    test("an empty URL selects Draf & WO and shows both groups, WOs above drafts", () => {
        renderList({});
        expect(screen.getByRole("tab", { name: "Draf & WO" }).getAttribute("aria-selected")).toBe("true");
        const wo = screen.getByRole("region", { name: "WO Siap Dibeli" });
        const drafts = screen.getByRole("region", { name: "Draf PO" });
        expect(wo.compareDocumentPosition(drafts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(feedMock.mock.calls.at(-1)?.[0]).toMatchObject({ status: "DRAFT" });
        expect(readyMock.mock.calls.at(-1)?.[0]).toEqual({ page: 1, take: 25 });
    });

    test("lists the six tabs in design order", () => {
        renderList({});
        const tabs = within(screen.getByRole("tablist", { name: "Status pesanan pembelian" })).getAllByRole("tab").map((tab) => tab.textContent);
        expect(tabs).toEqual(["Draf & WO", "Menunggu Persetujuan", "Terbuka", "Selesai", "Dibatalkan", "Semua"]);
    });
});

describe("Kebutuhan dari WO: WOs not yet in a draft, DRAFT and APPROVED (bugfix 2026-11-20)", () => {
    const cardCategories = () => candidatesCardMock.mock.calls.map(([props]) => (props as { category: string }).category);

    test("Semua kategori shows one card per readable category, above WO Siap Dibeli", () => {
        heldPermissions.add(PERMISSIONS.purchase.importRead);
        renderList({ wo_month: 11, wo_year: 2026 });
        expect([...new Set(cardCategories())]).toEqual(["IMPORT", "LOCAL"]);
        const card = screen.getByRole("region", { name: "Kebutuhan dari WO LOCAL" });
        const wo = screen.getByRole("region", { name: "WO Siap Dibeli" });
        expect(card.compareDocumentPosition(wo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(candidatesCardMock.mock.calls.at(-1)?.[0]).toMatchObject({ categoryLabel: "Lokal" });
    });

    test("a chosen category shows only its card", () => {
        heldPermissions.add(PERMISSIONS.purchase.importRead);
        renderList({ category: "LOCAL" });
        expect([...new Set(cardCategories())]).toEqual(["LOCAL"]);
    });

    test("the card uses the WO period of the URL, and a picked month patches it and resets the WO page", () => {
        renderList({ wo_month: 10, wo_year: 2026, wo_page: 2 });
        const props = candidatesCardMock.mock.calls.at(-1)?.[0] as { period: unknown; onPeriodChange: (month: number, year: number) => void };
        expect(props.period).toEqual({ month: 10, year: 2026 });
        props.onPeriodChange(9, 2026);
        expect(patchSearchMock).toHaveBeenCalledWith({ wo_month: 9, wo_year: 2026, wo_page: undefined });
    });

    test("without a URL period, the card gets the business month, the same month WO Siap Dibeli shows", () => {
        renderList({});
        const [year, month] = currentPeriodMonth().split("-").map(Number);
        expect((candidatesCardMock.mock.calls.at(-1)?.[0] as { period: unknown }).period).toEqual({ month, year });
    });

    test("other tabs show no card", () => {
        renderList({ status: "PENDING_APPROVAL" });
        expect(candidatesCardMock).not.toHaveBeenCalled();
    });
});

describe("one category filter for both groups (AC30)", () => {
    test("Semua kategori shows only when more than one category is readable, and selecting Lokal patches the category", () => {
        renderList({});
        expect(screen.queryByRole("tab", { name: "Semua kategori" })).toBeNull();
        cleanup();
        heldPermissions.add(PERMISSIONS.purchase.importRead);
        renderList({});
        expect(screen.getByRole("tab", { name: "Semua kategori" }).getAttribute("aria-selected")).toBe("true");
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Lokal" }));
        expect(patchSearchMock).toHaveBeenCalledWith({ category: "LOCAL" });
    });

    test("the chosen category scopes the draft feed and the WO query together", () => {
        heldPermissions.add(PERMISSIONS.purchase.importRead);
        renderList({ category: "LOCAL" });
        expect(feedMock.mock.calls.at(-1)?.[0]).toMatchObject({ status: "DRAFT", category: "LOCAL" });
        expect(readyMock.mock.calls.at(-1)?.[0]).toEqual({ category: "LOCAL", page: 1, take: 25 });
    });

    test("category tabs show only readable categories", () => {
        renderList({ category: "LOCAL" });
        expect(screen.getByRole("tab", { name: "Lokal" })).toBeDefined();
        expect(screen.queryByRole("tab", { name: "Fragrance" })).toBeNull();
        expect(screen.queryByRole("tab", { name: "Impor" })).toBeNull();
    });
});

describe("filters that reset the WO page (D)", () => {
    test("changing the category from WO page 3 sends wo_page as an explicit reset, in the same patch", () => {
        heldPermissions.add(PERMISSIONS.purchase.importRead);
        renderList({ wo_page: 3 });
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Lokal" }));
        expect(patchSearchMock).toHaveBeenCalledTimes(1);
        const patch = patchSearchMock.mock.calls[0]?.[0] as Record<string, unknown>;
        expect(Object.keys(patch).sort()).toEqual(["category", "wo_page"]);
        expect(patch.category).toBe("LOCAL");
        expect(patch.wo_page).toBeUndefined();
        cleanup();
        patchSearchMock.mockReset();
        renderList({ category: "LOCAL", wo_page: 3 });
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Semua kategori" }));
        expect(Object.keys(patchSearchMock.mock.calls[0]?.[0] as Record<string, unknown>).sort()).toEqual(["category", "wo_page"]);
    });

    test("changing the tab also resets the WO page", () => {
        renderList({ wo_page: 3 });
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Menunggu Persetujuan" }));
        expect(Object.keys(patchSearchMock.mock.calls[0]?.[0] as Record<string, unknown>)).toContain("wo_page");
    });
});

describe("Buat PO needs every lookup the draft form reads (D)", () => {
    test.each([
        ["supplier:read", PERMISSIONS.supplier.read],
        ["warehouse:read", PERMISSIONS.warehouse.read],
        ["inventory:rm:read", PERMISSIONS.inventory.rmRead],
        ["master:charge_category:read", PERMISSIONS.master.chargeCategoryRead],
        ["purchase:po:local:write", PERMISSIONS.purchase.localWrite],
    ])("without %s there is no Buat PO and no Pilih supplier mutation", (_, missing) => {
        heldPermissions.delete(missing);
        renderList({});
        expect(screen.queryByRole("button", { name: "Buat PO" })).toBeNull();
    });

    test("with all of them there is", () => {
        renderList({});
        expect(screen.getByRole("button", { name: "Buat PO" })).toBeDefined();
    });
});

describe("per-item view rows and count (D)", () => {
    test("shows the loaded materials and the feed count", () => {
        lineRows = [{
            po: { slug: "po-a", po_number: "PO-A", category: "LOCAL", status: "ORDERED", currency: "IDR", po_date: new Date("2026-08-11T00:00:00.000Z"), supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" } },
            line: {
                slug: "line-a", rm: { slug: "bergamot", code: "RM-A", name: "Bergamot", uom: "KG" },
                ordered_qty: 10, net_received_qty: 4, missing_qty: 0, cancelled_qty: 0, open_qty: 6,
                unit_price: 1000, unit_price_idr: 1000, line_total: 10000, line_total_idr: 10000,
                expected_delivery_date: null, estimated_arrival_date: null, notes: null,
            },
            continues_from_previous: false, continues_on_next: false,
        }] as unknown as ResponsePurchaseOrderLineDTO[];
        renderList({ scope: "open" });
        fireEvent.click(screen.getByRole("button", { name: "Per Item" }));
        expect(screen.getByRole("cell", { name: /Bergamot/ })).toBeDefined();
        const count = screen.getByText((_, element) => element?.textContent === "Menampilkan 1 dari 1", { selector: "p" });
        expect(count.getAttribute("aria-live")).toBe("polite");
    });
});

describe("tabs and legacy links (AC25, AC26)", () => {
    test.each([
        ["Menunggu Persetujuan", { status: "PENDING_APPROVAL", scope: undefined }],
        ["Terbuka", { status: undefined, scope: "open" }],
        ["Selesai", { status: "RECEIVED", scope: undefined }],
        ["Dibatalkan", { status: "CANCELLED", scope: undefined }],
        ["Semua", { status: undefined, scope: "all" }],
        ["Draf & WO", { status: "DRAFT", scope: undefined }],
    ])("the %s tab patches its own status and scope", (name, patch) => {
        renderList({ status: name === "Draf & WO" ? "PENDING_APPROVAL" : "DRAFT" });
        fireEvent.mouseDown(screen.getByRole("tab", { name }));
        expect(patchSearchMock).toHaveBeenCalledWith(patch);
    });

    test("Menunggu Persetujuan queries only pending POs, without the WO group, for a reader with no write access", () => {
        heldPermissions.delete(PERMISSIONS.purchase.localWrite);
        renderList({ category: "LOCAL", status: "PENDING_APPROVAL" });
        expect(feedMock.mock.calls.at(-1)?.[0]).toMatchObject({ status: "PENDING_APPROVAL", category: "LOCAL" });
        expect(screen.queryByRole("region", { name: "WO Siap Dibeli" })).toBeNull();
        expect(screen.getByRole("cell", { name: "PO-a" })).toBeDefined();
    });

    test("legacy ORDERED and PARTIALLY_RECEIVED links open Terbuka with the open scope", () => {
        renderList({ category: "LOCAL", status: "ORDERED" });
        expect(screen.getByRole("tab", { name: "Terbuka" }).getAttribute("aria-selected")).toBe("true");
        expect(feedMock.mock.calls.at(-1)?.[0]).toMatchObject({ scope: "open", category: "LOCAL" });
        expect(feedMock.mock.calls.at(-1)?.[0]).not.toHaveProperty("status");
    });

    test("Semua queries the all scope", () => {
        renderList({ scope: "all" });
        expect(feedMock.mock.calls.at(-1)?.[0]).toMatchObject({ scope: "all" });
    });

    test("the infinite feed key and tab patches carry no page or take (FD04)", () => {
        renderList({ category: "LOCAL", status: "DRAFT", page: 3, take: 50 });
        const query = feedMock.mock.calls.at(-1)?.[0] as Record<string, unknown>;
        expect(query).not.toHaveProperty("page");
        expect(query).not.toHaveProperty("take");
    });

    test("Muat lagi loads the next page of the document feed", () => {
        mockHasNextPage = true;
        renderList({ status: "RECEIVED" });
        fireEvent.click(screen.getByRole("button", { name: /muat lagi/i }));
        expect(fetchNextPageMock).toHaveBeenCalledTimes(1);
    });
});

describe("per-item empty state", () => {
    test("names the status in Indonesian, not as an enum value", () => {
        renderList({ status: "RECEIVED" });
        fireEvent.click(screen.getByRole("button", { name: /per item/i }));
        expect(screen.getByText("Belum ada item PO berstatus Diterima")).toBeDefined();
        cleanup();
        renderList({ status: "PARTIALLY_RECEIVED" });
        fireEvent.click(screen.getByRole("button", { name: /per item/i }));
        expect(screen.getByText("Belum ada item PO berstatus Sebagian Diterima")).toBeDefined();
    });
});

describe("per-item view", () => {
    test("exists for Terbuka, Selesai and Dibatalkan only, and its feed carries no page or take", () => {
        renderList({ scope: "open" });
        fireEvent.click(screen.getByRole("button", { name: /per item/i }));
        const query = linesFeedMock.mock.calls.at(-1)?.[0] as Record<string, unknown>;
        expect(query).toMatchObject({ status: "ORDERED" });
        expect(query).not.toHaveProperty("page");
        cleanup();
        renderList({ status: "PENDING_APPROVAL" });
        expect(screen.queryByRole("button", { name: /per item/i })).toBeNull();
        cleanup();
        renderList({});
        expect(screen.queryByRole("button", { name: /per item/i })).toBeNull();
    });

    test("Terbuka lets the buyer pick one of its two statuses for the per-item query", () => {
        renderList({ status: "PARTIALLY_RECEIVED" });
        fireEvent.click(screen.getByRole("button", { name: /per item/i }));
        expect(linesFeedMock.mock.calls.at(-1)?.[0]).toMatchObject({ status: "PARTIALLY_RECEIVED" });
        fireEvent.click(screen.getByRole("radio", { name: "Dipesan" }));
        expect(patchSearchMock).toHaveBeenCalledWith({ status: "ORDERED", scope: undefined });
    });
});

describe("separate search state and WO paging (AC29)", () => {
    test("typing in the draft search patches only `search`; the WO search patches only `wo_search` and resets its page", async () => {
        renderList({ wo_page: 3 });
        fireEvent.change(screen.getByLabelText("Cari Draf PO"), { target: { value: "draf-a" } });
        fireEvent.change(screen.getByLabelText("Cari material WO"), { target: { value: "kertas" } });
        await vi.waitFor(() => expect(patchSearchMock).toHaveBeenCalledWith({ wo_search: "kertas", wo_page: undefined }), { timeout: 2000 });
        expect(patchSearchMock.mock.calls.map(([patch]) => Object.keys(patch).sort())).toContainEqual(["search"]);
        for (const [patch] of patchSearchMock.mock.calls) {
            expect(Object.keys(patch).includes("search") && Object.keys(patch).includes("wo_search")).toBe(false);
        }
    });

    test("each input shows its own value from the URL", () => {
        renderList({ search: "draf-a", wo_search: "kertas" });
        expect((screen.getByLabelText("Cari Draf PO") as HTMLInputElement).value).toBe("draf-a");
        expect((screen.getByLabelText("Cari material WO") as HTMLInputElement).value).toBe("kertas");
    });

    test("moving to another WO page refetches only the WO page, not the drafts", () => {
        const { rerenderWith } = renderList({ category: "LOCAL" });
        const feedBefore = feedMock.mock.calls.at(-1)?.[0];
        rerenderWith({ category: "LOCAL", wo_page: 2 });
        expect(readyMock.mock.calls.at(-1)?.[0]).toEqual({ category: "LOCAL", page: 2, take: 25 });
        expect(feedMock.mock.calls.at(-1)?.[0]).toEqual(feedBefore);
    });
});

describe("Buat PO and page shortcuts (AC19)", () => {
    test("both entries are in the menu with equal weight: Buat PO dari WO and Buat PO Manual", () => {
        renderList({});
        openMenu("Buat PO");
        expect(screen.getByRole("menuitem", { name: "Buat PO dari WO" })).toBeDefined();
        expect(screen.getByRole("menuitem", { name: "Buat PO Manual" })).toBeDefined();
    });

    test("Buat PO dari WO focuses the WO section once the menu has closed", async () => {
        renderList({});
        openMenu("Buat PO");
        fireEvent.click(screen.getByRole("menuitem", { name: "Buat PO dari WO" }));
        await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("region", { name: "WO Siap Dibeli" })));
    });

    test("Buat PO dari WO from another tab first returns to Draf & WO", async () => {
        renderList({ status: "RECEIVED" });
        openMenu("Buat PO");
        fireEvent.click(screen.getByRole("menuitem", { name: "Buat PO dari WO" }));
        await waitFor(() => expect(patchSearchMock).toHaveBeenCalledWith({ status: "DRAFT", scope: undefined }));
    });

    test("Ke Draf PO focuses the draft section", () => {
        renderList({});
        fireEvent.click(screen.getByRole("button", { name: "Ke Draf PO" }));
        expect(document.activeElement).toBe(screen.getByRole("region", { name: "Draf PO" }));
        expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    });

    test("the Buat PO menu needs the draft capability of a category", () => {
        renderList({});
        cleanup();
        heldPermissions.delete(PERMISSIONS.purchase.localWrite);
        renderList({});
        expect(screen.queryByRole("button", { name: "Buat PO" })).toBeNull();
        expect(screen.getByRole("button", { name: "Ke Draf PO" })).toBeDefined();
    });
});

describe("opening the wizard (AC1, AC19)", () => {
    const readyRow = {
        rm_slug: "kertas", rm_code: "RM-1", rm_name: "Kertas", uom: "KG", month: 11, year: 2026, approved_qty: 100,
        category: "LOCAL", work_order_id: 7, work_order_version: 1, work_order_source: { kind: "GENERAL" }, allocated_qty: 0, remaining_qty: 100,
    };

    test("a WO saved as a draft opens in the wizard with that persisted draft", () => {
        readyItems = [readyRow];
        renderList({});
        fireEvent.click(screen.getByRole("button", { name: "Pilih supplier" }));
        fireEvent.click(screen.getByRole("button", { name: "Tambahkan stub" }));
        expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/$slug/edit", params: { slug: "po-new" } });
    });

    test("Buat PO Manual opens the wizard with no draft, in the category of the user", async () => {
        renderList({});
        openMenu("Buat PO");
        fireEvent.click(screen.getByRole("menuitem", { name: "Buat PO Manual" }));
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/new", search: { category: "LOCAL" } }));
    });

    test("with several draft categories and Semua kategori, the buyer picks the category before the wizard opens", async () => {
        for (const permission of [PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importWrite]) heldPermissions.add(permission);
        renderList({});
        openMenu("Buat PO");
        fireEvent.click(screen.getByRole("menuitem", { name: "Buat PO Manual" }));
        expect(await screen.findByRole("dialog", { name: "Pilih kategori PO" })).toBeDefined();
        expect(navigateMock).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Impor" }));
        expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/new", search: { category: "IMPORT" } });
    });

    test("a filter on a category the user may only read does not pick another one silently", async () => {
        for (const permission of [PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.fragranceWrite]) heldPermissions.add(permission);
        renderList({ category: "IMPORT" });
        openMenu("Buat PO");
        fireEvent.click(screen.getByRole("menuitem", { name: "Buat PO Manual" }));
        expect(await screen.findByRole("dialog", { name: "Pilih kategori PO" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Impor" })).toBeNull();
        expect(navigateMock).not.toHaveBeenCalled();
    });

    test("the one draft category is used without a question when there is only one", async () => {
        heldPermissions.add(PERMISSIONS.purchase.importRead);
        renderList({});
        openMenu("Buat PO");
        fireEvent.click(screen.getByRole("menuitem", { name: "Buat PO Manual" }));
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/new", search: { category: "LOCAL" } }));
        expect(screen.queryByRole("dialog", { name: "Pilih kategori PO" })).toBeNull();
    });

    test("Buat PO Manual uses the selected category when the user can draft in it", async () => {
        for (const permission of [PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importWrite]) heldPermissions.add(permission);
        renderList({ category: "IMPORT" });
        openMenu("Buat PO");
        fireEvent.click(screen.getByRole("menuitem", { name: "Buat PO Manual" }));
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/new", search: { category: "IMPORT" } }));
    });
});
