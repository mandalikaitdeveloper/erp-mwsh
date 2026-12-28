// @vitest-environment jsdom
// T63 (BR22, AC15c PO line, AC29): the PO detail line table shows "Sumber": the source unit and the stored Priority of
// each line that holds a Recommendation allocation. The map is keyed by the line slug (the line schema is strict).
import { describe, expect, test, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PurchaseOrderLinesTable } from "@/features/purchase/po/components/po-lines-table";
import { buildPurchaseOrder } from "../fixtures";

vi.mock("@/features/purchase/po/po.service", () => ({ prodevSources: vi.fn().mockResolvedValue({ items: [] }) }));

const TOTALS = {
    ordered_qty: 4, net_received_qty: 0, missing_qty: 0, cancelled_qty: 0, open_qty: 4, total_amount: 0, total_amount_idr: 0,
    subtotal_amount: 0, subtotal_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
};

const po = (currency: "IDR" | "USD" = "IDR") => buildPurchaseOrder({
    status: "DRAFT",
    currency,
    itemLines: [{ slug: "poi-a", sku: "SHR-10", qty: 3, price: 1000 }, { slug: "poi-b", sku: "SHR-11", qty: 1, price: 1000 }, { slug: "poi-c", sku: "SHR-12", qty: 1, price: 1000 }],
});

type Lines = NonNullable<ResponsePurchaseOrderDTO["recommendation_lines"]>;
const LINES: Lines = {
    "poi-a": { priority: "PRIORITY", source_units: [{ label: "FFO Januari 2027", work_order_ids: [7, 8] }] },
    "poi-b": { priority: "NON_PRIORITY", source_units: [{ label: "FFO Januari 2027", work_order_ids: [9] }, { label: "Lokal Februari 2027", work_order_ids: [11] }] },
};

const renderTable = (detail: ResponsePurchaseOrderDTO, recommendationLines?: Lines) => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <PurchaseOrderLinesTable items={detail.items} currency={detail.currency} totals={TOTALS} recommendationLines={recommendationLines} />
    </QueryClientProvider>,
);

const sourceCell = (sku: string) => {
    const headers = screen.getAllByRole("columnheader").map((cell) => cell.textContent);
    const index = headers.indexOf("Sumber");
    return within(screen.getByText(sku).closest("tr")!).getAllByRole("cell")[index]!;
};

describe("PurchaseOrderLinesTable: column Sumber (BR22, AC15c, AC29)", () => {
    test("AC29: Given lines from a Recommendation, then the table has the column 'Sumber' and each line shows its source unit and its Priority", () => {
        renderTable(po(), LINES);
        expect(screen.getAllByRole("columnheader").map((cell) => cell.textContent)).toContain("Sumber");
        expect(within(sourceCell("SHR-10")).getByText("FFO Januari 2027 · WO 7, 8")).toBeTruthy();
        expect(within(sourceCell("SHR-10")).getByText("Priority")).toBeTruthy();
    });

    test("AC15c: Given a line with the stored snapshot PRIORITY and another with NON_PRIORITY, then each shows its own value", () => {
        renderTable(po(), LINES);
        expect(sourceCell("SHR-10").textContent).toContain("Priority");
        expect(sourceCell("SHR-10").textContent).not.toContain("Non-Priority");
        expect(sourceCell("SHR-11").textContent).toContain("Non-Priority");
    });

    test("BR22: Given a line fed by two units, then both unit labels show", () => {
        renderTable(po(), LINES);
        expect(within(sourceCell("SHR-11")).getByText("FFO Januari 2027 · WO 9")).toBeTruthy();
        expect(within(sourceCell("SHR-11")).getByText("Lokal Februari 2027 · WO 11")).toBeTruthy();
    });

    test("Given a manual line that the map does not list, then its Sumber cell shows 'Manual' (ui.md)", () => {
        renderTable(po(), LINES);
        expect(sourceCell("SHR-12").textContent).toBe("Manual");
    });

    test("ui.md Sumber: Given two lines, one with a recommendation_lines entry and one without, then the second Sumber cell shows 'Manual' and no dash", () => {
        const detail = buildPurchaseOrder({
            status: "DRAFT",
            itemLines: [{ slug: "poi-a", sku: "SHR-10", qty: 3, price: 1000 }, { slug: "poi-c", sku: "SHR-12", qty: 1, price: 1000 }],
        });
        renderTable(detail, { "poi-a": LINES["poi-a"]! });
        expect(sourceCell("SHR-10").textContent).not.toContain("Manual");
        expect(sourceCell("SHR-12").textContent).toBe("Manual");
        expect(sourceCell("SHR-12").textContent).not.toContain("-");
    });

    test("Given a foreign-currency PO, then the Sumber cell still sits under its own header", () => {
        renderTable(po("USD"), LINES);
        expect(within(sourceCell("SHR-10")).getByText("FFO Januari 2027 · WO 7, 8")).toBeTruthy();
    });

    test("P2-R1-F9: the cells of the column Sumber come from the table primitives (DS-N02)", () => {
        renderTable(po(), LINES);
        expect(sourceCell("SHR-10").getAttribute("data-slot")).toBe("table-cell");
        expect(screen.getByRole("columnheader", { name: "Sumber" }).getAttribute("data-slot")).toBe("table-head");
    });

    test("Given a PO with no recommendation_lines (an old PO or an old server), then the column 'Sumber' does not render", () => {
        renderTable(po());
        expect(screen.getAllByRole("columnheader").map((cell) => cell.textContent)).not.toContain("Sumber");
        renderTable(po(), {});
        expect(screen.getAllByRole("columnheader").map((cell) => cell.textContent).filter((text) => text === "Sumber")).toEqual([]);
    });
});

describe("PurchaseOrderLinesTable: WO ids in Sumber (AC17, BR14; WO ids as text, no link)", () => {
    test("AC17: one unit with two WO ids shows 'FFO Januari 2027 · WO 7, 8'", () => {
        renderTable(po(), LINES);
        expect(within(sourceCell("SHR-10")).getByText("FFO Januari 2027 · WO 7, 8")).toBeTruthy();
        expect(within(sourceCell("SHR-10")).queryByRole("link")).toBeNull();
    });

    test("BR14: two units show two lines, each with its own WO ids, and the Priority stays under them", () => {
        renderTable(po(), LINES);
        const cell = sourceCell("SHR-11");
        expect(within(cell).getByText("FFO Januari 2027 · WO 9")).toBeTruthy();
        expect(within(cell).getByText("Lokal Februari 2027 · WO 11")).toBeTruthy();
        expect(cell.textContent?.endsWith("Non-Priority")).toBe(true);
    });

    test("a unit without WO ids shows its label alone, and a line without a source still shows 'Manual'", () => {
        renderTable(po(), { ...LINES, "poi-a": { priority: "PRIORITY", source_units: [{ label: "FFO Januari 2027", work_order_ids: [] }] } });
        expect(within(sourceCell("SHR-10")).getByText("FFO Januari 2027")).toBeTruthy();
        expect(sourceCell("SHR-12").textContent).toBe("Manual");
    });
});
