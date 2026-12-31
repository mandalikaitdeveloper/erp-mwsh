// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderLineDTO } from "@erp/shared/purchase/po/po.schema";
import { PERMISSIONS } from "@/shared/permissions";
import { currentUserAtom } from "@/features/auth/auth.store";
import { readPurchaseOrderViewMode, writePurchaseOrderViewMode } from "@/features/purchase/po/po-view-mode";
import { parsePurchaseOrderListSearch } from "@/features/purchase/po/po-list.schema";

const feedMock = vi.fn();
const linesFeedMock = vi.fn();
const patchSearchMock = vi.fn();
const navigateMock = vi.fn();
const heldPermissions = new Set<string>();

// FQ03: the page is tested against its feature hooks, not the services or the API client below them.
vi.mock("@/features/purchase/po/use.po-supplier-options", () => ({
    usePurchaseOrderSupplierOptions: () => ({ options: [], isLoading: false, isError: false, refetch: vi.fn() }),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: (props: { children?: ReactNode; href?: string; to?: string; search?: Record<string, unknown> } & Record<string, unknown>) => (
        <a href={props.href ?? `/${props.to ?? ""}`} data-to={props.to} data-search={JSON.stringify(props.search ?? {})} role={props.role as string | undefined}>{props.children}</a>
    ),
    useNavigate: () => navigateMock,
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({
    has: (permission: string) => heldPermissions.has(permission),
    hasAll: (permissions: readonly string[]) => permissions.every((permission) => heldPermissions.has(permission)),
}) }));
// The panels have their own tests; here only the request that opens one counts.
vi.mock("@/features/purchase/po/components/po-action-panels", () => ({
    PurchaseOrderActionPanels: ({ request }: { request: { kind: string; slugs?: readonly string[] } | null }) =>
        request === null ? null : <output data-testid="panel">{JSON.stringify({ kind: request.kind, slugs: request.slugs })}</output>,
}));
vi.mock("@/components/ui/usage/table.skeleton", () => ({ TableSkeleton: () => <div data-testid="table-skeleton" /> }));

let mockHasNextPage = false;
let mockEmpty = false;
// PU3 T51: `true` serves the saved approval setting as off (BR6); the default is an unloaded policy.
let policyOff = false;
// PU2 T17: a test sets the rows of the document feed; `null` keeps the one default row.
let mockRows: ReturnType<typeof row>[] | null = null;
let lineRows: ResponsePurchaseOrderLineDTO[] = [];
const fetchNextPageMock = vi.fn();

