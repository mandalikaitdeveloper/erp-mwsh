/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { Provider } from "jotai";
import type { ReactNode } from "react";
import {
    ResponseQCIncomingSchema,
    type QCIncomingPenyerahanSummaryDTO,
    type QCSamplingPlanDTO,
    type ResponseQCIncomingDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { IncomingLots } from "@/features/qc/incoming/components/incoming-lots";
import { IncomingSamplingPlan } from "@/features/qc/incoming/components/incoming-sampling-plan";
import { IncomingPenyerahanSection } from "@/features/qc/incoming/components/incoming-penyerahan-section";
import { PurchaseOrderQCCoverage } from "@/features/qc/incoming/components/po-qc-coverage";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import { PERMISSIONS } from "@/shared/permissions";
import { signInWith } from "@/test/purchase/tracking/render-with-store";
import { wireIncoming, wireIncomingItem, wireIncomingLot } from "@/test/qc/qc.fixtures";

type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];

// The response goes through the shared schema (L275): a fake that the server cannot send fails here.
const itemOf = (item: Record<string, unknown> = {}): Item => {
    const parsed = ResponseQCIncomingSchema.parse({ ...wireIncoming, items: [item], timeline: [], attachments: [] });
    const first = parsed.items?.[0];
    if (!first) throw new Error("item missing");
    return first;
};

beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("QC Incoming lot rows show the item identity and units (AC13, AC35)", () => {
    it("AC35: the item shows SKU, name with the RM chip, ROLL, and the item-unit equivalent; no RM identity", () => {
        render(<IncomingLots items={[itemOf(wireIncomingItem())]} />);

        const section = within(screen.getByRole("region", { name: "Item Shrink 10" }));
        expect(section.getByText("SHR-10")).toBeDefined();
        expect(section.getByText("Shrink 10")).toBeDefined();
        expect(section.getByText("RM")).toBeDefined();
        expect(section.queryByText("Bahan A")).toBeNull();
        const row = within(section.getByRole("row", { name: /LOT-0001/ }));
        expect(row.getAllByText("3 ROLL").length).toBeGreaterThan(0);
        expect(row.getAllByText("= 1.500 PCS").length).toBeGreaterThan(0);
    });

    it("AC13: the SJ quantity shows in ROLL with 1.500 PCS", () => {
        render(<IncomingLots items={[itemOf(wireIncomingItem())]} />);
        expect(screen.getByText(/Jumlah surat jalan · 3 ROLL/)).toBeDefined();
        expect(screen.getAllByText("= 1.500 PCS").length).toBeGreaterThan(0);
    });

    it("AC35: an FG item shows the FG chip and no equivalent when the line unit is the item unit", () => {
        const fg = wireIncomingItem({}, { sku: "KTP-GOR", name: "Kertas Tester GOR", type: "FG", unit: "PCS" });
        render(<IncomingLots items={[itemOf({ ...fg, lots: [wireIncomingLot({ accepted_qty: 100, received_qty: 100, hold_qty: 100 }, { sku: "KTP-GOR", name: "Kertas Tester GOR", type: "FG", unit: "PCS" })] })]} />);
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
            slug: "dec-1", good_qty: 2.8, reject_qty: 0.2, reason: "Rusak", notes: null, occurred_on: "2026-12-16",
            created_by: "qc@example.com", created_at: "2026-12-16T04:00:00.000Z", reversed: false,
        }],
    });

    it("AC49: a decided lot shows its remaining GOOD in ROLL with 1.400 PCS", () => {
        render(<IncomingLots items={[itemOf(wireIncomingItem({ lots: [decided] }))]} />);
        const row = within(screen.getByRole("row", { name: /LOT-0001/ }));
        expect(row.getByText("Sisa GOOD 2,8 ROLL")).toBeDefined();
        expect(row.getByText("= 1.400 PCS")).toBeDefined();
    });

    it("AC65: a lot without a decision shows no remaining GOOD", () => {
        render(<IncomingLots items={[itemOf(wireIncomingItem())]} />);
        expect(screen.queryByText(/Sisa GOOD/)).toBeNull();
    });
});

describe("QC Incoming sampling plan units (AC17, BR16)", () => {
    const plan: QCSamplingPlanDTO = {
        state: "APPLICABLE", standard: { slug: "std-1", version_number: 1, document_code: "IK.QC.01.01", revision: "00" },
        level: "II", lot_min: 1201, lot_max: 3200, lot_qty: 1500, full_inspection: null, is_provisional: false,
        cell_sample_size: 125, cell_ac: 7, sample_size: 125, ac: 7, re: 8, plan_key: "a".repeat(64),
    };
    const lot = itemOf(wireIncomingItem()).lots[0]!;

    it("AC17: the steps show the lot size in PCS and the lot quantity in ROLL", () => {
        render(<IncomingSamplingPlan plan={plan} lot={lot} />);
        fireEvent.click(screen.getByRole("button", { name: "Langkah Hitung" }));
        const popover = within(screen.getByRole("dialog", { name: "Langkah Hitung" }));
        expect(popover.getByText("1.500 pcs")).toBeDefined();
        expect(popover.getByText("Qty Lot")).toBeDefined();
        expect(popover.getByText("3 ROLL")).toBeDefined();
    });

    it("AC17: a lot in the item unit shows no second lot quantity", () => {
        const pcs = itemOf(wireIncomingItem({}, { unit: "PCS" })).lots[0]!;
        render(<IncomingSamplingPlan plan={plan} lot={pcs} />);
        fireEvent.click(screen.getByRole("button", { name: "Langkah Hitung" }));
        expect(within(screen.getByRole("dialog", { name: "Langkah Hitung" })).queryByText("Qty Lot")).toBeNull();
    });
});

