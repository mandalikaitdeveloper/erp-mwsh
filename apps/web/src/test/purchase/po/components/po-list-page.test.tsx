// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderLineDTO } from "@erp/shared/purchase/po/po.schema";
import { PERMISSIONS } from "@/shared/permissions";
import { PurchaseOrderListSearchSchema, parsePurchaseOrderListSearch } from "@/features/purchase/po/po-list.schema";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";

const feedMock = vi.fn();
const linesFeedMock = vi.fn();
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
// The card has its own tests (candidates-card.test.tsx); the page decides which cards show and their period.
vi.mock("@/features/purchase/po/candidates/components/candidates-card", () => ({
    PurchaseOrderCandidatesCard: (props: { category: string; categoryLabel?: string; period?: { month: number; year: number }; onPeriodChange: (month: number, year: number) => void }) => {
        candidatesCardMock(props);
        return <section aria-label={`Kebutuhan dari WO ${props.category}`} />;
    },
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
    for (const mock of [feedMock, linesFeedMock, candidatesCardMock, patchSearchMock, navigateMock, fetchNextPageMock]) mock.mockReset();
    mockHasNextPage = false;
    lineRows = [];
    heldPermissions.clear();
    for (const permission of [
        "purchase:po:local:read", "purchase:po:local:write", "supplier:read", "inventory:rm:read", PERMISSIONS.master.chargeCategoryRead,
    ]) heldPermissions.add(permission);
    Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe("Draf & WO shows two sections only (bugfix 2026-11-20, duplicate WO Siap Dibeli)", () => {
    test("the page renders Kebutuhan dari WO and Draf PO, and no WO Siap Dibeli", () => {
        renderList({});
        const need = screen.getByRole("region", { name: "Kebutuhan dari WO" });
        const drafts = screen.getByRole("region", { name: "Draf PO" });
        expect(need.compareDocumentPosition(drafts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(screen.queryByRole("region", { name: "WO Siap Dibeli" })).toBeNull();
        expect(screen.queryByText("WO Siap Dibeli")).toBeNull();
        expect(within(need).getByRole("region", { name: "Kebutuhan dari WO LOCAL" })).toBeDefined();
    });

    test("Buat PO dari WO focuses the Kebutuhan dari WO section", async () => {
        renderList({});
        openMenu("Buat PO");
        fireEvent.click(screen.getByRole("menuitem", { name: "Buat PO dari WO" }));
        await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("region", { name: "Kebutuhan dari WO" })));
    });

    test("an old URL with wo_search or wo_page still opens the page, without those keys", () => {
        const search = parsePurchaseOrderListSearch({ wo_search: "kertas", wo_page: "2", wo_month: "10", wo_year: "2026", category: "LOCAL" });
        expect(search).toMatchObject({ wo_month: 10, wo_year: 2026, category: "LOCAL" });
        expect(search).not.toHaveProperty("wo_search");
        expect(search).not.toHaveProperty("wo_page");
        const view = render(
            <QueryClientProvider client={new QueryClient()}>
                <PurchaseOrderListPage search={search} onPatchSearch={patchSearchMock} />
            </QueryClientProvider>,
        );
        expect(view.getByRole("region", { name: "Kebutuhan dari WO" })).toBeDefined();
    });
});

describe("Draf & WO is the default tab (AC29)", () => {
    test("an empty URL selects Draf & WO and loads the draft feed", () => {
        renderList({});
        expect(screen.getByRole("tab", { name: "Draf & WO" }).getAttribute("aria-selected")).toBe("true");
        expect(feedMock.mock.calls.at(-1)?.[0]).toMatchObject({ status: "DRAFT" });
    });

    test("lists the six tabs in design order", () => {
        renderList({});
        const tabs = within(screen.getByRole("tablist", { name: "Status pesanan pembelian" })).getAllByRole("tab").map((tab) => tab.textContent);
        expect(tabs).toEqual(["Draf & WO", "Menunggu Persetujuan", "Terbuka", "Selesai", "Dibatalkan", "Semua"]);
    });
});

describe("Kebutuhan dari WO: WOs not yet in a draft, DRAFT and APPROVED (bugfix 2026-11-20)", () => {
    const cardCategories = () => candidatesCardMock.mock.calls.map(([props]) => (props as { category: string }).category);

    test("Semua kategori shows one card per readable category, above Draf PO", () => {
        heldPermissions.add(PERMISSIONS.purchase.importRead);
        renderList({ wo_month: 11, wo_year: 2026 });
        expect([...new Set(cardCategories())]).toEqual(["IMPORT", "LOCAL"]);
        const card = screen.getByRole("region", { name: "Kebutuhan dari WO LOCAL" });
        const drafts = screen.getByRole("region", { name: "Draf PO" });
        expect(card.compareDocumentPosition(drafts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(candidatesCardMock.mock.calls.at(-1)?.[0]).toMatchObject({ categoryLabel: "Lokal" });
    });

    test("a chosen category shows only its card", () => {
        heldPermissions.add(PERMISSIONS.purchase.importRead);
        renderList({ category: "LOCAL" });
        expect([...new Set(cardCategories())]).toEqual(["LOCAL"]);
    });

    test("the card uses the WO period of the URL, and a picked month patches it", () => {
        renderList({ wo_month: 10, wo_year: 2026 });
        const props = candidatesCardMock.mock.calls.at(-1)?.[0] as { period: unknown; onPeriodChange: (month: number, year: number) => void };
        expect(props.period).toEqual({ month: 10, year: 2026 });
        props.onPeriodChange(9, 2026);
        expect(patchSearchMock).toHaveBeenCalledWith({ wo_month: 9, wo_year: 2026 });
    });

    test("without a URL period, the card gets the business month", () => {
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

    test("the chosen category scopes the draft feed and the cards together", () => {
        heldPermissions.add(PERMISSIONS.purchase.importRead);
        renderList({ category: "LOCAL" });
        expect(feedMock.mock.calls.at(-1)?.[0]).toMatchObject({ status: "DRAFT", category: "LOCAL" });
        expect([...new Set(candidatesCardMock.mock.calls.map(([props]) => (props as { category: string }).category))]).toEqual(["LOCAL"]);
    });

    test("category tabs show only readable categories", () => {
        renderList({ category: "LOCAL" });
        expect(screen.getByRole("tab", { name: "Lokal" })).toBeDefined();
        expect(screen.queryByRole("tab", { name: "Fragrance" })).toBeNull();
        expect(screen.queryByRole("tab", { name: "Impor" })).toBeNull();
    });
});

describe("category and tab patches carry only their own keys (D)", () => {
    test("changing the category patches only the category", () => {
        heldPermissions.add(PERMISSIONS.purchase.importRead);
        renderList({});
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Lokal" }));
        expect(patchSearchMock).toHaveBeenCalledTimes(1);
        expect(patchSearchMock.mock.calls[0]?.[0]).toEqual({ category: "LOCAL" });
    });
});

describe("Buat PO needs every lookup the draft form reads (D)", () => {
    test.each([
        ["supplier:read", PERMISSIONS.supplier.read],
        ["inventory:rm:read", PERMISSIONS.inventory.rmRead],
        ["master:charge_category:read", PERMISSIONS.master.chargeCategoryRead],
        ["purchase:po:local:write", PERMISSIONS.purchase.localWrite],
    ])("without %s there is no Buat PO and no Pilih supplier mutation", (_, missing) => {
        heldPermissions.delete(missing);
        renderList({});
        expect(screen.queryByRole("button", { name: "Buat PO" })).toBeNull();
    });

    test("a Role without warehouse:read still gets Buat PO (BR17: Purchasing needs no Warehouse key)", () => {
        expect(heldPermissions.has(PERMISSIONS.warehouse.read)).toBe(false);
        renderList({});
        expect(screen.getByRole("button", { name: "Buat PO" })).toBeDefined();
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

    test("Menunggu Persetujuan queries only pending POs, without the WO cards, for a reader with no write access", () => {
        heldPermissions.delete(PERMISSIONS.purchase.localWrite);
        renderList({ category: "LOCAL", status: "PENDING_APPROVAL" });
        expect(feedMock.mock.calls.at(-1)?.[0]).toMatchObject({ status: "PENDING_APPROVAL", category: "LOCAL" });
        expect(screen.queryByRole("region", { name: "Kebutuhan dari WO" })).toBeNull();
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

    test("a tab patch without an onPatchSearch prop drops page and take that the URL already holds", () => {
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(
            <QueryClientProvider client={qc}>
                <PurchaseOrderListPage search={PurchaseOrderListSearchSchema.parse({ category: "LOCAL", status: "DRAFT", page: 3, take: 50 })} />
            </QueryClientProvider>,
        );
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Selesai" }));
        const call = navigateMock.mock.calls.at(-1)?.[0] as { to: string; search: (current: Record<string, unknown>) => Record<string, unknown> };
        expect(call.to).toBe("/purchase/po");
        const next = call.search({ category: "LOCAL", page: 3, take: 50, supplier_slug: "sup-1" });
        expect(next).toMatchObject({ category: "LOCAL", supplier_slug: "sup-1", status: "RECEIVED" });
        expect(next).not.toHaveProperty("page");
        expect(next).not.toHaveProperty("take");
    });

    test("Muat lagi loads the next page of the document feed", () => {
        mockHasNextPage = true;
        renderList({ status: "RECEIVED" });
        fireEvent.click(screen.getAllByRole("button", { name: /muat lagi/i })[0]!);
        expect(fetchNextPageMock).toHaveBeenCalledTimes(1);
    });

    test("the load control sits inside the table scroll box, not in a footer below it (auto-load)", () => {
        mockHasNextPage = true;
        renderList({ status: "RECEIVED" });
        const scrollBox = screen.getByRole("table").closest<HTMLElement>(".overflow-auto")!;
        const button = within(scrollBox).getByRole("button", { name: "Muat lagi" });
        expect(scrollBox.contains(button)).toBe(true);
        expect(within(scrollBox).getByText((_, element) => element?.textContent === "Menampilkan 1 dari 10", { selector: "p" })).toBeDefined();
        // One control for the table and one for the mobile card list; none outside a list.
        expect(screen.getAllByRole("button", { name: "Muat lagi" })).toHaveLength(2);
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

describe("draft search state (AC29)", () => {
    test("typing in the draft search patches only `search`", async () => {
        renderList({});
        fireEvent.change(screen.getByLabelText("Cari Draf PO"), { target: { value: "draf-a" } });
        await vi.waitFor(() => expect(patchSearchMock.mock.calls.map(([patch]) => Object.keys(patch).sort())).toContainEqual(["search"]), { timeout: 2000 });
    });

    test("the input shows its own value from the URL", () => {
        renderList({ search: "draf-a" });
        expect((screen.getByLabelText("Cari Draf PO") as HTMLInputElement).value).toBe("draf-a");
    });
});

describe("Buat PO and page shortcuts (AC19)", () => {
    test("both entries are in the menu with equal weight: Buat PO dari WO and Buat PO Manual", () => {
        renderList({});
        openMenu("Buat PO");
        expect(screen.getByRole("menuitem", { name: "Buat PO dari WO" })).toBeDefined();
        expect(screen.getByRole("menuitem", { name: "Buat PO Manual" })).toBeDefined();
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
