// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { act, screen, within, render, fireEvent } from "@testing-library/react";
import type { ReactNode } from "react";
import { ResponsePurchaseTrackingDetailSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { detail, total, trackingItem } from "./fixtures";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, params }: { children: ReactNode; to?: string; params?: Record<string, string> }) => (
        <a href="#" data-to={to} data-params={JSON.stringify(params)}>{children}</a>
    ),
}));

import { TrackingDeliveryQcSection, type TrackingDeliveryQcSectionProps } from "@/features/purchase/tracking/components/tracking-delivery-qc-section";

const QC_AC2 = { undecided_qty: 0, hold_qty: 500, good_qty: 6000, reject_qty: 500, good_shortfall_qty: 4000 };
const item = (overrides: Record<string, unknown> = {}) =>
    trackingItem({
        slug: "item-a", unit: "pcs", net_ordered_qty: 10000, ordered_qty: 10000, shipped_qty: 8000, remaining_to_ship_qty: 2000, excess_shipped_qty: 0,
        received_qty: 7000, supplier_open_qty: 3000, in_transit_qty: 1000, qc: QC_AC2, ...overrides,
    });
const totalOf = (overrides: Record<string, unknown> = {}) =>
    total({ unit: "pcs", ordered_qty: 10000, shipped_qty: 8000, remaining_to_ship_qty: 2000, received_qty: 7000, supplier_open_qty: 3000, in_transit_qty: 1000, qc: QC_AC2, ...overrides });
const parsed = (overrides: Record<string, unknown> = {}) =>
    ResponsePurchaseTrackingDetailSchema.parse(detail({ items: [item()], totals: [totalOf()], ...overrides }));

const renderSection = (overrides: Partial<TrackingDeliveryQcSectionProps> = {}, detailOverrides: Record<string, unknown> = {}) => {
    const value = parsed(detailOverrides);
    return render(<TrackingDeliveryQcSection poSlug="po-a" items={value.items} totals={value.totals} pendingRejectFollowupCount={value.pending_reject_followup_count ?? 0} {...overrides} />);
};
const cells = (row: HTMLElement) => within(row).getAllByRole("cell").map((cell) => cell.textContent);

