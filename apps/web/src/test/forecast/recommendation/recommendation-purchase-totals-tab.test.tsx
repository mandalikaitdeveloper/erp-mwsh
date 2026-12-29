// @vitest-environment jsdom
// T48, BR18, AC33: the tab "Total Pembelian" of the unit panel shows the purchase totals of the WOs of the unit.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach } from "vitest";

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: api.apiFetch }));

const permission = vi.hoisted(() => ({ keys: new Set<string>() }));
vi.mock("@/features/auth/use.permissions", () => {
    const has = (key: string) => permission.keys.has(key);
    return { usePermissions: () => ({ has, hasAny: (keys: string[]) => keys.some(has), hasAll: (keys: string[]) => keys.every(has) }) };
});
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));

import { RecommendationUnitTabs } from "@/features/forecast/recommendation/components/recommendation-unit-tabs";
import { RecommendationPurchaseTotalsTab } from "@/features/forecast/recommendation/components/recommendation-purchase-totals-tab";
import { ITEM_A, ITEM_B, RM_UNIT } from "./unit-panel.fixtures";

const TOTALS_PATH = "/forecast/recommendation/unit/purchase-totals";
const row = (id: number, overrides: Record<string, unknown> = {}) => ({
    work_order_id: id, item_id: ITEM_A, sku: "RM-001", name: "Bibit Melati", status: "APPROVED",
    quantity: 100, allocated_qty: 40, remaining_qty: 60, unit_name: "KG", ...overrides,
});
const page = (items: ReturnType<typeof row>[], total = items.length, pageNo = 1) => ({
    items, total, page: pageNo, take: 20, summary: { wo_count: total, fully_allocated_count: 1, open_count: 2 },
});
const totalsCalls = () => api.apiFetch.mock.calls.filter(([path]) => path === TOTALS_PATH);

function renderTab() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={client}><RecommendationPurchaseTotalsTab unit={RM_UNIT} /></QueryClientProvider>);
}

beforeEach(() => {
    api.apiFetch.mockReset();
    permission.keys = new Set(["forecast:rm:read", "forecast:rm:submit"]);
});
afterEach(cleanup);

