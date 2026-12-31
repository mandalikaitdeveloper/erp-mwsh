// @vitest-environment jsdom
import { beforeEach, describe, test, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PurchaseOrderListTable } from "@/features/purchase/po/components/po-list-table";
import { PurchaseOrderListCard } from "@/features/purchase/po/components/po-list-card";
import { detail } from "@/features/purchase/po/po.service";
import { WO_SINGLE_APPROVAL_FIELDS } from "../fixtures";

vi.mock("@/features/purchase/po/po.service", () => ({ detail: vi.fn() }));

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to }: { children: ReactNode; to?: string }) => (
        <a data-to={to}>{children}</a>
    ),
}));
let canRead = true;
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => canRead, hasAll: () => canRead }) }));

const basePo = {
    ...WO_SINGLE_APPROVAL_FIELDS,
    slug: "po-a",
    po_number: "PO-202608-0001",
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    category: "LOCAL" as const,
    source: "MANUAL" as const,
    status: "ORDERED" as const,
    version: 2,
    po_date: new Date("2026-08-11T00:00:00.000Z"),
    expected_delivery_date: null,
    notes: null,
    ordered_by: "a@test.local",
    ordered_at: new Date("2026-08-11T00:00:00.000Z"),
    cancelled_by: null,
    cancelled_at: null,
    created_by: "a@test.local",
    updated_by: "a@test.local",
    created_at: new Date("2026-08-11T00:00:00.000Z"),
    updated_at: new Date("2026-08-11T00:00:00.000Z"),
    item_count: 2,
    ordered_qty: 100,
    net_received_qty: 40,
    missing_qty: 0,
    cancelled_qty: 0,
    open_qty: 60,
    receipts: [],
    timeline: [],
};

const idrPo: ResponsePurchaseOrderDTO = {
    ...basePo,
    currency: "IDR",
    exchange_rate: 1,
    exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false,
    total_amount: 1_000,
    total_amount_idr: 1_000, supplier_payable_amount: 1_000, supplier_payable_amount_idr: 1_000,
    subtotal_amount: 1_000,
    subtotal_amount_idr: 1_000,
    payment_status: "UNPAID",
};

const usdPo: ResponsePurchaseOrderDTO = {
    ...basePo,
    slug: "po-usd",
    po_number: "PO-202608-0002",
    currency: "USD",
    exchange_rate: 16_250,
    exchange_rate_date: new Date("2026-08-10T00:00:00.000Z"), exchange_rate_history_id: null, rate_locked: false,
    total_amount: 1_000,
    total_amount_idr: 16_250_000, supplier_payable_amount: 1_000, supplier_payable_amount_idr: 16_250_000,
    subtotal_amount: 1_000,
    subtotal_amount_idr: 16_250_000,
    payment_status: "UNPAID",
};

const poItems = (...names: string[]) => names.map((name, index) => ({
    slug: `item-${name}`, item: { id: `00000000-0000-4000-8000-00000000000${index}`, sku: `RM-${index}`, name, type: "RM" as const }, unit: { id: 11, name: "Pcs" },
    item_unit: { id: 11, name: "Pcs" }, item_unit_ratio: { n: "1", d: "1" }, item_unit_qty: 50, unit_locked: false,
    ordered_qty: 50, net_received_qty: 20, missing_qty: 0, cancelled_qty: 0, open_qty: 30,
    manual_qty: 50, unit_price: 10, unit_price_idr: 10, line_total: 500, line_total_idr: 500,
    expected_delivery_date: null, estimated_arrival_date: null, notes: null, override_reason: null, allocations: [],
}));