describe("Section Pengiriman dan QC", () => {
    test("AC2: shows the delivery and QC quantities per item and the total of the unit", () => {
        renderSection();
        const table = screen.getByRole("table", { name: "Pengiriman dan QC" });
        const headers = within(table).getAllByRole("columnheader").map((header) => header.textContent);
        expect(headers).toEqual(["ItemSatuan pcs", "Pengiriman", "Pemeriksaan kualitas (QC)", "Pesanan neto", "Belum dikirim", "Dalam perjalanan", "Diterima", "Outstanding", "Belum diputuskan", "HOLD", "GOOD", "REJECT", "Kekurangan GOOD"]);
        const rows = within(table).getAllByRole("row").slice(2);
        expect(cells(rows[0] as HTMLElement).slice(1)).toEqual(["10.000", "2.000", "1.000", "7.000", "3.000", "0", "500", "6.000", "500", "4.000"]);
        expect(cells(rows[1] as HTMLElement)).toEqual(["Total pcs", "10.000", "2.000", "1.000", "7.000", "3.000", "0", "500", "6.000", "500", "4.000"]);
    });

    test("explains the net order and keeps shipment and QC help available on demand", () => {
        renderSection({}, { items: [item({ ordered_qty: 10500, cancelled_qty: 500 })] });
        expect(screen.getByText("10.000 pcs neto").closest("p")?.textContent).toBe("10.500 dipesan− 500 dibatalkan=10.000 pcs neto");
        expect(screen.getByText("10.000 pcs neto")).toBeTruthy();
        const help = screen.getByRole("button", { name: "Arti kolom" });
        fireEvent.click(help);
        expect(screen.getByText(/Jumlah yang dipesan setelah/)).toBeTruthy();
        fireEvent.click(help);
        expect(help.getAttribute("aria-expanded")).toBe("false");
    });

    test("groups the cancellation explanation by unit and takes the net quantities from the response", () => {
        renderSection({}, {
            items: [item({ ordered_qty: 10500, cancelled_qty: 500 }),
                item({ slug: "item-b", ordered_qty: 10050, cancelled_qty: 50 }),
                item({ slug: "item-c", unit: "kg", ordered_qty: 10025, cancelled_qty: 25 })],
            totals: [totalOf({ ordered_qty: 20000 }), totalOf({ unit: "kg" })],
        });
        expect(screen.getByText("20.000 pcs neto").closest("p")?.textContent).toBe("20.550 dipesan− 550 dibatalkan=20.000 pcs neto");
        expect(screen.getByText("10.000 kg neto").closest("p")?.textContent).toBe("10.025 dipesan− 25 dibatalkan=10.000 kg neto");
    });

    test("keeps units, the selected group and expanded items across layout changes", () => {
        let resize: (width: number) => void = () => {};
        vi.stubGlobal("ResizeObserver", class {
            constructor(callback: (entries: { contentRect: { width: number } }[]) => void) {
                resize = width => act(() => callback([{ contentRect: { width } }]));
            }
            observe() {}
            disconnect() {}
        });
        try {
            renderSection({}, {
                items: [item(), item({ slug: "item-b", unit: "kg" })],
                totals: [totalOf(), totalOf({ unit: "kg" })],
            });
            resize(720);
            fireEvent.click(screen.getByRole("radio", { name: "QC" }));
            const table = screen.getByRole("table");
            expect(within(table).queryByText("Outstanding")).toBeNull();
            expect(within(table).getByText("Kekurangan GOOD")).toBeTruthy();
            expect(table.textContent).toContain("RM-A · kg");
            resize(320);
            expect(screen.queryByRole("table")).toBeNull();
            const first = screen.getAllByRole("listitem")[0] as HTMLElement;
            const toggle = within(first).getByRole("button");
            expect(within(first).getAllByRole("definition").map(node => node.textContent)).toEqual(["10.000 pcs", "7.000", "6.000"]);
            fireEvent.click(toggle);
            expect(within(first).getAllByRole("definition")).toHaveLength(10);
            toggle.focus();
            resize(1500);
            expect(document.activeElement).toBe(screen.getByRole("group", { name: "Jumlah pengiriman dan QC" }));
            expect(within(screen.getByRole("table")).getByText("Outstanding")).toBeTruthy();
            resize(720);
            expect(screen.getByRole("radio", { name: "QC" }).getAttribute("aria-checked")).toBe("true");
            resize(320);
            expect(screen.getAllByRole("button", { name: /Bahan A/ })[0]?.getAttribute("aria-expanded")).toBe("true");
        } finally {
            vi.unstubAllGlobals();
        }
    });

    test("AC3: a received quantity without a decision shows as Belum Diputuskan, with HOLD and GOOD at 0", () => {
        const undecided = { undecided_qty: 7000, hold_qty: 0, good_qty: 0, reject_qty: 0, good_shortfall_qty: 10000 };
        renderSection({}, { items: [item({ qc: undecided })], totals: [totalOf({ qc: undecided })] });
        const row = within(screen.getByRole("table", { name: "Pengiriman dan QC" })).getAllByRole("row")[2] as HTMLElement;
        expect(cells(row).slice(6, 9)).toEqual(["7.000", "0", "0"]);
    });

    test("shows one total row per unit and keeps the units apart", () => {
        renderSection({}, {
            items: [item(), item({ slug: "item-b", unit: "kg", net_ordered_qty: 5, ordered_qty: 5, remaining_to_ship_qty: 5, shipped_qty: 0, received_qty: 0, supplier_open_qty: 5, in_transit_qty: 0, qc: { ...QC_AC2, hold_qty: 0, good_qty: 0, reject_qty: 0, good_shortfall_qty: 5 } })],
            totals: [totalOf(), totalOf({ unit: "kg", ordered_qty: 5 })],
        });
        const table = screen.getByRole("table", { name: "Pengiriman dan QC" });
        expect(within(table).getByText("Total pcs")).toBeTruthy();
        expect(within(table).getByText("Total kg")).toBeTruthy();
        expect(screen.getByText("10.000 pcs neto")).toBeTruthy();
        expect(screen.getByText("5 kg neto")).toBeTruthy();
        expect(within(table).getByText("10.000 pcs")).toBeTruthy();
        expect(within(table).getByText("5 kg")).toBeTruthy();
    });

    test("shows Tidak tersedia where the server sends no shipment or QC data (history PO)", () => {
        renderSection({}, { items: [item({ remaining_to_ship_qty: null, in_transit_qty: undefined, qc: undefined })], totals: [totalOf({ remaining_to_ship_qty: null, in_transit_qty: null, qc: undefined })] });
        const row = within(screen.getByRole("table", { name: "Pengiriman dan QC" })).getAllByRole("row")[2] as HTMLElement;
        expect(cells(row).slice(2, 4)).toEqual(["Tidak tersedia", "Tidak tersedia"]);
        expect(cells(row).slice(6)).toEqual(["Tidak tersedia", "Tidak tersedia", "Tidak tersedia", "Tidak tersedia", "Tidak tersedia"]);
    });

    test("AC34: a pending REJECT follow-up shows an Alert with Buka PO that opens the PO", () => {
        renderSection({ pendingRejectFollowupCount: 1 });
        const alert = screen.getByRole("alert");
        expect(alert.textContent).toContain("1 tindak lanjut REJECT menunggu keputusan Purchasing.");
        const link = within(alert).getByRole("link", { name: "Buka PO" });
        expect(link.getAttribute("data-to")).toBe("/purchase/po/$slug");
        expect(link.getAttribute("data-params")).toBe(JSON.stringify({ slug: "po-a" }));
    });

    test("AC34: no Alert without a pending follow-up", () => {
        renderSection({ pendingRejectFollowupCount: 0 });
        expect(screen.queryByRole("alert")).toBeNull();
        expect(screen.queryByRole("link", { name: "Buka PO" })).toBeNull();
    });
});
