/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render as renderPlain, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider } from "jotai";
import { ResponseQCIncomingSchema, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { IncomingLots } from "@/features/qc/incoming/components/incoming-lots";
import { PurchaseOrderQCCoverage } from "@/features/qc/incoming/components/po-qc-coverage";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import { signInWith } from "@/test/purchase/tracking/render-with-store";
import { WithBaUpload } from "./ba-upload.render";
import { plainDecision, wireIncoming, wireIncomingItem, wireIncomingLot } from "@/test/qc/qc.fixtures";

// The response goes through the shared schema (L275): a fake that the server cannot send fails here.
const incomingOf = (item: Record<string, unknown> = {}): ResponseQCIncomingDTO =>
    ResponseQCIncomingSchema.parse({ ...wireIncoming, items: [item], timeline: [], attachments: [] });

// The lot rows read the session and the query client (document menu, hold buttons), as in the detail page.
const render = (ui: ReactElement) => renderPlain(
    <Provider store={signInWith(["qc:incoming:read"])}><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><WithBaUpload>{ui}</WithBaUpload></QueryClientProvider></Provider>,
);

beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("QC Incoming lot rows show the item identity and units (AC13, AC35)", () => {
    it("AC35: the item shows SKU, name with the RM chip, ROLL, and the item-unit equivalent; no RM identity", () => {
        render(<IncomingLots incoming={incomingOf(wireIncomingItem())} />);

        const section = within(screen.getByRole("region", { name: "Item Shrink 10" }));
        expect(section.getByText("SHR-10")).toBeDefined();
        expect(section.getByText("Shrink 10")).toBeDefined();
        expect(section.getByText("RM")).toBeDefined();
        expect(section.queryByText("Bahan A")).toBeNull();
        // The lot has two rows (quantities, then its work); the first one holds the quantities.
        const row = within(section.getAllByRole("row", { name: /LOT-0001/ })[0]!);
        expect(row.getAllByText("3 ROLL").length).toBeGreaterThan(0);
        expect(row.getAllByText("= 1.500 PCS").length).toBeGreaterThan(0);
    });

    it("AC13: the delivery note quantity shows in ROLL with 1.500 PCS", () => {
        render(<IncomingLots incoming={incomingOf(wireIncomingItem())} />);
        expect(screen.getByText(/Jumlah surat jalan · 3 ROLL/)).toBeDefined();
        expect(screen.getAllByText("= 1.500 PCS").length).toBeGreaterThan(0);
    });

    it("AC35: an FG item shows the FG chip and no equivalent when the line unit is the item unit", () => {
        const fg = wireIncomingItem({}, { sku: "KTP-GOR", name: "Kertas Tester GOR", type: "FG", unit: "PCS" });
        render(<IncomingLots incoming={incomingOf({ ...fg, lots: [wireIncomingLot({ accepted_qty: 100, received_qty: 100, hold_qty: 100 }, { sku: "KTP-GOR", name: "Kertas Tester GOR", type: "FG", unit: "PCS" })] })} />);
        const section = within(screen.getByRole("region", { name: "Item Kertas Tester GOR" }));
        expect(section.getByText("KTP-GOR")).toBeDefined();
        expect(section.getByText("FG")).toBeDefined();
        expect(section.queryByText(/^= /)).toBeNull();
    });
});

describe("QC Incoming remaining GOOD of a decided lot (AC49, AC65)", () => {
    const decided = wireIncomingLot({
        good_qty: 2.8, hold_qty: 0, reject_qty: 0.2,
        decisions: [{
            ...plainDecision, slug: "dec-1", good_qty: 2.8, reject_qty: 0.2, reason: "Rusak", notes: null, occurred_on: "2026-12-16",
            created_by: "qc@example.com", created_at: "2026-12-16T04:00:00.000Z", reversed: false,
        }],
    });

    it("AC49: a decided lot shows its remaining GOOD in ROLL with 1.400 PCS", () => {
        render(<IncomingLots incoming={incomingOf(wireIncomingItem({ lots: [decided] }))} />);
        const row = within(screen.getByRole("row", { name: /LOT-0001/ }));
        expect(row.getByText("Sisa GOOD 2,8 ROLL")).toBeDefined();
        expect(row.getByText("= 1.400 PCS")).toBeDefined();
    });

    it("AC65: a lot without a decision shows no remaining GOOD", () => {
        render(<IncomingLots incoming={incomingOf(wireIncomingItem())} />);
        expect(screen.queryByText(/Sisa GOOD/)).toBeNull();
    });
});

describe("PO QC coverage identity (BR37, P5)", () => {
    // reason: a fixture of the fields this card reads; the PO schema has many fields it does not read.
    const po = {
        slug: "po-1", status: "ORDERED",
        items: [{
            slug: "pi-1", item: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", sku: "SHR-10", name: "Shrink 10", type: "RM" },
            unit: { id: 2, name: "ROLL" }, ordered_qty: 3, open_qty: 3,
        }],
        item_quantities: { "pi-1": { shipped_qty: 3, in_qc_qty: 0, received_qty: 0, open_qty: 3 } },
    } as unknown as ResponsePurchaseOrderDTO;

    it("the item shows its SKU and name from the item fields", () => {
        vi.spyOn(incomingService, "list").mockResolvedValue({ items: [], total: 0, page: 1, take: 50, query: { page: 1, take: 50, sortBy: "created_at", sortOrder: "desc" } });
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(
            <Provider store={signInWith([])}><QueryClientProvider client={client}><PurchaseOrderQCCoverage po={po} /></QueryClientProvider></Provider>,
        );
        expect(screen.getByText("Item PO")).toBeDefined();
        expect(screen.getByText("SHR-10")).toBeDefined();
        expect(screen.getByText("Shrink 10")).toBeDefined();
    });
});