vi.mock("@/features/purchase/po/use.po", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/purchase/po/use.po")>();
    return {
        ...actual,
        usePurchaseOrderInfinite: (query: Parameters<typeof actual.usePurchaseOrderInfinite>[0]) => {
            feedMock(query);
            return {
                data: { pages: [{ items: mockEmpty ? [] : (mockRows ?? [row("a", query?.status ?? "DRAFT")]), total: mockEmpty ? 0 : 10, page: 1, take: 25 }] },
                isLoading: false, isError: false, hasNextPage: mockHasNextPage, isFetchingNextPage: false,
                fetchNextPage: fetchNextPageMock, refetch: vi.fn(),
            };
        },
        usePurchaseApprovalPolicy: () => ({ policy: policyOff ? { po_approval_enabled: false, revision: "persisted:1" } : undefined, isReady: policyOff, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() }),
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

const tabNames = () => within(screen.getByRole("tablist", { name: "Status pesanan pembelian" })).getAllByRole("tab").map((tab) => tab.textContent);
const hold = (...keys: string[]) => {
    heldPermissions.clear();
    for (const key of keys) heldPermissions.add(key);
};

beforeEach(() => {
    for (const mock of [feedMock, linesFeedMock, patchSearchMock, navigateMock, fetchNextPageMock]) mock.mockReset();
    mockHasNextPage = false;
    mockEmpty = false;
    policyOff = false;
    mockRows = null;
    lineRows = [];
    heldPermissions.clear();
    for (const permission of ["purchase:po:local:read", "purchase:po:local:write", "supplier:read", PERMISSIONS.master.chargeCategoryRead]) heldPermissions.add(permission);
    Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe("five tabs and no Kebutuhan WO (BR1, BR2, AC1)", () => {
    test("the filter bar shows the server total once beside the column settings", () => {
        renderList({ tab: "draft" });
        const bar = screen.getByLabelText("Cari Draf PO").closest("[data-filter-bar]")!;
        expect(bar.textContent).toContain("PO (10)");
        expect(bar.contains(screen.getByRole("button", { name: "Kolom" }))).toBe(true);
        expect(screen.getAllByRole("heading", { name: "PO (10)" })).toHaveLength(1);
    });

    test("an empty filtered list resets the toolbar count", () => {
        mockEmpty = true;
        renderList({ tab: "draft", search: "missing" });
        expect(screen.getByRole("heading", { name: "PO (0)" })).toBeDefined();
        expect(screen.getByText("Tidak ada PO yang cocok")).toBeDefined();
    });

    test("lists the five tabs in purchase flow order", () => {
        renderList({});
        expect(tabNames()).toEqual(["Draft", "Waiting Approval", "Revision", "Ordered", "Cancelled"]);
    });

    test("AC1: there is no tab Kebutuhan WO and no old tab, whatever the keys are", () => {
        // Removed key (T37); a session from before the release can still hold it.
        hold(PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localWrite, "purchase:po:local:candidate-approve", PERMISSIONS.forecastRm.submit,
            PERMISSIONS.supplier.read, PERMISSIONS.master.chargeCategoryRead);
        renderList({});
        const names = tabNames();
        for (const removed of ["Kebutuhan WO", "Draf", "Menunggu Persetujuan", "Terbuka", "Selesai", "Dibatalkan", "Semua"]) expect(names).not.toContain(removed);
        expect(screen.queryByText("Kebutuhan dari WO", { exact: false })).toBeNull();
    });

    test("an empty URL selects Draft and queries the draft tab", () => {
        renderList({});
        expect(screen.getByRole("tab", { name: "Draft" }).getAttribute("aria-selected")).toBe("true");
        expect(feedMock.mock.calls.at(-1)?.[0]).toMatchObject({ tab: "draft", category: "LOCAL" });
        expect(screen.getByLabelText("Cari Draf PO")).toBeDefined();
    });

    test.each([
        [{ tab: "waiting_approval" }, "Waiting Approval"],
        [{ tab: "revision" }, "Revision"],
        [{ tab: "ordered" }, "Ordered"],
        [{ tab: "cancelled" }, "Cancelled"],
        [{ scope: "all" }, "Ordered"],
        [{ scope: "open" }, "Ordered"],
        [{ status: "RECEIVED" }, "Ordered"],
        [{ status: "PENDING_APPROVAL" }, "Waiting Approval"],
        [{ status: "CANCELLED" }, "Cancelled"],
        [{ status: "DRAFT" }, "Draft"],
    ] as const)("the URL %o opens the tab %s", (search, name) => {
        renderList(search);
        expect(screen.getByRole("tab", { name }).getAttribute("aria-selected")).toBe("true");
    });

    test.each([
        { tab: "draft" }, { tab: "waiting_approval" }, { tab: "revision" }, { tab: "ordered" }, { tab: "cancelled" },
    ] as const)("document tabs have no repeated scope label: %o", (search) => {
        renderList(search);
        const input = screen.getByRole("textbox", { name: /cari (draf po|pesanan pembelian)/i });
        const bar = input.closest("[data-filter-bar]");
        expect(bar).not.toBeNull();
        expect(bar?.textContent).not.toMatch(/DRAF|Status:/);
    });

    test("the infinite feed key carries no page, take, or scope (FD04)", () => {
        renderList({ category: "LOCAL", scope: "all", page: 3, take: 50 });
        const query = linesFeedMock.mock.calls.at(-1)?.[0] as Record<string, unknown>;
        expect(query).toMatchObject({ status: "ORDERED" });
        for (const key of ["page", "take", "scope"]) expect(query).not.toHaveProperty(key);
    });

    test("a token with no read key of any category sees no tab", () => {
        hold(PERMISSIONS.forecastRm.submit);
        renderList({});
        expect(screen.queryAllByRole("tab")).toHaveLength(0);
        expect(feedMock).not.toHaveBeenCalled();
    });
});

describe("tab patches (AC21, BR2)", () => {
    test.each([
        ["Draft", "draft"],
        ["Waiting Approval", "waiting_approval"],
        ["Revision", "revision"],
        ["Ordered", "ordered"],
        ["Cancelled", "cancelled"],
    ])("the %s tab patches its own tab and clears the old status and scope", (name, tab) => {
        renderList({ tab: name === "Draft" ? "cancelled" : "draft" });
        fireEvent.mouseDown(screen.getByRole("tab", { name }));
        expect(patchSearchMock).toHaveBeenCalledWith({ tab, status: undefined, scope: undefined });
    });

    test("a tab switch keeps the category", () => {
        hold(PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.importRead);
        renderList({ category: "IMPORT" });
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Revision" }));
        expect(patchSearchMock.mock.calls.at(-1)?.[0]).not.toHaveProperty("category");
    });

    test("the legacy ORDERED link opens Ordered with its status filter", () => {
        renderList({ category: "LOCAL", status: "ORDERED" });
        expect(screen.getByRole("tab", { name: "Ordered" }).getAttribute("aria-selected")).toBe("true");
        expect(linesFeedMock.mock.calls.at(-1)?.[0]).toMatchObject({ status: "ORDERED", category: "LOCAL" });
        expect(feedMock).not.toHaveBeenCalled();
    });

    test("Muat lagi loads the next page of the document feed", () => {
        mockHasNextPage = true;
        renderList({ tab: "cancelled" });
        fireEvent.click(screen.getAllByRole("button", { name: /muat lagi/i })[0]!);
        expect(fetchNextPageMock).toHaveBeenCalledTimes(1);
    });

    test("the load control sits inside the table scroll box, not in a footer below it (auto-load)", () => {
        mockHasNextPage = true;
        renderList({ tab: "cancelled" });
        const scrollBox = screen.getByRole("table").closest<HTMLElement>(".overflow-auto")!;
        const button = within(scrollBox).getByRole("button", { name: "Muat lagi" });
        expect(scrollBox.contains(button)).toBe(true);
        expect(within(scrollBox).getByText((_, element) => element?.textContent === "Menampilkan 1 dari 10", { selector: "p" })).toBeDefined();
        // One control for the table and one for the mobile card list; none outside a list.
        expect(screen.getAllByRole("button", { name: "Muat lagi" })).toHaveLength(2);
    });
});

describe("selection column only on Draft and Revision (BR12)", () => {
    test.each(["draft", "revision"])("the tab %s has a row checkbox", (tab) => {
        renderList({ tab });
        expect(screen.getByRole("checkbox", { name: "Select row" })).toBeDefined();
    });

    test.each(["waiting_approval", "ordered", "cancelled"])("the tab %s has no selection column", (tab) => {
        renderList({ tab });
        expect(screen.queryByRole("checkbox")).toBeNull();
    });
});

describe("status filter only on Ordered (AC20)", () => {
    const statusSelect = () => screen.getByRole("combobox", { name: "Status penerimaan" });

    test("Ordered offers Dipesan, Sebagian Diterima, and Diterima, without Semua or Dibatalkan", async () => {
        renderList({ tab: "ordered" });
        expect(screen.queryByRole("radiogroup", { name: "Status Pesanan Pembelian" })).toBeNull();
        expect(statusSelect().textContent).toBe("Dipesan");
        fireEvent.keyDown(statusSelect(), { key: "Enter" });
        const options = await screen.findAllByRole("option");
        expect(options.map((option) => option.textContent)).toEqual(["Dipesan", "Sebagian Diterima", "Diterima"]);
    });

    test.each(["draft", "waiting_approval", "revision", "cancelled"])("the tab %s has no status filter", (tab) => {
        renderList({ tab });
        expect(screen.queryByRole("radiogroup", { name: "Status Pesanan Pembelian" })).toBeNull();
        expect(screen.queryByRole("combobox", { name: "Status penerimaan" })).toBeNull();
    });

    test("AC20: the filter RECEIVED goes to the query", () => {
        renderList({ tab: "ordered", status: "RECEIVED" });
        expect(linesFeedMock.mock.calls.at(-1)?.[0]).toMatchObject({ status: "RECEIVED" });
        expect(statusSelect().textContent).toBe("Diterima");
    });

    test("AC20: picking Diterima goes to the URL with the tab", async () => {
        renderList({ tab: "ordered" });
        fireEvent.keyDown(statusSelect(), { key: "Enter" });
        const options = await screen.findAllByRole("option");
        fireEvent.keyDown(options[2]!, { key: "Enter" });
        expect(patchSearchMock).toHaveBeenCalledWith({ tab: "ordered", status: "RECEIVED", scope: undefined });
    });
});

describe("empty states per tab (ui.md → States, AC36)", () => {
    test.each([
        ["draft", "Belum ada draft PO"],
        ["waiting_approval", "Tidak ada PO menunggu persetujuan"],
        ["revision", "Tidak ada PO yang perlu direvisi"],
        ["ordered", "Belum ada item PO berstatus Dipesan"],
        ["cancelled", "Tidak ada PO yang dibatalkan"],
    ])("the tab %s says: %s", (tab, text) => {
        mockEmpty = true;
        renderList({ tab });
        expect(screen.getByText(text)).toBeDefined();
    });

    test("the empty Draft tab offers Buat PO to a user with the write key", () => {
        mockEmpty = true;
        renderList({ tab: "draft" });
        fireEvent.click(within(screen.getByText("Belum ada draft PO").closest("div")!.parentElement!).getByRole("button", { name: "Buat PO" }));
        expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/new", search: { category: "LOCAL" } });
    });

    test("the empty Draft tab offers no Buat PO without the write key", () => {
        hold(PERMISSIONS.purchase.localRead);
        mockEmpty = true;
        renderList({ tab: "draft" });
        expect(screen.queryByRole("button", { name: "Buat PO" })).toBeNull();
    });

    test("a search with no hit says Tidak ada PO yang cocok, and Reset filter clears the filters", () => {
        mockEmpty = true;
        renderList({ tab: "cancelled", supplier_slug: "sup-a" });
        expect(screen.getByText("Tidak ada PO yang cocok")).toBeDefined();
        expect(screen.queryByText("Tidak ada PO yang dibatalkan")).toBeNull();
        fireEvent.click(screen.getAllByRole("button", { name: "Reset filter" })[0]!);
        // The paging key never reaches the URL patch (FD04), so the patch carries the cleared filters only.
        expect(patchSearchMock).toHaveBeenCalledWith(expect.objectContaining({ supplier_slug: undefined, po_month: undefined, po_year: undefined }));
    });
});

describe("one category at a time (AC30, bugfix 2026-12-02)", () => {
    test("there is no Semua kategori; the switch shows only with several readable categories", () => {
        renderList({});
        expect(screen.queryByRole("radiogroup", { name: "Kategori PO" })).toBeNull();
        expect(screen.getByText("Lokal")).toBeDefined();
        cleanup();
        heldPermissions.add(PERMISSIONS.purchase.importRead);
        renderList({});
        expect(screen.queryByRole("radio", { name: "Semua kategori" })).toBeNull();
        expect(screen.getByRole("radio", { name: "Impor", checked: true })).toBeDefined();
        fireEvent.click(screen.getByRole("radio", { name: "Lokal" }));
        expect(patchSearchMock).toHaveBeenCalledWith({ category: "LOCAL" });
    });

    test("the chosen category scopes the feed", () => {
        heldPermissions.add(PERMISSIONS.purchase.importRead);
        renderList({ category: "LOCAL", tab: "draft" });
        expect(feedMock.mock.calls.at(-1)?.[0]).toMatchObject({ tab: "draft", category: "LOCAL" });
    });

    test("every tab sends the category, also without one in the URL", () => {
        heldPermissions.add(PERMISSIONS.purchase.importRead);
        renderList({ tab: "ordered" });
        expect(linesFeedMock.mock.calls.at(-1)?.[0]).toMatchObject({ status: "ORDERED", category: "IMPORT" });
    });

    test("category tabs show only readable categories", () => {
        heldPermissions.add(PERMISSIONS.purchase.importRead);
        renderList({ category: "LOCAL" });
        expect(screen.getByRole("radio", { name: "Lokal" })).toBeDefined();
        expect(screen.getByRole("radio", { name: "Impor" })).toBeDefined();
        expect(screen.queryByRole("radio", { name: "Fragrance" })).toBeNull();
    });

    test("a Forecast key gives no category", () => {
        hold(PERMISSIONS.forecastRm.submit, PERMISSIONS.forecastRm.approve);
        renderList({});
        expect(screen.queryByRole("radio")).toBeNull();
        expect(feedMock).not.toHaveBeenCalled();
    });

    test("changing the category patches only the category", () => {
        heldPermissions.add(PERMISSIONS.purchase.importRead);
        renderList({ category: "IMPORT", tab: "ordered", search: "bahan" });
        expect(screen.getByRole("tab", { name: "Ordered" }).getAttribute("aria-selected")).toBe("true");
        fireEvent.click(screen.getByRole("radio", { name: "Lokal" }));
        expect(patchSearchMock).toHaveBeenCalledTimes(1);
        expect(patchSearchMock.mock.calls[0]?.[0]).toEqual({ category: "LOCAL" });
    });
});

describe("Buat PO opens the manual PO only (BR1, AC1)", () => {
    test.each([
        ["supplier:read", PERMISSIONS.supplier.read],
        ["master:charge_category:read", PERMISSIONS.master.chargeCategoryRead],
        ["purchase:po:local:write", PERMISSIONS.purchase.localWrite],
    ])("without %s there is no Buat PO", (_, missing) => {
        heldPermissions.delete(missing);
        renderList({});
        expect(screen.queryByRole("button", { name: "Buat PO" })).toBeNull();
    });

    test("a Role without warehouse:read still gets Buat PO (BR17: Purchasing needs no Warehouse key)", () => {
        expect(heldPermissions.has(PERMISSIONS.warehouse.read)).toBe(false);
        renderList({});
        expect(screen.getByRole("button", { name: "Buat PO" })).toBeDefined();
    });

    test("AC1: a buyer with write, read, and a removed candidate key sees no menu: Buat PO opens /purchase/po/new", async () => {
        // Removed key (T37); a session from before the release can still hold it.
        heldPermissions.add("purchase:po:local:candidate-approve");
        renderList({});
        fireEvent.click(screen.getByRole("button", { name: "Buat PO" }));
        expect(screen.queryByRole("menuitem")).toBeNull();
        expect(screen.queryByText("Buat PO dari WO")).toBeNull();
        expect(screen.queryByText("Buat PO Manual")).toBeNull();
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/new", search: { category: "LOCAL" } }));
    });

    test("with several draft categories, Buat PO uses the active category without a question", async () => {
        for (const permission of [PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importWrite]) heldPermissions.add(permission);
        renderList({});
        fireEvent.click(screen.getByRole("button", { name: "Buat PO" }));
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/new", search: { category: "IMPORT" } }));
        expect(screen.queryByRole("dialog", { name: "Pilih kategori PO" })).toBeNull();
    });

    test("an active category the user may only read asks the category, and the pick opens the wizard", async () => {
        heldPermissions.add(PERMISSIONS.purchase.importRead);
        renderList({ category: "IMPORT" });
        fireEvent.click(screen.getByRole("button", { name: "Buat PO" }));
        expect(await screen.findByRole("dialog", { name: "Pilih kategori PO" })).toBeDefined();
        expect(navigateMock).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Lokal" }));
        expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/new", search: { category: "LOCAL" } });
    });

    test("a filter on a category the user may only read does not pick another one silently", async () => {
        for (const permission of [PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.fragranceWrite]) heldPermissions.add(permission);
        renderList({ category: "IMPORT", tab: "draft" });
        fireEvent.click(screen.getByRole("button", { name: "Buat PO" }));
        expect(await screen.findByRole("dialog", { name: "Pilih kategori PO" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Impor" })).toBeNull();
        expect(navigateMock).not.toHaveBeenCalled();
    });

    test("Buat PO uses the selected category when the user can draft in it", async () => {
        for (const permission of [PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importWrite]) heldPermissions.add(permission);
        renderList({ category: "IMPORT" });
        fireEvent.click(screen.getByRole("button", { name: "Buat PO" }));
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/new", search: { category: "IMPORT" } }));
    });
});

describe("per-item view rows and count", () => {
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
        renderList({ tab: "ordered" });
        expect(screen.getByRole("cell", { name: /Bergamot/ })).toBeDefined();
        expect(screen.getByRole("heading", { name: "Item PO (1)" })).toBeDefined();
        const count = screen.getByText((_, element) => element?.textContent === "Menampilkan 1 dari 1", { selector: "p" });
        expect(count.getAttribute("aria-live")).toBe("polite");
    });

    test("filter controls share compact and touch heights with a primary active view", () => {
        renderList({ tab: "cancelled" });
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
        cleanup();
        renderList({ tab: "ordered" });
        const status = screen.getByRole("combobox", { name: "Status penerimaan" });
        expect(status.textContent).toBe("Dipesan");
        expect(status.className).toContain("pointer-coarse:data-[size=default]:h-11");
    });

    test("lifecycle view controls are in the filter bar", () => {
        // The item table renders the column settings only when it has rows.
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
        renderList({ tab: "ordered" });
        const bar = screen.getByLabelText("Cari Pesanan Pembelian (PO)").closest("[data-filter-bar]");
        expect(bar?.contains(screen.getByRole("combobox", { name: "Status penerimaan" }))).toBe(true);
        expect(bar?.contains(screen.getByRole("button", { name: "Kolom" }))).toBe(true);
        expect(screen.getByRole("tabpanel", { name: "Ordered" }).contains(bar)).toBe(true);
    });

    test.each(["po", "item"] as const)("Ordered has no view toggle and lists items, also with the stored choice %s", (stored) => {
        const store = createStore();
        store.set(currentUserAtom, {
            id: "u-view", email: "u-view@test.local", status: "ACTIVE", role: "STAFF", permissions: [],
            profile: { first_name: "A", last_name: null, photo: null },
        });
        writePurchaseOrderViewMode("u-view", stored);
        render(
            <Provider store={store}>
                <PurchaseOrderListPage search={parsePurchaseOrderListSearch({ tab: "ordered" })} onPatchSearch={patchSearchMock} />
            </Provider>,
        );
        expect(screen.queryByRole("group", { name: /tampilan daftar/i })).toBeNull();
        expect(screen.getByRole("combobox", { name: "Status penerimaan" })).toBeDefined();
        expect(screen.getByRole("heading", { name: "Item PO (0)" })).toBeDefined();
        expect(feedMock).not.toHaveBeenCalled();
        const query = linesFeedMock.mock.calls.at(-1)?.[0] as Record<string, unknown>;
        expect(query).toMatchObject({ status: "ORDERED" });
        expect(query).not.toHaveProperty("page");
        expect(query).not.toHaveProperty("take");
        expect(readPurchaseOrderViewMode("u-view")).toBe(stored);
        window.localStorage.clear();
    });

    test("Cancelled keeps the choice Per PO and Per Item", () => {
        renderList({ tab: "cancelled" });
        expect(screen.getByRole("button", { name: "Per PO" }).getAttribute("aria-pressed")).toBe("true");
        expect(feedMock.mock.calls.at(-1)?.[0]).toMatchObject({ tab: "cancelled" });
        fireEvent.click(screen.getByRole("button", { name: "Per Item" }));
        expect(linesFeedMock.mock.calls.at(-1)?.[0]).toMatchObject({ status: "CANCELLED" });
    });

    test("the tabs Draft, Waiting Approval, and Revision have no view toggle", () => {
        for (const tab of ["draft", "waiting_approval", "revision"]) {
            renderList({ tab });
            expect(screen.queryByRole("button", { name: /per item/i })).toBeNull();
            cleanup();
        }
    });

    test("Ordered lets the buyer pick one of three statuses for the per-item query, without Semua", async () => {
        renderList({ status: "PARTIALLY_RECEIVED" });
        expect(linesFeedMock.mock.calls.at(-1)?.[0]).toMatchObject({ status: "PARTIALLY_RECEIVED" });
        expect(screen.queryByRole("radio", { name: "Semua" })).toBeNull();
        const status = screen.getByRole("combobox", { name: "Status penerimaan" });
        expect(status.textContent).toBe("Sebagian Diterima");
        fireEvent.keyDown(status, { key: "Enter" });
        const options = await screen.findAllByRole("option");
        expect(options.map((option) => option.textContent)).toEqual(["Dipesan", "Sebagian Diterima", "Diterima"]);
        fireEvent.keyDown(options[0], { key: "Enter" });
        expect(patchSearchMock).toHaveBeenCalledWith({ tab: "ordered", status: "ORDERED", scope: undefined });
    });

    test("the empty per-item state names the status in Indonesian, not as an enum value", () => {
        renderList({ status: "RECEIVED" });
        expect(screen.getByText("Belum ada item PO berstatus Diterima")).toBeDefined();
        cleanup();
        renderList({ status: "PARTIALLY_RECEIVED" });
        expect(screen.getByText("Belum ada item PO berstatus Sebagian Diterima")).toBeDefined();
        cleanup();
        renderList({ tab: "cancelled" });
        fireEvent.click(screen.getByRole("button", { name: /per item/i }));
        expect(screen.queryByRole("combobox", { name: "Status penerimaan" })).toBeNull();
        expect(screen.getByRole("heading", { name: "Item PO (0)" })).toBeDefined();
        expect(screen.getByText("Belum ada item PO berstatus Dibatalkan")).toBeDefined();
    });
});

describe("empty item list: nothing yet or no filter hit (DS-G06)", () => {
    test.each([
        [{ tab: "ordered" }, "Belum ada item PO berstatus Dipesan"],
        [{ tab: "ordered", status: "RECEIVED" }, "Belum ada item PO berstatus Diterima"],
    ] as const)("without a filter %o says %s, with no hint and no Reset filter", (search, title) => {
        renderList(search);
        expect(screen.getByText(title)).toBeDefined();
        expect(screen.queryByText("Sesuaikan filter atau pencarian.")).toBeNull();
        expect(screen.queryByRole("button", { name: "Reset filter" })).toBeNull();
    });

    test("a filter with no hit says Tidak ada item PO yang cocok, and Reset filter clears the filters", () => {
        renderList({ tab: "ordered", supplier_slug: "sup-a" });
        expect(screen.getByText("Tidak ada item PO yang cocok")).toBeDefined();
        expect(screen.queryByText("Belum ada item PO berstatus Dipesan")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Reset filter" }));
        expect(patchSearchMock).toHaveBeenCalledWith(expect.objectContaining({ supplier_slug: undefined, po_month: undefined, po_year: undefined }));
    });

    test("the Cancelled item view has the same filtered empty state", () => {
        renderList({ tab: "cancelled", supplier_slug: "sup-a" });
        fireEvent.click(screen.getByRole("button", { name: "Per Item" }));
        expect(screen.getByText("Tidak ada item PO yang cocok")).toBeDefined();
        expect(screen.getByRole("button", { name: "Reset filter" })).toBeDefined();
    });
});

describe("draft search state (AC29)", () => {
    test("typing in the draft search patches only `search`", async () => {
        renderList({ tab: "draft" });
        fireEvent.change(screen.getByLabelText("Cari Draf PO"), { target: { value: "draf-a" } });
        await vi.waitFor(() => expect(patchSearchMock.mock.calls.map(([patch]) => Object.keys(patch).sort())).toContainEqual(["search"]), { timeout: 2000 });
    });

    test("the input shows its own value from the URL", () => {
        renderList({ tab: "draft", search: "draf-a" });
        expect((screen.getByLabelText("Cari Draf PO") as HTMLInputElement).value).toBe("draf-a");
    });
});

// PU3 T51 (BR6, ui.md U17): with the approval setting off, the toolbar of selected drafts shows the single-publish hint.
describe("bulk toolbar hint with the approval setting off (BR6)", () => {
    const HINT = "Terbitkan satu per satu dengan Dokumen PO TTD CSCO";
    const selectAll = () => {
        for (const box of within(document.querySelector<HTMLElement>(".grid.gap-3")!).getAllByRole("checkbox").slice(0, 2)) fireEvent.click(box);
    };
    const setup = () => {
        heldPermissions.add("purchase:po:local:order");
        mockRows = [row("d1", "DRAFT"), row("d2", "DRAFT")];
        renderList({ tab: "draft" });
        selectAll();
    };

    test("shows the hint beside 'Ajukan Persetujuan (n)' when the setting is off", () => {
        policyOff = true;
        setup();
        expect(screen.getAllByRole("button", { name: "Ajukan Persetujuan (2)" }).length).toBeGreaterThan(0);
        expect(screen.getAllByText(HINT).length).toBeGreaterThan(0);
    });

    test("shows no hint while the setting is on or not loaded", () => {
        setup();
        expect(screen.getAllByRole("button", { name: "Ajukan Persetujuan (2)" }).length).toBeGreaterThan(0);
        expect(screen.queryByText(HINT)).toBeNull();
    });
});

// PU2 T17 (draft-flexibility ui.md → PO list): "Gabungkan (n)" for the selected rows of the tabs Draft and Revision.
describe("Gabungkan (n) toolbar action (AC10, AC12)", () => {
    const draftRow = (slug: string, supplierSlug = "sup-a") => ({ ...row(slug, "DRAFT"), supplier: { slug: supplierSlug, code: supplierSlug.toUpperCase(), name: `Supplier ${supplierSlug}` } });
    const rowsOf = (count: number, supplierOf: (index: number) => string = () => "sup-a") =>
        Array.from({ length: count }, (_, index) => draftRow(`dpo-${index + 1}`, supplierOf(index)));
    // The cards share the selection with the table, so one set of checkboxes is enough.
    const select = (count: number) => {
        const boxes = within(document.querySelector<HTMLElement>(".grid.gap-3")!).getAllByRole("checkbox");
        for (const box of boxes.slice(0, count)) fireEvent.click(box);
    };
    const mergeButtons = () => screen.queryAllByRole("button", { name: /^Gabungkan \(\d+\)$/ });

    test("AC10, AC17: three drafts of one supplier give 'Gabungkan (3)' that opens the panel with the slugs in list order", () => {
        mockRows = rowsOf(3);
        renderList({ tab: "draft" });
        select(3);
        fireEvent.click(mergeButtons()[0]!);
        expect(JSON.parse(screen.getByTestId("panel").textContent!)).toEqual({ kind: "merge", slugs: ["dpo-1", "dpo-2", "dpo-3"] });
    });

    test("the action also shows on the tab Revision", () => {
        mockRows = rowsOf(2);
        renderList({ tab: "revision" });
        select(2);
        expect(mergeButtons().length).toBeGreaterThan(0);
    });

    test("one selected row has no merge action", () => {
        mockRows = rowsOf(3);
        renderList({ tab: "draft" });
        select(1);
        expect(mergeButtons()).toHaveLength(0);
    });

    test("AC12: rows of two suppliers disable the action with 'Pilih draft dari satu supplier'", () => {
        mockRows = rowsOf(2, (index) => (index === 0 ? "sup-a" : "sup-b"));
        renderList({ tab: "draft" });
        select(2);
        const button = screen.getAllByRole("button", { name: "Gabungkan (2)" })[0]!;
        expect(button.hasAttribute("disabled")).toBe(true);
        expect(screen.getAllByText("Pilih draft dari satu supplier").length).toBeGreaterThan(0);
    });

    test("more than 10 rows disable the action with 'Pilih maksimal 10 draft'", () => {
        mockRows = rowsOf(11);
        renderList({ tab: "draft" });
        select(11);
        expect(screen.getAllByRole("button", { name: "Gabungkan (11)" })[0]!.hasAttribute("disabled")).toBe(true);
        expect(screen.getAllByText("Pilih maksimal 10 draft").length).toBeGreaterThan(0);
    });

    test("without the write key of the category the action is absent", () => {
        heldPermissions.delete("purchase:po:local:write");
        mockRows = rowsOf(3);
        renderList({ tab: "draft" });
        select(3);
        expect(mergeButtons()).toHaveLength(0);
    });
});

describe("items of a PO in the table", () => {
    const tableButton = (container: HTMLElement) => within(container.querySelector("table")!).getByRole("button", { name: "Lihat 1 item PO PO-a" });

    test.each(["draft", "waiting_approval", "revision"])("the tab %s opens them below the row", (tab) => {
        const { container } = renderList({ tab });
        expect(tableButton(container).getAttribute("aria-haspopup")).toBeNull();
        fireEvent.click(tableButton(container));
        expect(tableButton(container).getAttribute("aria-expanded")).toBe("true");
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    test("the tab cancelled keeps the dialog", () => {
        const { container } = renderList({ tab: "cancelled" });
        fireEvent.click(tableButton(container));
        expect(screen.getByRole("dialog", { name: "Item PO PO-a" })).toBeDefined();
    });
});
