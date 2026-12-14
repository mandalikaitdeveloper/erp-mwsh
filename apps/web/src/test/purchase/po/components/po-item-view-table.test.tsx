// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderLineDTO } from "@erp/shared/purchase/po/po.schema";
import { PurchaseOrderItemViewTable } from "@/features/purchase/po/components/po-item-view-table";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to }: { children: ReactNode; to?: string }) => <a data-to={to}>{children}</a>,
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
        expect(screen.getAllByText("Detail")).toHaveLength(2);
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

        expect(screen.queryByText(new Date("2026-09-30T00:00:00.000Z").toLocaleDateString("id-ID"))).toBeNull();
        expect(screen.getByText(new Date("2026-09-17T00:00:00.000Z").toLocaleDateString("id-ID"))).toBeTruthy();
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

    test("hides PO links and detail actions without read permission", () => {
        canRead = false;
        const { container } = renderTable([line(poA, "a1", "Alcohol")]);

        expect(screen.getByText("PO-A")).toBeTruthy();
        expect(container.querySelector('a[data-to="/purchase/po/$slug"]')).toBeNull();
        expect(screen.queryByText("Detail")).toBeNull();
    });
});