describe("Section Penyerahan of the incoming (BR40, AC49, AC55, AC65)", () => {
    const row = (overrides: Partial<QCIncomingPenyerahanSummaryDTO>): QCIncomingPenyerahanSummaryDTO => ({
        slug: "pny-1", penyerahan_number: null, status: "DRAFT", destination_kind: "RM",
        destination_warehouse: { slug: "wh-rm", name: "Gudang Utama RM" }, line_count: 2,
        submitted_at: null, submitted_by: null, ...overrides,
    });
    const rows = [
        row({}),
        row({ slug: "pny-2", penyerahan_number: "QCP-2612-0001", status: "POSTED", line_count: 1, submitted_at: new Date("2026-12-16T04:00:00.000Z"), submitted_by: "qc@example.com" }),
    ];
    const renderSection = (value: QCIncomingPenyerahanSummaryDTO[], grants: string[]) => {
        const rootRoute = createRootRoute();
        const route = createRoute({
            getParentRoute: () => rootRoute, path: "/",
            component: () => <IncomingPenyerahanSection rows={value} />,
        });
        const router = createRouter({ routeTree: rootRoute.addChildren([route]), history: createMemoryHistory({ initialEntries: ["/"] }) });
        const wrapper = ({ children }: { children: ReactNode }) => <Provider store={signInWith(grants)}>{children}</Provider>;
        return render(<RouterProvider router={router} />, { wrapper });
    };

    it("lists the DRAFT as Draf and the posted row with its main holder, and links with qc:penyerahan:read", async () => {
        renderSection(rows, [PERMISSIONS.qc.penyerahanRead]);
        const section = within(await screen.findByRole("region", { name: "Penyerahan" }));
        expect(section.getByText("Draf")).toBeDefined();
        expect(section.getByText("QCP-2612-0001")).toBeDefined();
        expect(section.getAllByText("Gudang Utama RM")).toHaveLength(2);
        expect(section.getByRole("link", { name: /QCP-2612-0001/ }).getAttribute("href")).toBe("/qc/penyerahan/pny-2");
    });

    it("shows Gudang utama belum diatur for a DRAFT without a holder", async () => {
        renderSection([row({ destination_warehouse: null })], [PERMISSIONS.qc.penyerahanRead]);
        expect(await screen.findByText("Gudang utama belum diatur")).toBeDefined();
    });

    it("shows no link without qc:penyerahan:read, and no create action in any case (BR40)", async () => {
        renderSection(rows, []);
        const section = within(await screen.findByRole("region", { name: "Penyerahan" }));
        expect(section.getByText("QCP-2612-0001")).toBeDefined();
        expect(section.queryByRole("link")).toBeNull();
        expect(section.queryByRole("button")).toBeNull();
    });

    it("renders nothing for an incoming without a Penyerahan", () => {
        renderSection([], [PERMISSIONS.qc.penyerahanRead]);
        expect(screen.queryByRole("region", { name: "Penyerahan" })).toBeNull();
    });
});

describe("PO QC coverage text (BR37, P5)", () => {
    // reason: a fixture of the fields this card reads; the PO schema has many fields it does not read.
    const po = {
        slug: "po-1", status: "ORDERED",
        items: [{
            slug: "pi-1", item: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", sku: "SHR-10", name: "Shrink 10", type: "RM" },
            unit: { id: 2, name: "ROLL" }, ordered_qty: 3, open_qty: 3,
        }],
        item_quantities: { "pi-1": { shipped_qty: 3, in_qc_qty: 0, received_qty: 0, open_qty: 3 } },
    } as unknown as ResponsePurchaseOrderDTO;

    it("BR37: the old text that QC stock is not operational stock is gone", () => {
        vi.spyOn(incomingService, "list").mockResolvedValue({ items: [], total: 0, page: 1, take: 50, query: { page: 1, take: 50, sortBy: "created_at", sortOrder: "desc" } });
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(
            <Provider store={signInWith([])}><QueryClientProvider client={client}><PurchaseOrderQCCoverage po={po} /></QueryClientProvider></Provider>,
        );
        expect(screen.getByText("Item PO")).toBeDefined();
        expect(screen.queryByText(/belum menjadi stok operasional/)).toBeNull();
        expect(screen.getByText("SHR-10")).toBeDefined();
    });
});