describe("PurchaseOrderListTable", () => {
    test("keeps the endpoint order for PO numbers", () => {
        const numbers = ["FOM03122026-027", "POI20261203001", "POL20261203001", "POL20261204001"];
        const rows = numbers.map((po_number, index) => ({ ...idrPo, slug: `po-${index}`, po_number }));
        const { container } = render(<PurchaseOrderListTable rows={rows} total={4} page={1} pageSize={25} onPageChange={() => {}} onPageSizeChange={() => {}} />);
        const shown = [...container.querySelectorAll("tbody tr")].map((row) => numbers.find((number) => row.textContent?.includes(number)));
        expect(shown).toEqual(numbers);
    });
    test("keeps a nonalphabetical endpoint order without client sorting", () => {
        const numbers = ["POL20261204001", "FOM03122026-027", "POL20261203001", "POI20261203001"];
        const rows = numbers.map((po_number, index) => ({ ...idrPo, slug: `po-${index}`, po_number }));
        const { container } = render(<PurchaseOrderListTable rows={rows} total={4} page={1} pageSize={25} onPageChange={() => {}} onPageSizeChange={() => {}} />);
        const shown = [...container.querySelectorAll("tbody tr")].map((row) => numbers.find((number) => row.textContent?.includes(number)));
        expect(shown).toEqual(numbers);
    });
    test("loads the selected PO items only when its item dialog is opened", async () => {
        vi.mocked(detail).mockResolvedValue({
            ...idrPo,
            items: poItems("RM A", "RM B"),
        });
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(
            <QueryClientProvider client={queryClient}>
                <PurchaseOrderListTable rows={[idrPo]} total={1} page={1} pageSize={25} onPageChange={() => {}} onPageSizeChange={() => {}} />
            </QueryClientProvider>,
        );
        expect(detail).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Lihat 2 item PO PO-202608-0001" }));
        await waitFor(() => expect(screen.getByText("RM A")).toBeDefined());
        expect(screen.getByText("RM B")).toBeDefined();
        expect(detail).toHaveBeenCalledWith("po-a");
        expect(screen.getByRole("columnheader", { name: "Open" })).toBeDefined();
        queryClient.clear();
    });

    test("a PO with one item shows the item name on the dialog button; without the name it shows the count", () => {
        const one = { ...idrPo, item_count: 1 };
        render(
            <PurchaseOrderListTable
                rows={[{ ...one, single_item_name: "Botol 30 ml" }, { ...one, slug: "po-b", po_number: "PO-202608-0002" }]}
                total={2} page={1} pageSize={25} onPageChange={() => {}} onPageSizeChange={() => {}}
            />,
        );
        expect(screen.getByRole("button", { name: "Lihat 1 item PO PO-202608-0001: Botol 30 ml" }).textContent).toBe("Botol 30 ml");
        expect(screen.getByRole("button", { name: "Lihat 1 item PO PO-202608-0002" }).textContent).toBe("1 item");
    });

    test("numeric columns align right and the PO number is the bold first data column (DS-G02, DS-G03)", () => {
        const { container } = render(
            <PurchaseOrderListTable rows={[idrPo]} total={1} page={1} pageSize={25} onPageChange={() => {}} onPageSizeChange={() => {}} />,
        );
        const cells = [...container.querySelectorAll("tbody tr:first-child td")];
        const first = cells.find((cell) => cell.textContent?.includes("PO-202608-0001"));
        // The identifier is the first data column: only a row-selection cell may come before it.
        expect(cells.slice(0, cells.indexOf(first!)).every((cell) => (cell.textContent ?? "").trim() === "")).toBe(true);
        const numeric = ["100", "40", "60"].map((value) => screen.getAllByText(value).find((node) => node.closest("td")));
        for (const node of numeric) expect(node?.className).toMatch(/text-right/);
        const total = screen.getByText("Rp1.000");
        expect(total.closest("div")?.className).toMatch(/text-right/);
        expect(total.className).toContain("tabular-nums");
    });

    test("shows currency-aware totals", () => {
        render(
            <PurchaseOrderListTable
                rows={[usdPo, idrPo]}
                total={2}
                page={1}
                pageSize={25}
                onPageChange={() => {}}
                onPageSizeChange={() => {}}
            />,
        );

        expect(screen.getByText("$1.000,00")).toBeDefined();
        expect(screen.getByText("Rp16.250.000")).toBeDefined();
        expect(screen.getByText("Rp1.000")).toBeDefined();
    });

    test("marks a draft that still has open approval corrections", () => {
        render(
            <PurchaseOrderListTable
                rows={[{ ...idrPo, status: "DRAFT", correction_requested: true }]}
                total={1}
                page={1}
                pageSize={25}
                onPageChange={() => {}}
                onPageSizeChange={() => {}}
            />,
        );

        expect(screen.getByLabelText("PO perlu koreksi")).toBeDefined();
    });
});

