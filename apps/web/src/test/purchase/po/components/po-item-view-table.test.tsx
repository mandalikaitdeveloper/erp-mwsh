// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderLineDTO } from "@erp/shared/purchase/po/po.schema";
import { PurchaseOrderItemViewTable } from "@/features/purchase/po/components/po-item-view-table";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, params, "aria-label": label }: { children: ReactNode; to: string; params: { slug: string }; "aria-label"?: string }) => (
        <a href={params.slug} data-to={to} aria-label={label}>{children}</a>
    ),
}));
let canRead = true;
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => canRead, hasAll: () => canRead }) }));

const line = (
    po: { slug: string; po_number: string },
    lineSlug: string,
    rmName: string,
    flags: Partial<Pick<ResponsePurchaseOrderLineDTO, "continues_from_previous" | "continues_on_next">> = {},
): ResponsePurchaseOrderLineDTO => ({
    po: {
        ...po,
        category: "LOCAL",
        status: "ORDERED",
        currency: "IDR",
        po_date: new Date("2026-09-10T00:00:00.000Z"),
        supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    },
    line: {
        slug: lineSlug,
        item: { id: `00000000-0000-4000-8000-${lineSlug.padStart(12, "0")}`, sku: `SKU-${lineSlug}`, name: rmName, type: "RM" },
        unit: { id: 13, name: "KG" }, item_unit: { id: 13, name: "KG" }, item_unit_ratio: { n: "1", d: "1" }, item_unit_qty: 100,
        ordered_qty: 100, net_received_qty: 40, missing_qty: 10, cancelled_qty: 0, open_qty: 50,
        unit_price: 1000, unit_price_idr: 1000, line_total: 100000, line_total_idr: 100000,
        expected_delivery_date: null, estimated_arrival_date: null, notes: null,
    },
    continues_from_previous: flags.continues_from_previous ?? false,
    continues_on_next: flags.continues_on_next ?? false,
});

const poA = { slug: "po-a", po_number: "PO-A" };
const poB = { slug: "po-b", po_number: "PO-B" };

// The table looks up "Termasuk Prodev" per page of lines; the label has its own test (po-prodev-label.test.tsx).
vi.mock("@/features/purchase/po/po.service", () => ({ prodevSources: vi.fn().mockResolvedValue({ items: [] }) }));

const renderTable = (rows: ResponsePurchaseOrderLineDTO[]) => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <PurchaseOrderItemViewTable rows={rows} total={rows.length} page={1} pageSize={25} onPageChange={() => undefined} onPageSizeChange={() => undefined} />
    </QueryClientProvider>,
);