describe("tab Total Pembelian (AC33, BR18)", () => {
    test("AC33: 3 WO rows show quantity, allocated qty, and remaining qty, with the summary line", async () => {
        api.apiFetch.mockResolvedValue(page([
            row(1), row(2, { item_id: ITEM_B, sku: "RM-002", name: "Tutup", quantity: 50, allocated_qty: 50, remaining_qty: 0 }), row(3, { quantity: 30, allocated_qty: 0, remaining_qty: 30 }),
        ]));
        renderTab();

        const first = (await screen.findAllByText("Bibit Melati"))[0]!.closest("tr") as HTMLElement;
        expect(screen.getAllByRole("row")).toHaveLength(4); // header + 3 WO
        const text = first.textContent ?? "";
        expect(text).toContain("RM-001");
        expect(text).toContain("100");
        expect(text).toContain("40");
        expect(text).toContain("60");
        expect(text).toContain("KG");
        const summary = screen.getByText("3 WO").parentElement as HTMLElement;
        expect(summary.textContent).toContain("1 teralokasi penuh");
        expect(summary.textContent).toContain("2 masih terbuka");
        expect(totalsCalls()[0]?.[1]).toEqual({ searchParams: { ...RM_UNIT, page: 1, take: 20 } });
    });

    // transaction-control BR11, BR14 (AC17, AC20b): the column "Status PO".
    test("AC20b: the column Status PO shows the linked PO numbers, the draft adjustment, and the return with its reason, actor, and time", async () => {
        api.apiFetch.mockResolvedValue(page([
            row(10, { po_state: "LINKED", linked_po_numbers: ["PO-0012", "PO-0013"] }),
            row(11, { po_state: "DRAFT_ADJUST" }),
            row(12, { po_state: "RETURNED", returned: { reason: "Qty berubah", actor_name: "Dewi Purchase", at: "2026-12-29T03:15:00.000Z", po_label: "PO-0014" } }),
            row(13, { po_state: null }),
            row(14),
        ]));
        renderTab();

        await screen.findByRole("columnheader", { name: "Status PO" });
        const cells = (id: number) => (screen.getAllByRole("row").find((tr) => tr.firstElementChild?.textContent === String(id)) as HTMLElement).lastElementChild as HTMLElement;
        expect(cells(10).textContent).toContain("Terhubung ke PO");
        expect(cells(10).textContent).toContain("PO-0012, PO-0013");
        expect(cells(11).textContent).toBe("Draft PO akan disesuaikan");
        const returned = cells(12).textContent ?? "";
        expect(returned).toContain("Dikembalikan Purchase");
        expect(returned).toContain("Qty berubah");
        expect(returned).toContain("Dewi Purchase");
        expect(returned).toMatch(/2026|29/);
        expect(cells(13).textContent).toBe("");
        expect(cells(14).textContent).toBe("");
    });

    test("a Manager SC (approve key, no submit key) reads the same rows and summary", async () => {
        permission.keys = new Set(["forecast:rm:read", "forecast:rm:approve"]);
        api.apiFetch.mockResolvedValue(page([row(1)]));
        renderTab();
        expect(await screen.findByText("Bibit Melati")).toBeTruthy();
        expect(screen.getByText(/1 WO/)).toBeTruthy();
    });

    test("empty: the text of ui.md", async () => {
        api.apiFetch.mockResolvedValue(page([]));
        renderTab();
        expect(await screen.findByText("Belum ada WO yang disetujui atau dialokasikan")).toBeTruthy();
    });

    test("loading: skeleton rows", () => {
        api.apiFetch.mockImplementation(() => new Promise(() => {}));
        renderTab();
        expect(screen.getByLabelText("Memuat Total Pembelian").getAttribute("aria-busy")).toBe("true");
    });

    test("error: an Alert with Coba Lagi that reads again", async () => {
        api.apiFetch.mockRejectedValueOnce(new Error("gagal")).mockResolvedValue(page([]));
        renderTab();
        expect(await screen.findByText("Total Pembelian tidak dapat dimuat")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        expect(await screen.findByText("Belum ada WO yang disetujui atau dialokasikan")).toBeTruthy();
    });

    test("paged: Muat lebih banyak appends page 2 and disappears at the end", async () => {
        const first = Array.from({ length: 20 }, (_, index) => row(index + 1, { name: `Item ${index + 1}` }));
        api.apiFetch.mockImplementation(async (_path: string, options?: { searchParams?: { page?: number } }) =>
            options?.searchParams?.page === 2 ? page([row(21, { name: "Item 21" })], 21, 2) : page(first, 21));
        renderTab();
        await screen.findByText("Item 1");
        fireEvent.click(screen.getByRole("button", { name: "Muat lebih banyak" }));
        expect(await screen.findByText("Item 21")).toBeTruthy();
        expect(screen.getByText("Item 1")).toBeTruthy();
        await waitFor(() => expect(screen.queryByRole("button", { name: "Muat lebih banyak" })).toBeNull());
        expect(totalsCalls().at(-1)?.[1]).toEqual({ searchParams: { ...RM_UNIT, page: 2, take: 20 } });
    });
});

describe("the tab in the unit tabs (FS01: UX only, the API decides)", () => {
    const renderTabs = () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        return render(<QueryClientProvider client={client}><RecommendationUnitTabs unit={RM_UNIT} /></QueryClientProvider>);
    };
    beforeEach(() => { api.apiFetch.mockResolvedValue(page([row(1)])); });

    test.each([["forecast:rm:submit"], ["forecast:rm:approve"]])("%s shows the tab, and it reads nothing until it opens", async (key) => {
        permission.keys = new Set(["forecast:rm:read", key]);
        renderTabs();
        expect(screen.getByRole("tab", { name: "Total Pembelian" })).toBeTruthy();
        await waitFor(() => expect(api.apiFetch).toHaveBeenCalled());
        expect(totalsCalls()).toHaveLength(0);
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Total Pembelian" }), { button: 0, ctrlKey: false });
        expect(await screen.findByText("Bibit Melati")).toBeTruthy();
    });

    test("a reader without submit and approve keys sees no tab", async () => {
        permission.keys = new Set(["forecast:rm:read"]);
        renderTabs();
        await waitFor(() => expect(api.apiFetch).toHaveBeenCalled());
        expect(screen.queryByRole("tab", { name: "Total Pembelian" })).toBeNull();
        expect(totalsCalls()).toHaveLength(0);
    });
});

test("RM describes quantities in POs without implying goods have arrived", async () => {
    api.apiFetch.mockResolvedValue(page([row(1), row(2), row(3)]));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><RecommendationUnitTabs unit={RM_UNIT} responsive /></QueryClientProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Pembelian per WO" }));
    expect(await screen.findByText(/1 seluruhnya masuk PO/)).toBeTruthy();
    expect(screen.getByText(/2 masih ada sisa/)).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Kebutuhan" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Masuk PO" })).toBeTruthy();
    expect(screen.getAllByText("Disetujui")).toHaveLength(3);
});