describe("PurchaseOrderListTable with item rows (tabs Draft, Waiting Approval, Revision)", () => {
    const draftA: ResponsePurchaseOrderDTO = { ...idrPo, status: "DRAFT" };
    const draftB: ResponsePurchaseOrderDTO = { ...draftA, slug: "po-b", po_number: "PO-202608-0009" };
    const itemsButton = (number: string) => screen.getByRole("button", { name: `Lihat 2 item PO ${number}` });
    const itemsTable = (number: string) => screen.findByRole("table", { name: `Item PO ${number}` });

    function renderRows(selectable = false) {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        return render(
            <QueryClientProvider client={client}>
                <PurchaseOrderListTable expandItems selectable={selectable} rows={[draftA, draftB]} total={2} page={1} pageSize={25} onPageChange={() => {}} onPageSizeChange={() => {}} />
            </QueryClientProvider>,
        );
    }

    beforeEach(() => {
        canRead = true;
        vi.mocked(detail).mockReset();
        vi.mocked(detail).mockImplementation(async (slug) => ({ ...draftA, slug, items: poItems(`RM ${slug}`) }));
    });

    test("opens the items below their own row, without a dialog, and closes them again", async () => {
        renderRows();
        const button = itemsButton("PO-202608-0001");
        expect(button.textContent).toBe("2 item");
        expect(button.getAttribute("aria-expanded")).toBe("false");
        expect(detail).not.toHaveBeenCalled();

        fireEvent.click(button);
        const table = await itemsTable("PO-202608-0001");
        expect(within(table).getAllByRole("columnheader").map((head) => head.textContent)).toEqual(["Item", "Estimasi Tiba", "Jumlah Pesan", "Qty Manual", "Harga Satuan", "Subtotal"]);
        expect(within(table).getByText("RM po-a")).toBeDefined();
        expect(button.closest("tr")?.nextElementSibling?.contains(table)).toBe(true);
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(button.getAttribute("aria-expanded")).toBe("true");
        // The list only reads: a draft item has no "Ubah Supplier" here.
        expect(within(table).queryByText("Aksi")).toBeNull();

        fireEvent.click(button);
        expect(screen.queryByRole("table", { name: "Item PO PO-202608-0001" })).toBeNull();
        expect(button.getAttribute("aria-expanded")).toBe("false");
    });

    const totals = (number: string) => {
        const strip = screen.getByRole("group", { name: `Total PO ${number}` });
        const values = within(strip).getAllByRole("definition").map((value) => value.textContent);
        return within(strip).getAllByRole("term").map((term, index) => [term.textContent, values[index]]);
    };

    test("shows the manual quantity with its reason, and the totals with every charge", async () => {
        const charge = { charge_type: "FIXED" as const, category: { slug: "c", name: "Biaya" }, percent_value: null, treatment: "LANDED_COST" as const, billed_by: "SUPPLIER" as const };
        vi.mocked(detail).mockResolvedValue({
            ...draftA,
            items: poItems("RM A").map((line) => ({ ...line, manual_qty: 35, manual_reason: "Stok aman" })),
            subtotal_amount: 1_000_000, supplier_payable_amount: 1_060_000, total_amount: 1_260_000,
            charges: [
                { ...charge, slug: "a", label: "Ongkir", amount: 100_000, amount_idr: 100_000 },
                { ...charge, slug: "b", label: "Diskon", treatment: "DISCOUNT", percent_value: 4, amount: 40_000, amount_idr: 40_000 },
                { ...charge, slug: "c", label: "Forwarder", billed_by: "THIRD_PARTY", amount: 200_000, amount_idr: 200_000 },
            ],
        });
        renderRows();
        fireEvent.click(itemsButton("PO-202608-0001"));
        const table = await itemsTable("PO-202608-0001");
        expect(within(table).getByText("35 Pcs").textContent).toBe("35 PcsStok aman");
        expect(totals("PO-202608-0001")).toEqual([
            ["Subtotal", "Rp1.000.000"],
            ["Ongkir", "Rp100.000"],
            ["Diskon (4%)", "− Rp40.000"],
            ["Tagihan supplier", "Rp1.060.000"],
            ["Forwarder · Pihak ketiga", "Rp200.000"],
            ["Total kas keluar", "Rp1.260.000"],
        ]);
    });

    test("a foreign currency PO shows each total with its IDR value", async () => {
        vi.mocked(detail).mockResolvedValue({ ...usdPo, status: "DRAFT", items: poItems("RM A") });
        renderRows();
        fireEvent.click(itemsButton("PO-202608-0001"));
        await itemsTable("PO-202608-0001");
        expect(totals("PO-202608-0001")).toEqual([
            ["Subtotal", "$1.000,00Rp16.250.000"],
            ["Tagihan supplier", "$1.000,00Rp16.250.000"],
            ["Total kas keluar", "$1.000,00Rp16.250.000"],
        ]);
    });

    test("several rows stay open, with one request per opened row", async () => {
        renderRows();
        fireEvent.click(itemsButton("PO-202608-0001"));
        await itemsTable("PO-202608-0001");
        expect(vi.mocked(detail).mock.calls).toEqual([["po-a"]]);
        fireEvent.click(itemsButton("PO-202608-0009"));
        await itemsTable("PO-202608-0009");
        expect(vi.mocked(detail).mock.calls).toEqual([["po-a"], ["po-b"]]);
        expect(screen.getByRole("table", { name: "Item PO PO-202608-0001" })).toBeDefined();
    });

    test("shows the loading text, then an error that can be retried", async () => {
        vi.mocked(detail).mockRejectedValueOnce(new Error("network"));
        renderRows();
        fireEvent.click(itemsButton("PO-202608-0001"));
        expect(screen.getByRole("status").textContent).toContain("Memuat item PO…");
        expect((await screen.findByRole("alert")).textContent).toContain("Gagal memuat item PO.");
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(await itemsTable("PO-202608-0001")).toBeDefined();
    });

    test("says that a PO has no item", async () => {
        vi.mocked(detail).mockResolvedValue({ ...draftA, items: [] });
        renderRows();
        fireEvent.click(itemsButton("PO-202608-0001"));
        expect(await screen.findByText("Belum ada item pada PO ini.")).toBeDefined();
    });

    test("keeps the row selection while the items open", async () => {
        renderRows(true);
        const checked = () => screen.getAllByRole("checkbox", { name: "Select row" }).map((box) => box.getAttribute("aria-checked"));
        fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[0]!);
        expect(checked()).toEqual(["true", "false"]);
        fireEvent.click(itemsButton("PO-202608-0001"));
        await itemsTable("PO-202608-0001");
        expect(checked()).toEqual(["true", "false"]);
    });

    test("a PO with one item shows the item name on the button, and the button still opens the row", async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const one = { ...draftA, item_count: 1, single_item_name: "Botol 30 ml" };
        render(
            <QueryClientProvider client={client}>
                <PurchaseOrderListTable expandItems rows={[one, draftB]} total={2} page={1} pageSize={25} onPageChange={() => {}} onPageSizeChange={() => {}} />
            </QueryClientProvider>,
        );
        const button = screen.getByRole("button", { name: "Lihat 1 item PO PO-202608-0001: Botol 30 ml" });
        expect(button.textContent).toBe("Botol 30 ml");
        expect(itemsButton("PO-202608-0009").textContent).toBe("2 item");
        fireEvent.click(button);
        expect(await itemsTable("PO-202608-0001")).toBeDefined();
    });

    test("hides the item name without the read key of the category", () => {
        canRead = false;
        render(<PurchaseOrderListTable expandItems rows={[{ ...draftA, item_count: 1, single_item_name: "Botol 30 ml" }]} total={1} page={1} pageSize={25} onPageChange={() => {}} onPageSizeChange={() => {}} />);
        expect(screen.queryByText("Botol 30 ml")).toBeNull();
        canRead = true;
    });

    test("shows the plain count without the read key of the category", () => {
        canRead = false;
        renderRows();
        expect(screen.queryByRole("button", { name: /item PO/ })).toBeNull();
        expect(screen.getAllByText("2")).toHaveLength(2);
        canRead = true;
    });
});

