// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderLineDTO } from "@erp/shared/purchase/po/po.schema";
import { PERMISSIONS } from "@/shared/permissions";
import { parsePurchaseOrderListSearch } from "@/features/purchase/po/po-list.schema";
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
vi.mock("@/features/purchase/po/candidates/components/candidates-card", async () => {
    const { useAddToPoContext } = await import("@/features/purchase/po/candidates/components/add-to-po-outcome");
    return {
        PurchaseOrderCandidatesCard: (props: { category: string; categoryLabel?: string; period?: { month: number; year: number }; onPeriodChange: (month: number, year: number) => void }) => {
            // The page holds the "Tambah ke PO" attempt: the card of every category reads the same one (P1-R2-F1).
            candidatesCardMock({ ...props, addToPoHeldByPage: useAddToPoContext() !== null });
            return <section aria-label={`Kebutuhan dari WO ${props.category}`} />;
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

function renderList(search: Record<string, unknown> = {}) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = render(
        <QueryClientProvider client={qc}>
            <PurchaseOrderListPage search={parsePurchaseOrderListSearch(search)} onPatchSearch={patchSearchMock} />
        </QueryClientProvider>,
    );
    return { ...view, rerenderWith: (next: Record<string, unknown>) => view.rerender(
        <QueryClientProvider client={qc}><PurchaseOrderListPage search={parsePurchaseOrderListSearch(next)} onPatchSearch={patchSearchMock} /></QueryClientProvider>,
    ) };
}

const openMenu = (name: string) => fireEvent.keyDown(screen.getByRole("button", { name }), { key: "Enter" });

beforeEach(() => {
    for (const mock of [feedMock, linesFeedMock, candidatesCardMock, patchSearchMock, navigateMock, fetchNextPageMock]) mock.mockReset();
    mockHasNextPage = false;
    lineRows = [];
    heldPermissions.clear();
    for (const permission of [
        // The candidate key opens the tab Kebutuhan WO: a read key alone no longer does (T62, BR21).
        "purchase:po:local:read", "purchase:po:local:write", PERMISSIONS.purchase.localCandidateApprove, "supplier:read", PERMISSIONS.master.chargeCategoryRead,
    ]) heldPermissions.add(permission);
    Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe("Kebutuhan WO and Draf are separate tabs (bugfix 2026-12-02)", () => {
    test("an empty URL selects Kebutuhan WO: one WO card, no draft list and no PO feed", () => {
        renderList({});
        expect(screen.getByRole("tab", { name: "Kebutuhan WO" }).getAttribute("aria-selected")).toBe("true");
        expect(screen.getByRole("region", { name: "Kebutuhan dari WO LOCAL" })).toBeDefined();
        expect(screen.queryByLabelText("Cari Draf PO")).toBeNull();
        expect(screen.queryByText("WO Siap Dibeli")).toBeNull();
        expect(screen.queryByRole("button", { name: "Ke Draf PO" })).toBeNull();
        expect(feedMock).not.toHaveBeenCalled();
    });

    test.each([
        { status: "DRAFT" }, { status: "PENDING_APPROVAL" }, { scope: "open" },
        { status: "RECEIVED" }, { status: "CANCELLED" }, { scope: "all" },
    ] as const)("document tabs have no repeated scope label: %o", (search) => {
        renderList(search);
        const input = screen.getByRole("textbox", { name: /cari (draf po|pesanan pembelian)/i });
        const bar = input.closest("[data-filter-bar]");
        expect(bar).not.toBeNull();
        expect(bar?.textContent).not.toMatch(/DRAF|Status:/);
    });

    test("lifecycle view controls are in the filter bar", () => {
        renderList({ scope: "open" });
        const bar = screen.getByLabelText("Cari Pesanan Pembelian (PO)").closest("[data-filter-bar]");
        expect(bar?.contains(screen.getByRole("group", { name: /tampilan daftar/i }))).toBe(true);
        expect(bar?.contains(screen.getByRole("button", { name: "Kolom" }))).toBe(true);
        expect(screen.getByRole("tabpanel", { name: "Terbuka" }).contains(bar)).toBe(true);
    });

    test("filter controls share compact and touch heights with a primary active view", () => {
        renderList({ scope: "open" });
        fireEvent.click(screen.getByRole("button", { name: "Per Item" }));
        const bar = screen.getByLabelText("Cari Pesanan Pembelian (PO)").closest("[data-filter-bar]");
        expect(bar).not.toBeNull();
        for (const element of bar!.querySelectorAll("[class]")) {
            expect((element.getAttribute("class") ?? "").split(/\s+/)).not.toContain("min-h-11");
        }
        const active = screen.getByRole("button", { name: "Per Item" });
        expect(active.getAttribute("aria-pressed")).toBe("true");
        expect(active.className.split(/\s+/)).toContain("bg-primary");
        const group = screen.getByRole("group", { name: /tampilan daftar/i });
        expect(group.className).toContain("pointer-coarse:h-11");
        const radio = screen.getByRole("radio", { name: "Dipesan" }).closest("label");
        expect(radio?.className).toContain("pointer-coarse:h-11");
    });

    test("the Draf tab shows the draft list only, without a WO card", () => {
        renderList({ status: "DRAFT" });
        expect(screen.getByRole("tab", { name: "Draf" }).getAttribute("aria-selected")).toBe("true");
        expect(feedMock.mock.calls.at(-1)?.[0]).toMatchObject({ status: "DRAFT" });
        expect(screen.getByLabelText("Cari Draf PO")).toBeDefined();
        expect(candidatesCardMock).not.toHaveBeenCalled();
    });

    test("lists the seven tabs in purchase flow order", () => {
        renderList({});
        const tabs = within(screen.getByRole("tablist", { name: "Status pesanan pembelian" })).getAllByRole("tab").map((tab) => tab.textContent);
        expect(tabs).toEqual(["Kebutuhan WO", "Draf", "Menunggu Persetujuan", "Terbuka", "Selesai", "Dibatalkan", "Semua"]);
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
        expect(view.getByRole("region", { name: "Kebutuhan dari WO LOCAL" })).toBeDefined();
    });
});

describe("Kebutuhan dari WO: one card for the active category (bugfix 2026-12-02)", () => {
    const cardCategories = () => candidatesCardMock.mock.calls.map(([props]) => (props as { category: string }).category);

    test("without a category in the URL, the first readable category shows, never all of them", () => {
        for (const key of [PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importCandidateApprove]) heldPermissions.add(key);
        renderList({ wo_month: 11, wo_year: 2026 });
        expect([...new Set(cardCategories())]).toEqual(["IMPORT"]);
        expect(candidatesCardMock.mock.calls.at(-1)?.[0]).toMatchObject({ categoryLabel: "Impor" });
    });

    test("a chosen category shows only its card", () => {
        for (const key of [PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importCandidateApprove]) heldPermissions.add(key);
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

describe("one category at a time (AC30, bugfix 2026-12-02)", () => {
    test("there is no Semua kategori; the switch shows only with several readable categories", () => {
        renderList({});
        expect(screen.queryByRole("radiogroup", { name: "Kategori PO" })).toBeNull();
        expect(screen.getByText("Lokal")).toBeDefined();
        cleanup();
        for (const key of [PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importCandidateApprove]) heldPermissions.add(key);
        renderList({});
        expect(screen.queryByRole("radio", { name: "Semua kategori" })).toBeNull();
        expect(screen.getByRole("radio", { name: "Impor", checked: true })).toBeDefined();
        fireEvent.click(screen.getByRole("radio", { name: "Lokal" }));
        expect(patchSearchMock).toHaveBeenCalledWith({ category: "LOCAL" });
    });

    test("the chosen category scopes the draft feed", () => {
        for (const key of [PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importCandidateApprove]) heldPermissions.add(key);
        renderList({ category: "LOCAL", status: "DRAFT" });
        expect(feedMock.mock.calls.at(-1)?.[0]).toMatchObject({ status: "DRAFT", category: "LOCAL" });
    });

    test("every document tab sends the category, also without one in the URL", () => {
        for (const key of [PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importCandidateApprove]) heldPermissions.add(key);
        renderList({ scope: "open" });
        expect(feedMock.mock.calls.at(-1)?.[0]).toMatchObject({ scope: "open", category: "IMPORT" });
    });

    test("category tabs show only readable categories", () => {
        for (const key of [PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importCandidateApprove]) heldPermissions.add(key);
        renderList({ category: "LOCAL" });
        expect(screen.getByRole("radio", { name: "Lokal" })).toBeDefined();
        expect(screen.getByRole("radio", { name: "Impor" })).toBeDefined();
        expect(screen.queryByRole("radio", { name: "Fragrance" })).toBeNull();
    });
});

describe("category and tab patches carry only their own keys (D)", () => {
    test("changing the category patches only the category", () => {
        for (const key of [PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importCandidateApprove]) heldPermissions.add(key);
        renderList({ category: "IMPORT", scope: "open", search: "bahan" });
        expect(screen.getByRole("tab", { name: "Terbuka" }).getAttribute("aria-selected")).toBe("true");
        fireEvent.click(screen.getByRole("radio", { name: "Lokal" }));
        expect(patchSearchMock).toHaveBeenCalledTimes(1);
        expect(patchSearchMock.mock.calls[0]?.[0]).toEqual({ category: "LOCAL" });
    });
});

describe("Buat PO needs every lookup the draft form reads (D)", () => {
    test.each([
        ["supplier:read", PERMISSIONS.supplier.read],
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
                slug: "line-a", item: { id: "00000000-0000-4000-8000-0000000000d1", sku: "RM-A", name: "Bergamot", type: "RM" }, unit: { id: 13, name: "KG" },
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
        ["Draf", { status: "DRAFT", scope: undefined }],
        ["Kebutuhan WO", { status: undefined, scope: undefined }],
    ])("the %s tab patches its own status and scope", (name, patch) => {
        renderList({ status: name === "Draf" ? "PENDING_APPROVAL" : "DRAFT" });
        fireEvent.mouseDown(screen.getByRole("tab", { name }));
        expect(patchSearchMock).toHaveBeenCalledWith(patch);
    });

    test("Menunggu Persetujuan queries only pending POs, without the WO cards, for a reader with no write access", () => {
        heldPermissions.delete(PERMISSIONS.purchase.localWrite);
        renderList({ category: "LOCAL", status: "PENDING_APPROVAL" });
        expect(feedMock.mock.calls.at(-1)?.[0]).toMatchObject({ status: "PENDING_APPROVAL", category: "LOCAL" });
        expect(candidatesCardMock).not.toHaveBeenCalled();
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
        renderList({ status: "DRAFT" });
        fireEvent.change(screen.getByLabelText("Cari Draf PO"), { target: { value: "draf-a" } });
        await vi.waitFor(() => expect(patchSearchMock.mock.calls.map(([patch]) => Object.keys(patch).sort())).toContainEqual(["search"]), { timeout: 2000 });
    });

    test("the input shows its own value from the URL", () => {
        renderList({ status: "DRAFT", search: "draf-a" });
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

    test("Buat PO dari WO opens the Kebutuhan WO tab", async () => {
        renderList({ status: "RECEIVED" });
        openMenu("Buat PO");
        fireEvent.click(screen.getByRole("menuitem", { name: "Buat PO dari WO" }));
        await waitFor(() => expect(patchSearchMock).toHaveBeenCalledWith({ status: undefined, scope: undefined }));
    });

    test("the Buat PO menu needs the draft capability of a category", () => {
        renderList({});
        cleanup();
        heldPermissions.delete(PERMISSIONS.purchase.localWrite);
        renderList({});
        expect(screen.queryByRole("button", { name: "Buat PO" })).toBeNull();
        expect(screen.getByRole("tab", { name: "Kebutuhan WO" })).toBeDefined();
    });
});

describe("opening the wizard (AC1, AC19)", () => {
    test("Buat PO Manual opens the wizard with no draft, in the category of the user", async () => {
        renderList({});
        openMenu("Buat PO");
        fireEvent.click(screen.getByRole("menuitem", { name: "Buat PO Manual" }));
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/new", search: { category: "LOCAL" } }));
    });

    test("with several draft categories, Buat PO Manual uses the active category without a question", async () => {
        for (const permission of [PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importWrite, PERMISSIONS.purchase.importCandidateApprove]) heldPermissions.add(permission);
        renderList({});
        openMenu("Buat PO");
        fireEvent.click(screen.getByRole("menuitem", { name: "Buat PO Manual" }));
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/new", search: { category: "IMPORT" } }));
        expect(screen.queryByRole("dialog", { name: "Pilih kategori PO" })).toBeNull();
    });

    test("an active category the user may only read asks the category, and the pick opens the wizard", async () => {
        for (const key of [PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importCandidateApprove]) heldPermissions.add(key);
        renderList({ category: "IMPORT" });
        openMenu("Buat PO");
        fireEvent.click(screen.getByRole("menuitem", { name: "Buat PO Manual" }));
        expect(await screen.findByRole("dialog", { name: "Pilih kategori PO" })).toBeDefined();
        expect(navigateMock).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Lokal" }));
        expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/new", search: { category: "LOCAL" } });
    });

    test("a filter on a category the user may only read does not pick another one silently", async () => {
        for (const permission of [PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.fragranceWrite]) heldPermissions.add(permission);
        // The Draf tab: the picker of Kebutuhan WO needs a candidate key, so a read-only import filter lives on a document tab.
        renderList({ category: "IMPORT", status: "DRAFT" });
        openMenu("Buat PO");
        fireEvent.click(screen.getByRole("menuitem", { name: "Buat PO Manual" }));
        expect(await screen.findByRole("dialog", { name: "Pilih kategori PO" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Impor" })).toBeNull();
        expect(navigateMock).not.toHaveBeenCalled();
    });

    test("the one draft category is used without a question when it is the only readable one", async () => {
        renderList({});
        openMenu("Buat PO");
        fireEvent.click(screen.getByRole("menuitem", { name: "Buat PO Manual" }));
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/new", search: { category: "LOCAL" } }));
        expect(screen.queryByRole("dialog", { name: "Pilih kategori PO" })).toBeNull();
    });

    test("Buat PO Manual uses the selected category when the user can draft in it", async () => {
        for (const permission of [PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importWrite, PERMISSIONS.purchase.importCandidateApprove]) heldPermissions.add(permission);
        renderList({ category: "IMPORT" });
        openMenu("Buat PO");
        fireEvent.click(screen.getByRole("menuitem", { name: "Buat PO Manual" }));
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/new", search: { category: "IMPORT" } }));
    });
});

describe("tab Kebutuhan WO: category picker and tab limits (T62, BR21, AC56, R25)", () => {
    const woCard = () => candidatesCardMock.mock.calls.at(-1)?.[0] as { category: string; period: { month: number; year: number } } | undefined;
    const tabNames = () => within(screen.getByRole("tablist", { name: "Status pesanan pembelian" })).getAllByRole("tab").map((tab) => tab.textContent);
    const hold = (...keys: string[]) => {
        heldPermissions.clear();
        for (const key of keys) heldPermissions.add(key);
    };

    test("AC56: a candidate key and the read key of local, plus the read key of import: the picker holds local only", () => {
        hold(PERMISSIONS.purchase.localCandidateApprove, PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.importRead);
        renderList({ category: "IMPORT" });
        expect(woCard()?.category).toBe("LOCAL");
        expect(screen.queryByRole("radio", { name: "Impor" })).toBeNull();
        expect(screen.queryByRole("radiogroup", { name: "Kategori PO" })).toBeNull();
    });

    test("AC56: a candidate key without the read key of its category gives no category and no tab", () => {
        hold(PERMISSIONS.purchase.localCandidateApprove, PERMISSIONS.purchase.importRead);
        renderList({ category: "LOCAL" });
        expect(candidatesCardMock).not.toHaveBeenCalled();
        expect(tabNames()).not.toContain("Kebutuhan WO");
    });

    test("AC56: the correction key counts as a candidate key, and fragrance with both keys shows", () => {
        hold(PERMISSIONS.purchase.fragranceCandidateCorrection, PERMISSIONS.purchase.fragranceRead);
        renderList({});
        expect(woCard()?.category).toBe("FRAGRANCE");
    });

    test("AC56: a holder of forecast:rm:submit sees all three categories for the totals, with no purchase key", () => {
        hold(PERMISSIONS.forecastRm.submit);
        renderList({ category: "IMPORT", wo_month: 1, wo_year: 2027 });
        for (const label of ["Fragrance", "Impor", "Lokal"]) expect(screen.getByRole("radio", { name: label })).toBeDefined();
        expect(screen.getByRole("radio", { name: "Impor", checked: true })).toBeDefined();
        expect(woCard()).toMatchObject({ category: "IMPORT", period: { month: 1, year: 2027 } });
        fireEvent.click(screen.getByRole("radio", { name: "Lokal" }));
        expect(patchSearchMock).toHaveBeenCalledWith({ category: "LOCAL" });
    });

    test("a forecast:rm:approve holder without a category opens the first category of the picker", () => {
        hold(PERMISSIONS.forecastRm.approve);
        renderList({});
        expect(woCard()?.category).toBe("FRAGRANCE");
    });

    test("a forecast-only token sees only the tab Kebutuhan WO, no Buat PO menu, and no other PO tab", () => {
        hold(PERMISSIONS.forecastRm.submit);
        renderList({});
        expect(tabNames()).toEqual(["Kebutuhan WO"]);
        expect(screen.queryByRole("button", { name: "Buat PO" })).toBeNull();
        expect(feedMock).not.toHaveBeenCalled();
    });

    test("AC28b UI: a token with only a read key has no tab Kebutuhan WO and no 'Buat PO dari WO' item", () => {
        hold(PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localWrite, PERMISSIONS.master.chargeCategoryRead, "supplier:read");
        renderList({ status: "DRAFT" });
        expect(tabNames()).toEqual(["Draf", "Menunggu Persetujuan", "Terbuka", "Selesai", "Dibatalkan", "Semua"]);
        openMenu("Buat PO");
        expect(screen.queryByRole("menuitem", { name: "Buat PO dari WO" })).toBeNull();
        expect(screen.getByRole("menuitem", { name: "Buat PO Manual" })).toBeDefined();
        expect(candidatesCardMock).not.toHaveBeenCalled();
    });

    test("AC28d UI: the picker still opens LOCAL for a candidate-key holder; the server answer decides the rest", () => {
        hold(PERMISSIONS.purchase.localCandidateApprove, PERMISSIONS.purchase.localRead);
        renderList({});
        expect(woCard()?.category).toBe("LOCAL");
    });
});

describe("the page holds the 'Tambah ke PO' attempt (P1-R2-F1, P2-R2-F5)", () => {
    test("the card of the tab Kebutuhan WO reads an attempt that the page provides, so it outlives the card", () => {
        renderList({});
        const card = candidatesCardMock.mock.calls.at(-1)?.[0] as { addToPoHeldByPage: boolean } | undefined;
        expect(card?.addToPoHeldByPage).toBe(true);
    });
});

describe("a tab switch keeps the category only when the target tab allows it (P1-R1-F2, FD04)", () => {
    // The patch goes through the page's own navigate, so the test applies the search updater to the URL the page had.
    const renderOnRoute = (search: Record<string, unknown>) => {
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(<QueryClientProvider client={qc}><PurchaseOrderListPage search={parsePurchaseOrderListSearch(search)} /></QueryClientProvider>);
        return (): Record<string, unknown> => {
            const call = navigateMock.mock.calls.at(-1)?.[0] as { search: (current: Record<string, unknown>) => Record<string, unknown> };
            return call.search(search);
        };
    };
    const hold = (...keys: string[]) => {
        heldPermissions.clear();
        for (const key of keys) heldPermissions.add(key);
    };

    test("Draf IMPORT to Kebutuhan WO drops the category when IMPORT has no candidate key, so the guard picks LOCAL", () => {
        hold(PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localCandidateApprove, PERMISSIONS.purchase.importRead);
        const landed = renderOnRoute({ status: "DRAFT", category: "IMPORT" });
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Kebutuhan WO" }));
        expect(landed().category).toBeUndefined();
        expect(landed().status).toBeUndefined();
    });

    test("Kebutuhan WO IMPORT to Draf drops the category when the token reads no IMPORT PO (Forecast key, LOCAL read)", () => {
        hold(PERMISSIONS.forecastRm.submit, PERMISSIONS.purchase.localRead);
        const landed = renderOnRoute({ category: "IMPORT" });
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Draf" }));
        expect(landed().category).toBeUndefined();
        expect(landed().status).toBe("DRAFT");
    });

    test("a category that both tabs allow stays", () => {
        hold(PERMISSIONS.forecastRm.submit, PERMISSIONS.purchase.localRead);
        const landed = renderOnRoute({ category: "LOCAL" });
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Draf" }));
        expect(landed().category).toBe("LOCAL");
    });

    test("the shortcut 'Buat PO dari WO' drops a category that the WO tab refuses", () => {
        hold(PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localWrite, PERMISSIONS.purchase.localCandidateApprove, PERMISSIONS.purchase.importRead,
            PERMISSIONS.purchase.importWrite, PERMISSIONS.supplier.read, PERMISSIONS.master.chargeCategoryRead);
        const landed = renderOnRoute({ status: "DRAFT", category: "IMPORT" });
        openMenu("Buat PO");
        fireEvent.click(screen.getByRole("menuitem", { name: "Buat PO dari WO" }));
        expect(landed().category).toBeUndefined();
    });

    test("a URL without a category stays without one", () => {
        hold(PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localCandidateApprove);
        const landed = renderOnRoute({ status: "DRAFT" });
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Kebutuhan WO" }));
        expect(landed().category).toBeUndefined();
    });
});