describe("PurchaseOrderItemViewTable", () => {
    beforeEach(() => { canRead = true; });
    afterEach(() => { vi.unstubAllGlobals(); });

    test("leaves vertical scrolling to the browser and uses Shift-wheel for columns across the entire table", () => {
        const width = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1100);
        const content = vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(2100);
        try {
            renderTable([line(poA, "a1", "Alcohol")]);
            const rail = screen.getByRole("scrollbar", { name: "Gulir kolom tengah" });
            const box = document.getElementById(rail.getAttribute("aria-controls")!)!;
            const wheel = (target: Element, input: WheelEventInit) =>
                fireEvent.wheel(target, { cancelable: true, ...input });
            const item = screen.getByText("Alcohol");
            box.scrollLeft = 200;
            for (const target of [item, screen.getByText("SKU-a1"), screen.getByRole("link", { name: "Lihat detail PO-A" }), rail]) {
                expect(wheel(target, { deltaY: 120 })).toBe(true);
                expect(box.scrollLeft).toBe(200);
                expect(wheel(target, { deltaY: 120, shiftKey: true })).toBe(false);
                expect(box.scrollLeft).toBe(320);
                expect(wheel(target, { deltaX: -120, shiftKey: true })).toBe(false);
                expect(box.scrollLeft).toBe(200);
            }
        } finally {
            width.mockRestore();
            content.mockRestore();
        }
    });

    test("shows PO details only on the first row of each group and notes a continuing group", () => {
        renderTable([
            line(poA, "a1", "Alcohol"),
            line(poA, "a2", "Bottle"),
            line(poB, "b1", "Cap", { continues_on_next: true }),
        ]);

        for (const rm of ["Alcohol", "Bottle", "Cap"]) expect(screen.getByText(rm)).toBeTruthy();
        expect(screen.getAllByText("PO-A")).toHaveLength(1);
        expect(screen.getAllByText("PO-B")).toHaveLength(1);
        expect(screen.getAllByText("Supplier A")).toHaveLength(2);
        expect(screen.getAllByRole("link", { name: /Lihat detail/ }).map((link) => link.getAttribute("href"))).toEqual(["po-a", "po-b"]);
        expect(screen.getByRole("columnheader", { name: "Detail" })).toBeTruthy();
        expect(screen.queryByText("Lanjutan")).toBeNull();
        expect(screen.getByText("PO PO-B berlanjut di halaman berikutnya.")).toBeTruthy();
    });

    test("marks a group that started on the previous page", () => {
        renderTable([line(poA, "a2", "Bottle", { continues_from_previous: true }), line(poB, "b1", "Cap")]);

        expect(screen.getAllByText("Lanjutan")).toHaveLength(1);
        expect(screen.queryByText(/berlanjut di halaman berikutnya/)).toBeNull();
    });

    test("shows only the lead-time ETA, like the PO detail page", () => {
        const withTargetOnly = line(poA, "a1", "Alcohol");
        withTargetOnly.line.expected_delivery_date = new Date("2026-09-30T00:00:00.000Z");
        const withEta = line(poB, "b1", "Cap");
        withEta.line.estimated_arrival_date = new Date("2026-09-17T00:00:00.000Z");
        renderTable([withTargetOnly, withEta]);

        expect(screen.queryByText("30/09/2026")).toBeNull();
        expect(screen.getByText("17/09/2026")).toBeTruthy();
    });

    test("AC27: the Estimasi Tiba column shows the global date with LT global, and no label without a date", () => {
        const withEta = line(poA, "a1", "Alcohol");
        withEta.line.estimated_arrival_date = new Date("2027-02-19T00:00:00.000Z");
        const without = line(poB, "b1", "Cap");
        renderTable([withEta, without]);

        const dated = screen.getByText("19/02/2027");
        expect(dated.parentElement!.textContent).toBe("19/02/2027LT global");
        expect(screen.getAllByText("LT global")).toHaveLength(1);
        expect(screen.queryByRole("button", { name: /^Tahapan/ })).toBeNull();
    });

    // AC19 (PO line list): SKU, then Nama with the type chip, then Satuan with the item-unit equivalent; no "Material" column.
    test("AC19: shows the SKU, the name with the type chip, the line unit, and the item-unit quantity", () => {
        const roll = line(poA, "a1", "Sachet Shrink 10");
        roll.line.item = { id: "00000000-0000-4000-8000-0000000000a1", sku: "SHR-10", name: "Sachet Shrink 10", type: "FG" };
        roll.line.unit = { id: 12, name: "ROLL" };
        roll.line.item_unit = { id: 11, name: "PCS" };
        roll.line.item_unit_ratio = { n: "500", d: "1" };
        roll.line.item_unit_qty = 1500;
        renderTable([roll]);

        const headers = screen.getAllByRole("columnheader").map((cell) => cell.textContent);
        expect(headers).not.toContain("Material");
        const sku = headers.indexOf("SKU");
        expect(sku).toBeGreaterThanOrEqual(0);
        expect(headers.slice(sku, sku + 3)).toEqual(["SKU", "Nama", "Satuan"]);
        const row = screen.getByText("SHR-10").closest("tr")!;
        expect(row.textContent).toContain("Sachet Shrink 10");
        expect(row.textContent).toContain("FG");
        expect(row.textContent).toContain("ROLL");
        expect(row.textContent).toContain("= 1.500 PCS");
    });

    test("keeps quantities, notes and PO links when switching from the table to grouped cards", () => {
        const first = line(poA, "a1", "Alcohol");
        first.line.open_qty = 1200.5;
        first.line.notes = "Kirim setelah konfirmasi.";
        first.line.qc = {
            in_qc_qty: 13, supplier_open_qty: 930, active_incoming_qty: 0, received_qc_qty: 40,
            count_adjustment_qty: 0, supplier_received_qty: 40, legacy_settled_missing_qty: 0,
        };
        renderTable([first, line(poA, "a2", "Bottle"), line(poB, "b1", "Cap")]);
        const row = within(screen.getByText("SKU-a1").closest("tr")!);
        for (const value of ["1.200,5", "13", "930", first.line.notes]) expect(row.getByText(value)).toBeTruthy();
        expect(row.getByText(first.line.notes).hasAttribute("title")).toBe(false);

        vi.stubGlobal("innerWidth", 390);
        fireEvent(window, new Event("resize"));
        expect(screen.queryByRole("table")).toBeNull();
        expect(screen.getAllByRole("article")).toHaveLength(2);
        const card = within(screen.getAllByRole("article")[0]);
        expect(card.getByRole("link", { name: "Lihat detail PO-A" }).getAttribute("href")).toBe("po-a");
        expect(card.getByText("SKU-a2")).toBeTruthy();
        const trigger = card.getByRole("button", { name: "Rincian item SKU-a1" });
        expect(trigger.getAttribute("aria-expanded")).toBe("false");
        fireEvent.click(trigger);
        expect(trigger.getAttribute("aria-expanded")).toBe("true");
        for (const value of ["1.200,5", "13", "930", first.line.notes]) expect(card.getByText(value)).toBeTruthy();
    });

    test("hides PO links and detail actions without read permission", () => {
        canRead = false;
        const { container } = renderTable([line(poA, "a1", "Alcohol")]);

        expect(screen.getByText("PO-A")).toBeTruthy();
        expect(container.querySelector('a[data-to="/purchase/po/$slug"]')).toBeNull();
        expect(screen.queryByRole("link")).toBeNull();
        vi.stubGlobal("innerWidth", 390);
        fireEvent(window, new Event("resize"));
        expect(screen.getByRole("article")).toBeTruthy();
        expect(screen.queryByRole("link")).toBeNull();
    });
});