describe("PurchaseOrderListCard", () => {
    test("a PO with one item shows the item name on the card button", () => {
        canRead = true;
        render(<PurchaseOrderListCard po={{ ...idrPo, item_count: 1, single_item_name: "Botol 30 ml" }} />);
        expect(screen.getByRole("button", { name: "Lihat 1 item PO PO-202608-0001: Botol 30 ml" }).textContent).toBe("Botol 30 ml");
    });

    test("shows the currency symbol badge and currency-aware total", () => {
        render(<PurchaseOrderListCard po={usdPo} />);

        expect(screen.getByText("$")).toBeDefined();
        expect(screen.getByText("$1.000,00")).toBeDefined();
        expect(screen.getByText("Rp16.250.000")).toBeDefined();
    });

    test("QA Q4 (BR14): on the tab Terbuka the card shows Estimasi Selesai as dd/MM/yyyy, or LT belum diisi", () => {
        const view = render(<PurchaseOrderListCard po={{ ...idrPo, estimated_completion_date: new Date("2027-03-31T00:00:00.000Z") }} showEstimate />);
        expect(screen.getByText("Estimasi Selesai").parentElement?.textContent).toContain("31/03/2027");
        view.unmount();
        render(<PurchaseOrderListCard po={{ ...idrPo, estimated_completion_date: null }} showEstimate />);
        expect(screen.getByText("Estimasi Selesai").parentElement?.textContent).toContain("LT belum diisi");
    });

    test("the other tabs show no Estimasi Selesai on the card", () => {
        render(<PurchaseOrderListCard po={{ ...idrPo, estimated_completion_date: new Date("2027-03-31T00:00:00.000Z") }} />);
        expect(screen.queryByText("Estimasi Selesai")).toBeNull();
    });

    test("marks a draft that still has an open approval correction", () => {
        render(<PurchaseOrderListCard po={{ ...idrPo, status: "DRAFT", correction_requested: true }} />);

        expect(screen.getByLabelText("PO perlu koreksi")).toBeDefined();
    });
});
